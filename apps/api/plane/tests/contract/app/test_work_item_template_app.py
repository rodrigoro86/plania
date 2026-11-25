# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Work item templates: CRUD, template_data sanitising, project scoping."""

from uuid import uuid4

import pytest
from rest_framework import status

from plane.db.models import Label, Project, ProjectMember, User, WorkItemTemplate


def _project(workspace, owner, identifier):
    project = Project.objects.create(name=identifier, identifier=identifier, workspace=workspace, created_by=owner)
    ProjectMember.objects.create(project=project, member=owner, workspace=workspace, role=20)
    return project


@pytest.fixture
def project(workspace, create_user):
    return _project(workspace, create_user, "TPL")


def _url(workspace, project, pk=None):
    base = f"/api/workspaces/{workspace.slug}/projects/{project.id}/work-item-templates/"
    return f"{base}{pk}/" if pk else base


@pytest.mark.contract
@pytest.mark.django_db
def test_crud_and_sanitised_data(session_client, workspace, project, create_user):
    label = Label.objects.create(name="bug", project=project, workspace=workspace)
    other_project = _project(workspace, create_user, "OTH")
    foreign_label = Label.objects.create(name="x", project=other_project, workspace=workspace)
    outsider = User.objects.create(email=f"o-{uuid4().hex[:8]}@plane.so", username=uuid4().hex[:8])

    payload = {
        "name": "Bug report",
        "template_data": {
            "name": "[Bug] ",
            "description_html": "<p>Steps</p>",
            "priority": "high",
            "label_ids": [str(label.id), str(foreign_label.id)],
            "assignee_ids": [str(create_user.id), str(outsider.id)],
            "state_id": "ignored",
        },
    }
    created = session_client.post(_url(workspace, project), payload, format="json")
    assert created.status_code == status.HTTP_201_CREATED, created.content
    data = created.json()["template_data"]
    assert data == {
        "name": "[Bug] ",
        "description_html": "<p>Steps</p>",
        "priority": "high",
        "label_ids": [str(label.id)],
        "assignee_ids": [str(create_user.id)],
    }

    listed = session_client.get(_url(workspace, project)).json()
    assert [t["name"] for t in listed] == ["Bug report"]

    pk = created.json()["id"]
    renamed = session_client.patch(_url(workspace, project, pk), {"name": "Bug"}, format="json")
    assert renamed.status_code == status.HTTP_200_OK and renamed.json()["name"] == "Bug"

    assert session_client.delete(_url(workspace, project, pk)).status_code == status.HTTP_204_NO_CONTENT
    assert not WorkItemTemplate.objects.exists()


@pytest.mark.contract
@pytest.mark.django_db
def test_template_of_another_project_is_not_reachable(session_client, workspace, project):
    colleague = User.objects.create(email=f"c-{uuid4().hex[:8]}@plane.so", username=uuid4().hex[:8])
    foreign = _project(workspace, colleague, "FOR")
    template = WorkItemTemplate.objects.create(name="secret", project=foreign)

    assert session_client.get(_url(workspace, foreign)).status_code == status.HTTP_403_FORBIDDEN
    response = session_client.delete(_url(workspace, project, template.id))
    assert response.status_code == status.HTTP_404_NOT_FOUND
    assert WorkItemTemplate.objects.filter(pk=template.pk).exists()
