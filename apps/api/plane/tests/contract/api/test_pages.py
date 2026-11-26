# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""v1 pages (used by the Plane MCP): project pages, and workspace routes that work on the wiki."""

from uuid import uuid4

import pytest
from rest_framework import status

from plane.db.models import Page, Project, ProjectMember, User


@pytest.fixture
def project(workspace, create_user):
    project = Project.objects.create(name="Docs", identifier="DOCS", workspace=workspace, created_by=create_user)
    ProjectMember.objects.create(project=project, member=create_user, workspace=workspace, role=20)
    return project


@pytest.mark.contract
@pytest.mark.django_db
def test_project_page_crud_with_nesting_and_archive(api_key_client, workspace, project):
    base = f"/api/v1/workspaces/{workspace.slug}/projects/{project.id}/pages/"
    parent = api_key_client.post(base, {"name": "Parent", "description_html": "<p>a</p>"}, format="json")
    assert parent.status_code == status.HTTP_201_CREATED, parent.content
    parent_id = parent.json()["id"]
    child = api_key_client.post(
        base, {"name": "Child", "description_html": "<p>b</p>", "parent_id": parent_id}, format="json"
    )
    assert child.status_code == status.HTTP_201_CREATED, child.content
    child_id = child.json()["id"]
    assert child.json()["parent_id"] == parent_id

    listed = api_key_client.get(base).json()
    assert {p["id"] for p in listed["results"]} == {parent_id, child_id}
    assert api_key_client.get(f"{base}{child_id}/").json()["description_html"] == "<p>b</p>"

    # a new body replaces the stored editor document so the live server rebuilds it from the HTML
    Page.objects.filter(pk=child_id).update(description_binary=b"old")
    updated = api_key_client.put(f"{base}{child_id}/", {"description_html": "<p>new</p>"}, format="json")
    assert updated.status_code == status.HTTP_200_OK, updated.content
    page = Page.objects.get(pk=child_id)
    assert page.description_html == "<p>new</p>" and page.description_binary is None

    assert api_key_client.delete(f"{base}{child_id}/").status_code == status.HTTP_400_BAD_REQUEST
    assert api_key_client.post(f"{base}{child_id}/archive/").status_code == status.HTTP_200_OK
    assert api_key_client.put(f"{base}{child_id}/", {"name": "x"}, format="json").status_code == 400
    assert api_key_client.delete(f"{base}{child_id}/").status_code == status.HTTP_204_NO_CONTENT


@pytest.mark.contract
@pytest.mark.django_db
def test_workspace_routes_use_the_wiki(api_key_client, workspace, project):
    base = f"/api/v1/workspaces/{workspace.slug}/pages/"
    created = api_key_client.post(base, {"name": "Onboarding", "description_html": "<p>hi</p>"}, format="json")
    assert created.status_code == status.HTTP_201_CREATED, created.content
    wiki = Project.objects.get(workspace=workspace, is_wiki=True)
    assert created.json()["project_ids"] == [str(wiki.id)]
    assert [p["name"] for p in api_key_client.get(base).json()["results"]] == ["Onboarding"]
    assert api_key_client.get(f"{base}{created.json()['id']}/").status_code == status.HTTP_200_OK


@pytest.mark.contract
@pytest.mark.django_db
def test_pages_of_another_project_are_hidden(api_key_client, workspace, project, create_user):
    other = Project.objects.create(name="Secret", identifier="SEC", workspace=workspace, created_by=create_user)
    owner = User.objects.create(email=f"o-{uuid4().hex[:8]}@plane.so", username=uuid4().hex[:8])
    page = Page.objects.create(name="Hidden", workspace=workspace, owned_by=owner)
    page.projects.add(other, through_defaults={"workspace": workspace})
    url = f"/api/v1/workspaces/{workspace.slug}/projects/{project.id}/pages/{page.id}/"
    assert api_key_client.get(url).status_code in (status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND)
    assert (
        api_key_client.get(f"/api/v1/workspaces/{workspace.slug}/projects/{other.id}/pages/{page.id}/").status_code
        == status.HTTP_403_FORBIDDEN
    )
