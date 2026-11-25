# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Third Party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ProjectEntityPermission
from plane.app.serializers import WorkItemTemplateSerializer
from plane.app.views.base import BaseAPIView
from plane.db.models import Project, WorkItemTemplate


class WorkItemTemplateEndpoint(BaseAPIView):
    """Project work item templates: list/create at the collection, patch/delete by id."""

    permission_classes = [ProjectEntityPermission]

    def _templates(self, slug, project_id):
        return WorkItemTemplate.objects.filter(
            workspace__slug=slug, project_id=project_id, project__archived_at__isnull=True
        )

    def _serializer(self, project_id, *args, **kwargs):
        return WorkItemTemplateSerializer(*args, context={"project_id": project_id}, **kwargs)

    def get(self, request, slug, project_id):
        return Response(self._serializer(project_id, self._templates(slug, project_id), many=True).data)

    def post(self, request, slug, project_id):
        Project.objects.get(pk=project_id, workspace__slug=slug)
        serializer = self._serializer(project_id, data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(project_id=project_id)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    def patch(self, request, slug, project_id, pk):
        template = self._templates(slug, project_id).get(pk=pk)
        serializer = self._serializer(project_id, template, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    def delete(self, request, slug, project_id, pk):
        self._templates(slug, project_id).get(pk=pk).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
