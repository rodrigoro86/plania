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
from plane.db.models import Page, PageFolder, Project, ProjectMember, WorkspaceMember

# Fields the public API may change on an existing page; lock, archive and parent have their own rules.
UPDATABLE_FIELDS = ("name", "description_html", "access", "color", "logo_props", "view_props")


def with_sdk_ids(data, folder_id=None, lookup=True):
    """Add the ids the Plane SDK reads: `parent_id`, and the wiki folder as `collection_id`.

    A page sits in at most one folder, so the page id doubles as its `page_collection_id`.
    """
    if lookup:
        folder_id = Page.objects.filter(pk=data["id"]).values_list("folder_id", flat=True).first()
    data["parent_id"] = data.get("parent")
    data["collection_id"] = folder_id and str(folder_id)
    data["page_collection_id"] = folder_id and str(data["id"])
    return data


def resolve_wiki_id(slug, user):
    """The workspace wiki's project id (created on first use, caller added with their workspace role), or None."""
    member = (
        WorkspaceMember.objects.filter(workspace__slug=slug, member=user, is_active=True)
        .select_related("workspace")
        .first()
    )
    if member is None:
        return None
    wiki = get_or_create_wiki_project(member.workspace, user)
    ensure_wiki_member(wiki, user, member.role)
    return wiki.id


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
            self.perform_authentication(request)
            self.kwargs["project_id"] = resolve_wiki_id(self.kwargs["slug"], request.user)
        super().initial(request, *args, **kwargs)

    def list(self, request, slug, project_id):
        queryset = self.get_queryset()
        if not self.can_view_all_pages(slug, project_id):
            queryset = queryset.filter(owned_by=request.user)
        return self.paginate(
            request=request,
            queryset=queryset,
            on_results=lambda pages: [
                with_sdk_ids(PageSerializer(page).data, page.folder_id, lookup=False) for page in pages
            ],
        )

    def can_view_all_pages(self, slug, project_id):
        is_guest = ProjectMember.objects.filter(
            workspace__slug=slug, project_id=project_id, member=self.request.user, role=5, is_active=True
        ).exists()
        return not is_guest or Project.objects.filter(pk=project_id, guest_view_all_features=True).exists()

    def retrieve(self, request, slug, project_id, page_id=None):
        response = super().retrieve(request, slug, project_id, page_id)
        if response.status_code == status.HTTP_200_OK:
            with_sdk_ids(response.data)
        return response

    def create(self, request, slug, project_id):
        folder = None
        if collection_id := request.data.pop("collection_id", None):
            # collections are the project's wiki folders
            folder = PageFolder.objects.filter(pk=collection_id, project_id=project_id).first()
            if folder is None:
                return Response({"error": "Collection not found"}, status=status.HTTP_404_NOT_FOUND)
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
            if folder:
                Page.objects.filter(pk=response.data["id"]).update(folder=folder)
            with_sdk_ids(response.data)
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
            with_sdk_ids(response.data)
        return response
