# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Django imports
from django.db import transaction

# Third Party imports
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ProjectEntityPermission, ProjectPagePermission
from plane.app.views.base import BaseAPIView
from plane.db.models import Page, PageFolder, Project


def _folder_payload(folder, page_ids):
    return {
        "id": str(folder.id),
        "name": folder.name,
        "parent": folder.parent_id and str(folder.parent_id),
        "page_ids": page_ids,
    }


def _project_folder(project_id, folder_id):
    """Resolve an optional folder id inside the project (None = root); 400 when it belongs elsewhere."""
    if not folder_id:
        return None
    folder = PageFolder.objects.filter(pk=folder_id, project_id=project_id).first()
    if folder is None:
        raise ValidationError({"folder": "Folder not found in this project"})
    return folder


class PageFolderEndpoint(BaseAPIView):
    """Wiki folders of a project. GET lists them with the ids of the pages inside; POST/PATCH/DELETE manage them."""

    permission_classes = [ProjectEntityPermission]

    def _folders(self, slug, project_id):
        return PageFolder.objects.filter(workspace__slug=slug, project_id=project_id)

    def get(self, request, slug, project_id):
        folders = list(self._folders(slug, project_id))
        page_ids = {}
        for page_id, folder_id in Page.objects.filter(
            folder__in=folders,
            project_pages__project_id=project_id,
            project_pages__deleted_at__isnull=True,
        ).values_list("id", "folder_id"):
            page_ids.setdefault(folder_id, []).append(str(page_id))
        return Response([_folder_payload(f, page_ids.get(f.id, [])) for f in folders])

    def post(self, request, slug, project_id):
        project = Project.objects.get(pk=project_id, workspace__slug=slug)
        name = (request.data.get("name") or "").strip()
        if not name:
            raise ValidationError({"name": "Folder name is required"})
        parent = _project_folder(project_id, request.data.get("parent"))
        folder = PageFolder.objects.create(project=project, parent=parent, name=name[:255])
        return Response(_folder_payload(folder, []), status=status.HTTP_201_CREATED)

    def patch(self, request, slug, project_id, pk):
        folder = self._folders(slug, project_id).get(pk=pk)
        if "name" in request.data:
            name = (request.data.get("name") or "").strip()
            if not name:
                raise ValidationError({"name": "Folder name is required"})
            folder.name = name[:255]
        if "parent" in request.data:
            parent = _project_folder(project_id, request.data.get("parent"))
            # walk up from the new parent: reaching this folder means a cycle
            ancestor = parent
            while ancestor is not None:
                if ancestor.id == folder.id:
                    raise ValidationError({"parent": "A folder cannot be moved into itself"})
                ancestor = ancestor.parent
            folder.parent = parent
        folder.save()
        return Response(_folder_payload(folder, []))

    def delete(self, request, slug, project_id, pk):
        folder = self._folders(slug, project_id).get(pk=pk)
        # nothing is lost: subfolders and pages move up to the deleted folder's parent
        with transaction.atomic():
            PageFolder.objects.filter(parent=folder).update(parent=folder.parent)
            Page.objects.filter(folder=folder).update(folder=folder.parent)
            folder.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PageFolderMoveEndpoint(BaseAPIView):
    """PATCH {"folder": id | null}: put a page into a wiki folder or back at the root."""

    permission_classes = [ProjectPagePermission]

    def patch(self, request, slug, project_id, page_id):
        folder = _project_folder(project_id, request.data.get("folder"))
        Page.objects.filter(pk=page_id, workspace__slug=slug).update(folder=folder)
        return Response({"page_id": str(page_id), "folder": folder and str(folder.id)})
