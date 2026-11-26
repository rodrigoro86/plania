# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Third party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.api.middleware.api_authentication import APIKeyAuthentication
from plane.api.rate_limit import ApiKeyRateThrottle
from plane.app.serializers import PageSerializer
from plane.app.views.page.base import PageViewSet
from plane.app.views.project.wiki import ensure_wiki_member, get_or_create_wiki_project
from plane.db.models import Page, Project, ProjectMember, WorkspaceMember

# Fields the public API may change on an existing page; lock, archive and parent have their own rules.
UPDATABLE_FIELDS = ("name", "description_html", "access", "color", "logo_props", "view_props")


def with_parent_id(data):
    # the Plane SDK reads `parent_id`; the app serializer calls it `parent`
    data["parent_id"] = data.get("parent")
    return data


class PageAPIViewSet(PageViewSet):
    """Public v1 (API key) pages, same logic as the app endpoint.

    Routes without a project (`/workspaces/<slug>/pages/...`, the SDK's "workspace pages") work on
    the workspace wiki, which is a hidden pages-only project.
    """

    authentication_classes = [APIKeyAuthentication]
    top_level_only = False

    def get_throttles(self):
        return [ApiKeyRateThrottle()]

    def initial(self, request, *args, **kwargs):
        # self.kwargs is the same dict the handler receives, so the wiki id reaches both
        # ProjectPagePermission (run by super().initial) and the action's project_id argument.
        if "project_id" not in self.kwargs:
            self.kwargs["project_id"] = None
            self.perform_authentication(request)
            member = (
                WorkspaceMember.objects.filter(workspace__slug=self.kwargs["slug"], member=request.user, is_active=True)
                .select_related("workspace")
                .first()
            )
            if member:
                wiki = get_or_create_wiki_project(member.workspace, request.user)
                ensure_wiki_member(wiki, request.user, member.role)
                self.kwargs["project_id"] = wiki.id
        super().initial(request, *args, **kwargs)

    def list(self, request, slug, project_id):
        queryset = self.get_queryset()
        if not self.can_view_all_pages(slug, project_id):
            queryset = queryset.filter(owned_by=request.user)
        return self.paginate(
            request=request,
            queryset=queryset,
            on_results=lambda pages: [with_parent_id(page) for page in PageSerializer(pages, many=True).data],
        )

    def can_view_all_pages(self, slug, project_id):
        is_guest = ProjectMember.objects.filter(
            workspace__slug=slug, project_id=project_id, member=self.request.user, role=5, is_active=True
        ).exists()
        return not is_guest or Project.objects.filter(pk=project_id, guest_view_all_features=True).exists()

    def retrieve(self, request, slug, project_id, page_id=None):
        response = super().retrieve(request, slug, project_id, page_id)
        if response.status_code == status.HTTP_200_OK:
            with_parent_id(response.data)
        return response

    def create(self, request, slug, project_id):
        if request.data.get("collection_id"):
            return Response({"error": "Collections are not supported"}, status=status.HTTP_400_BAD_REQUEST)
        # the body is written as HTML; the live server builds the editor document from it on first open
        request.data.pop("description_binary", None)
        request.data.pop("description_json", None)
        parent_id = request.data.pop("parent_id", None)
        if parent_id:
            if not Page.objects.filter(
                pk=parent_id, workspace__slug=slug, projects__id=project_id, project_pages__deleted_at__isnull=True
            ).exists():
                return Response({"error": "Parent page not found"}, status=status.HTTP_404_NOT_FOUND)
            request.data["parent"] = parent_id
        response = super().create(request, slug, project_id)
        if response.status_code == status.HTTP_201_CREATED:
            with_parent_id(response.data)
        return response

    def update(self, request, slug, project_id, page_id):
        page = Page.objects.get(
            pk=page_id, workspace__slug=slug, projects__id=project_id, project_pages__deleted_at__isnull=True
        )
        if page.archived_at:
            return Response({"error": "Page is archived"}, status=status.HTTP_400_BAD_REQUEST)
        data = {key: request.data[key] for key in UPDATABLE_FIELDS if key in request.data}
        request.data.clear()
        request.data.update(data)
        response = super().partial_update(request, slug, project_id, page_id)
        if response.status_code == status.HTTP_200_OK and "description_html" in data:
            # Drop the stored editor document so the live server rebuilds it from the new HTML.
            # shortcut: a page open in an editor right now keeps its in-memory copy and saves it
            # back over this change; push a live-server reload if pages get edited while open.
            Page.objects.filter(pk=page_id).update(description_binary=None, description_json={})
        if response.status_code == status.HTTP_200_OK:
            with_parent_id(response.data)
        return response
