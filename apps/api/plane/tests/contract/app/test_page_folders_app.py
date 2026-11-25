# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Wiki page folders: nesting, moving pages, no cycles, nothing lost on delete, project scoping."""

from uuid import uuid4

import pytest
from rest_framework import status

from plane.db.models import Page, PageFolder, Project, ProjectMember, ProjectPage, User


def _project(workspace, owner, identifier):
    project = Project.objects.create(name=identifier, identifier=identifier, workspace=workspace, created_by=owner)
    ProjectMember.objects.create(project=project, member=owner, workspace=workspace, role=20)
    return project


@pytest.fixture
def project(workspace, create_user):
    return _project(workspace, create_user, "WK")


@pytest.fixture
def page(workspace, project, create_user):
    page = Page.objects.create(name="Onboarding", workspace=workspace, owned_by=create_user)
    ProjectPage.objects.create(project=project, page=page, workspace=workspace)
    return page


def _url(workspace, project, pk=None):
    base = f"/api/workspaces/{workspace.slug}/projects/{project.id}/page-folders/"
    return f"{base}{pk}/" if pk else base


def _move(client, workspace, project, page, folder_id):
    url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/pages/{page.id}/folder/"
    return client.patch(url, {"folder": folder_id}, format="json")


@pytest.mark.contract
@pytest.mark.django_db
def test_nest_move_list_and_delete_keeps_contents(session_client, workspace, project, page):
    processes = session_client.post(_url(workspace, project), {"name": "Processos"}, format="json").json()
    service = session_client.post(
        _url(workspace, project), {"name": "Atendimento", "parent": processes["id"]}, format="json"
    ).json()
    assert service["parent"] == processes["id"]

    assert _move(session_client, workspace, project, page, service["id"]).status_code == status.HTTP_200_OK
    listed = {f["name"]: f for f in session_client.get(_url(workspace, project)).json()}
    assert listed["Atendimento"]["page_ids"] == [str(page.id)]

    # deleting the inner folder moves its page up to "Processos"
    deleted = session_client.delete(_url(workspace, project, service["id"]))
    assert deleted.status_code == status.HTTP_204_NO_CONTENT
    page.refresh_from_db()
    assert str(page.folder_id) == processes["id"]

    # deleting the outer folder moves it to the root
    session_client.delete(_url(workspace, project, processes["id"]))
    page.refresh_from_db()
    assert page.folder_id is None and Page.objects.filter(pk=page.pk).exists()


@pytest.mark.contract
@pytest.mark.django_db
def test_rename_and_no_cycles(session_client, workspace, project):
    outer = session_client.post(_url(workspace, project), {"name": "A"}, format="json").json()
    inner = session_client.post(_url(workspace, project), {"name": "B", "parent": outer["id"]}, format="json").json()

    renamed = session_client.patch(_url(workspace, project, outer["id"]), {"name": "Clientes"}, format="json")
    assert renamed.json()["name"] == "Clientes"

    cycle = session_client.patch(_url(workspace, project, outer["id"]), {"parent": inner["id"]}, format="json")
    assert cycle.status_code == status.HTTP_400_BAD_REQUEST
    assert session_client.post(_url(workspace, project), {"name": "  "}, format="json").status_code == 400


@pytest.mark.contract
@pytest.mark.django_db
def test_folder_of_another_project_is_rejected(session_client, workspace, project, page, create_user):
    colleague = User.objects.create(email=f"c-{uuid4().hex[:8]}@plane.so", username=uuid4().hex[:8])
    other = _project(workspace, colleague, "OT")
    foreign = PageFolder.objects.create(project=other, name="secret")

    assert _move(session_client, workspace, project, page, str(foreign.id)).status_code == 400
    response = session_client.delete(_url(workspace, project, foreign.id))
    assert response.status_code == status.HTTP_404_NOT_FOUND
    assert PageFolder.objects.filter(pk=foreign.pk).exists()
