# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Workspace wiki: one hidden pages-only project per workspace, joined on first open with the workspace role."""

from uuid import uuid4

import pytest
from rest_framework import status

from plane.db.models import Project, ProjectMember, State, User, WorkspaceMember


def _url(workspace):
    return f"/api/workspaces/{workspace.slug}/wiki/"


@pytest.mark.contract
@pytest.mark.django_db
def test_wiki_is_created_once_and_caller_joins(session_client, workspace, create_user):
    first = session_client.post(_url(workspace))
    assert first.status_code == status.HTTP_200_OK, first.content
    second = session_client.post(_url(workspace))
    assert first.json()["project_id"] == second.json()["project_id"]

    wiki = Project.objects.get(workspace=workspace, is_wiki=True)
    assert wiki.page_view and not wiki.cycle_view and not wiki.module_view
    assert State.objects.filter(project=wiki).exists()
    role = WorkspaceMember.objects.get(workspace=workspace, member=create_user).role
    assert ProjectMember.objects.get(project=wiki, member=create_user, is_active=True).role == role


@pytest.mark.contract
@pytest.mark.django_db
def test_name_and_identifier_avoid_existing_project(session_client, workspace, create_user):
    Project.objects.create(name="Wiki", identifier="WIKI", workspace=workspace, created_by=create_user)
    from plane.db.models import ProjectIdentifier

    ProjectIdentifier.objects.create(
        name="WIKI", project=Project.objects.get(identifier="WIKI", workspace=workspace), workspace=workspace
    )

    response = session_client.post(_url(workspace))
    assert response.status_code == status.HTTP_200_OK, response.content
    wiki = Project.objects.get(workspace=workspace, is_wiki=True)
    assert wiki.name == "Wiki 2" and wiki.identifier == "WIKI2"


@pytest.mark.contract
@pytest.mark.django_db
def test_non_member_is_refused(api_client, workspace):
    outsider = User.objects.create(email=f"o-{uuid4().hex[:8]}@plane.so", username=uuid4().hex[:8])
    api_client.force_authenticate(user=outsider)
    response = api_client.post(_url(workspace))
    assert response.status_code == status.HTTP_403_FORBIDDEN
    assert not Project.objects.filter(workspace=workspace, is_wiki=True).exists()


@pytest.mark.contract
@pytest.mark.django_db
def test_project_list_exposes_flag(session_client, workspace):
    session_client.post(_url(workspace))
    projects = session_client.get(f"/api/workspaces/{workspace.slug}/projects/").json()
    flags = {p["identifier"]: p["is_wiki"] for p in projects}
    assert flags.get("WIKI") is True
