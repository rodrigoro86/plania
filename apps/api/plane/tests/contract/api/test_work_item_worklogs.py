# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Work item time tracking (v1 + app): create, list, totals, author-only edits, project scoping."""

from uuid import uuid4

import pytest
from rest_framework import status

from plane.db.models import Issue, IssueWorkLog, Project, ProjectMember, User, WorkspaceMember


def _project(workspace, owner, identifier):
    project = Project.objects.create(name=identifier, identifier=identifier, workspace=workspace, created_by=owner)
    ProjectMember.objects.create(project=project, member=owner, workspace=workspace, role=20)
    return project


@pytest.fixture
def project(workspace, create_user):
    return _project(workspace, create_user, "TT")


@pytest.fixture
def issue(project):
    return Issue.objects.create(name="Task", project=project, workspace=project.workspace)


@pytest.fixture
def colleague(workspace, project):
    user = User.objects.create(email=f"c-{uuid4().hex[:8]}@plane.so", username=uuid4().hex[:8])
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=15)
    ProjectMember.objects.create(project=project, member=user, workspace=workspace, role=15)
    return user


def _url(workspace, project, issue, pk=None):
    base = f"/api/v1/workspaces/{workspace.slug}/projects/{project.id}/work-items/{issue.id}/worklogs/"
    return f"{base}{pk}/" if pk else base


@pytest.mark.contract
@pytest.mark.django_db
def test_create_list_update_delete_and_totals(api_key_client, workspace, project, issue, create_user):
    payload = {"duration": 90, "description": "dev"}
    created = api_key_client.post(_url(workspace, project, issue), payload, format="json")
    assert created.status_code == status.HTTP_201_CREATED, created.content
    body = created.json()
    assert body["duration"] == 90 and body["logged_by"] == str(create_user.id) and body["issue_id"] == str(issue.id)

    api_key_client.post(_url(workspace, project, issue), {"duration": 30}, format="json")
    listed = api_key_client.get(_url(workspace, project, issue)).json()
    assert isinstance(listed, list) and len(listed) == 2

    totals = api_key_client.get(f"/api/v1/workspaces/{workspace.slug}/projects/{project.id}/total-worklogs/").json()
    assert totals == [{"issue_id": str(issue.id), "duration": 120}]

    patched = api_key_client.patch(_url(workspace, project, issue, body["id"]), {"duration": 45}, format="json")
    assert patched.status_code == status.HTTP_200_OK and patched.json()["duration"] == 45

    deleted = api_key_client.delete(_url(workspace, project, issue, body["id"]))
    assert deleted.status_code == status.HTTP_204_NO_CONTENT
    assert IssueWorkLog.objects.filter(issue=issue).count() == 1


@pytest.mark.contract
@pytest.mark.django_db
def test_zero_duration_is_rejected(api_key_client, workspace, project, issue):
    response = api_key_client.post(_url(workspace, project, issue), {"duration": 0}, format="json")
    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert not IssueWorkLog.objects.exists()


@pytest.mark.contract
@pytest.mark.django_db
def test_only_author_or_admin_can_change_a_log(api_key_client, workspace, project, issue, colleague, create_user):
    log = IssueWorkLog.objects.create(project=project, issue=issue, duration=60, logged_by=colleague)

    # caller is project admin: allowed
    response = api_key_client.patch(_url(workspace, project, issue, log.id), {"duration": 1}, format="json")
    assert response.status_code == status.HTTP_200_OK

    # demoted to plain member: someone else's log is off limits
    ProjectMember.objects.filter(project=project, member=create_user).update(role=15)
    response = api_key_client.delete(_url(workspace, project, issue, log.id))
    assert response.status_code == status.HTTP_403_FORBIDDEN
    assert IssueWorkLog.objects.filter(pk=log.id).exists()


@pytest.mark.contract
@pytest.mark.django_db
def test_issue_outside_url_project_is_404(api_key_client, workspace, project, colleague):
    other = _project(workspace, colleague, "OT")
    other_issue = Issue.objects.create(name="Other", project=other, workspace=workspace)

    response = api_key_client.post(_url(workspace, project, other_issue), {"duration": 10}, format="json")
    assert response.status_code == status.HTTP_404_NOT_FOUND
    assert not IssueWorkLog.objects.exists()


@pytest.mark.contract
@pytest.mark.django_db
def test_app_endpoint_matches(session_client, workspace, project, issue):
    url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/issues/{issue.id}/worklogs/"
    created = session_client.post(url, {"duration": 15, "description": "review"}, format="json")
    assert created.status_code == status.HTTP_201_CREATED, created.content
    assert session_client.get(url).json()[0]["duration"] == 15
