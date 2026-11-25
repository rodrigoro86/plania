# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Opening a work item attachment asks for an inline (in-browser) URL with the stored content type, so
S3Storage can keep unsafe types (svg, html, ...) as downloads."""

from unittest import mock

import pytest
from rest_framework import status

from plane.db.models import FileAsset, Issue, Project, ProjectMember


@pytest.mark.contract
@pytest.mark.django_db
def test_attachment_opens_inline_with_content_type(session_client, workspace, create_user):
    project = Project.objects.create(name="Att", identifier="ATT", workspace=workspace, created_by=create_user)
    ProjectMember.objects.create(project=project, member=create_user, workspace=workspace, role=20)
    issue = Issue.objects.create(name="With image", project=project, workspace=workspace)
    asset = FileAsset.objects.create(
        asset="x/photo.png",
        attributes={"name": "photo.png", "type": "image/png", "size": 10},
        entity_type=FileAsset.EntityTypeContext.ISSUE_ATTACHMENT,
        workspace=workspace,
        project=project,
        issue=issue,
        is_uploaded=True,
    )

    with mock.patch("plane.app.views.issue.attachment.S3Storage") as storage:
        storage.return_value.generate_presigned_url.return_value = "http://testserver/uploads/x/photo.png"
        base = f"/api/assets/v2/workspaces/{workspace.slug}/projects/{project.id}"
        url = f"{base}/issues/{issue.id}/attachments/{asset.id}/"
        response = session_client.get(url)

    assert response.status_code == status.HTTP_302_FOUND, response.content
    kwargs = storage.return_value.generate_presigned_url.call_args.kwargs
    assert kwargs["disposition"] == "inline" and kwargs["content_type"] == "image/png"
