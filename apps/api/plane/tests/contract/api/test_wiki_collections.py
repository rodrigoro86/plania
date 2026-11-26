# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""v1 collections (Plane MCP `collection` tool and `page set_collection`) served by the wiki's folders."""

from uuid import uuid4

import pytest
from rest_framework import status

from plane.db.models import Page, PageFolder, Project, ProjectMember, User, WorkspaceMember


def _base(workspace):
    return f"/api/v1/workspaces/{workspace.slug}"


@pytest.mark.contract
@pytest.mark.django_db
def test_collections_are_wiki_folders(api_key_client, workspace):
    base = _base(workspace)
    docs = api_key_client.post(f"{base}/collections/", {"name": "Docs"}, format="json")
    assert docs.status_code == status.HTTP_201_CREATED, docs.content
    docs_id = docs.json()["id"]
    wiki = Project.objects.get(workspace=workspace, is_wiki=True)
    assert PageFolder.objects.get(pk=docs_id).project_id == wiki.id

    renamed = api_key_client.patch(f"{base}/collections/{docs_id}/", {"name": "Guides"}, format="json")
    assert renamed.status_code == status.HTTP_200_OK and renamed.json()["name"] == "Guides"
    other_id = api_key_client.post(f"{base}/collections/", {"name": "Other"}, format="json").json()["id"]
    assert {c["name"] for c in api_key_client.get(f"{base}/collections/").json()} == {"Guides", "Other"}

    # create a page straight into a collection; retrieve reports where it is filed
    page = api_key_client.post(
        f"{base}/pages/", {"name": "Setup", "description_html": "<p>x</p>", "collection_id": docs_id}, format="json"
    ).json()
    assert page["collection_id"] == docs_id and page["page_collection_id"] == page["id"]
    listed = api_key_client.get(f"{base}/collections/{docs_id}/pages/").json()
    assert [row["page"]["name"] for row in listed["results"]] == ["Setup"]

    # move to another collection (what `page set_collection` sends), then unfile it
    moved = api_key_client.patch(
        f"{base}/collections/{docs_id}/pages/{page['id']}/", {"collection": other_id}, format="json"
    )
    assert moved.status_code == status.HTTP_200_OK and moved.json()["collection"] == other_id
    assert Page.objects.get(pk=page["id"]).folder_id is not None
    assert api_key_client.get(f"{base}/pages/{page['id']}/").json()["collection_id"] == other_id
    removed = api_key_client.delete(f"{base}/collections/{other_id}/pages/{page['id']}/")
    assert removed.status_code == status.HTTP_204_NO_CONTENT
    assert Page.objects.get(pk=page["id"]).folder_id is None

    # add an existing page, then delete the collection: the page survives at the root, unarchived
    added = api_key_client.post(f"{base}/collections/{docs_id}/pages/", {"page_ids": [page["id"]]}, format="json")
    assert added.status_code == status.HTTP_201_CREATED, added.content
    assert api_key_client.get(f"{base}/collections/{other_id}/pages-search/").json()[0]["id"] == page["id"]
    assert api_key_client.delete(f"{base}/collections/{docs_id}/").status_code == status.HTTP_204_NO_CONTENT
    survivor = Page.objects.get(pk=page["id"])
    assert survivor.folder_id is None and survivor.archived_at is None


@pytest.mark.contract
@pytest.mark.django_db
def test_private_collections_and_foreign_folders_are_refused(api_key_client, workspace, create_user):
    base = _base(workspace)
    assert api_key_client.post(f"{base}/collections/", {"name": "X", "access": 1}, format="json").status_code == 400
    project = Project.objects.create(name="P", identifier="PP", workspace=workspace, created_by=create_user)
    ProjectMember.objects.create(project=project, member=create_user, workspace=workspace, role=20)
    foreign = PageFolder.objects.create(project=project, name="Not wiki")
    assert api_key_client.get(f"{base}/collections/{foreign.id}/").status_code == status.HTTP_404_NOT_FOUND


@pytest.mark.contract
@pytest.mark.django_db
def test_guests_read_but_cannot_change_collections(api_client, workspace, create_user):
    from plane.db.models import APIToken

    guest = User.objects.create(email=f"g-{uuid4().hex[:8]}@plane.so", username=uuid4().hex[:8])
    WorkspaceMember.objects.create(workspace=workspace, member=guest, role=5)
    token = APIToken.objects.create(user=guest, label="g", token=f"plane_api_{uuid4().hex}")
    api_client.credentials(HTTP_X_API_KEY=token.token)
    base = _base(workspace)
    assert api_client.get(f"{base}/collections/").status_code == status.HTTP_200_OK
    assert api_client.post(f"{base}/collections/", {"name": "No"}, format="json").status_code == 403
