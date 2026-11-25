# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Excalidraw drawings listed with project pages: CRUD, scene validation, folders, project scoping."""

from uuid import uuid4

import pytest
from rest_framework import status

from plane.db.models import PageDrawing, PageFolder, Project, ProjectMember, User


def _project(workspace, owner, identifier):
    project = Project.objects.create(name=identifier, identifier=identifier, workspace=workspace, created_by=owner)
    ProjectMember.objects.create(project=project, member=owner, workspace=workspace, role=20)
    return project


@pytest.fixture
def project(workspace, create_user):
    return _project(workspace, create_user, "DRW")


def _url(workspace, project, pk=None):
    base = f"/api/workspaces/{workspace.slug}/projects/{project.id}/page-drawings/"
    return f"{base}{pk}/" if pk else base


@pytest.mark.contract
@pytest.mark.django_db
def test_create_save_scene_list_and_delete(session_client, workspace, project):
    created = session_client.post(_url(workspace, project), {"name": "Fluxo"}, format="json")
    assert created.status_code == status.HTTP_201_CREATED, created.content
    pk = created.json()["id"]

    scene = {"elements": [{"id": "a", "type": "rectangle"}], "appState": {"viewBackgroundColor": "#fff"}, "files": {}}
    saved = session_client.patch(_url(workspace, project, pk), {"scene": scene}, format="json")
    assert saved.status_code == status.HTTP_200_OK

    assert session_client.get(_url(workspace, project, pk)).json()["scene"] == scene
    listed = session_client.get(_url(workspace, project)).json()
    assert [d["name"] for d in listed] == ["Fluxo"] and "scene" not in listed[0]

    bad = session_client.patch(_url(workspace, project, pk), {"scene": {"elements": "x"}}, format="json")
    assert bad.status_code == status.HTTP_400_BAD_REQUEST

    assert session_client.delete(_url(workspace, project, pk)).status_code == status.HTTP_204_NO_CONTENT
    assert not PageDrawing.objects.exists()


@pytest.mark.contract
@pytest.mark.django_db
def test_folder_move_and_folder_delete_keeps_drawing(session_client, workspace, project):
    outer = PageFolder.objects.create(project=project, name="Processos")
    inner = PageFolder.objects.create(project=project, name="Atendimento", parent=outer)
    pk = session_client.post(_url(workspace, project), {"name": "D", "folder": str(inner.id)}, format="json").json()[
        "id"
    ]

    folders_url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/page-folders/{inner.id}/"
    assert session_client.delete(folders_url).status_code == status.HTTP_204_NO_CONTENT
    assert PageDrawing.objects.get(pk=pk).folder_id == outer.id

    moved = session_client.patch(_url(workspace, project, pk), {"folder": None}, format="json")
    assert moved.json()["folder"] is None


@pytest.mark.contract
@pytest.mark.django_db
def test_other_project_is_not_reachable(session_client, workspace, project):
    colleague = User.objects.create(email=f"c-{uuid4().hex[:8]}@plane.so", username=uuid4().hex[:8])
    other = _project(workspace, colleague, "OTD")
    drawing = PageDrawing.objects.create(project=other, name="secret")
    foreign_folder = PageFolder.objects.create(project=other, name="f")

    assert session_client.get(_url(workspace, other)).status_code == status.HTTP_403_FORBIDDEN
    assert session_client.get(_url(workspace, project, drawing.id)).status_code == status.HTTP_404_NOT_FOUND
    response = session_client.post(
        _url(workspace, project), {"name": "x", "folder": str(foreign_folder.id)}, format="json"
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST
