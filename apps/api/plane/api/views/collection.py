# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Public v1 (API key) collections for the Plane MCP, served by the workspace wiki's folders.

The SDK's flat collections map onto wiki folders: every folder (subfolders too) is listed, new
ones are created at the wiki root, and filing a page into a collection moves it into that folder.
A page sits in at most one folder, so its "page-collection membership" id is the page id itself.
Collection members and private collections do not exist here.
"""

# Django imports
from django.db import transaction
from django.db.models import Q

# Third party imports
from rest_framework import status
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.response import Response

# Module imports
from plane.api.views.base import BaseAPIView
from plane.api.views.page import resolve_wiki_id
from plane.app.permissions import ROLE
from plane.app.serializers import PageSerializer
from plane.db.models import Page, PageDrawing, PageFolder, ProjectMember


def _collection(folder, has_pages):
    path, parent = [folder.name], folder.parent
    while parent is not None:
        path.insert(0, parent.name)
        parent = parent.parent
    return {
        "id": str(folder.id),
        "name": folder.name,
        "path": " / ".join(path),
        "parent_id": folder.parent_id and str(folder.parent_id),
        "access": 0,
        "has_pages": has_pages,
        "is_default": False,
        "is_global": True,
        "logo_props": {},
        "sort_order": 0,
        "workspace": str(folder.workspace_id),
        "created_at": folder.created_at,
        "updated_at": folder.updated_at,
        "created_by": folder.created_by_id and str(folder.created_by_id),
        "updated_by": folder.updated_by_id and str(folder.updated_by_id),
    }


def _membership(page, folder_id):
    return {
        "id": str(page.id),
        "collection": folder_id and str(folder_id),
        "page": str(page.id),
        "workspace": str(page.workspace_id),
        "sort_order": page.sort_order,
        "created_at": page.created_at,
        "updated_at": page.updated_at,
    }


class WikiCollectionMixin:
    def wiki(self, request, slug, write=False):
        """The wiki project id; reading needs wiki membership, changing needs member or admin."""
        wiki_id = resolve_wiki_id(slug, request.user)
        role = (
            ProjectMember.objects.filter(project_id=wiki_id, member=request.user, is_active=True)
            .values_list("role", flat=True)
            .first()
        )
        if wiki_id is None or role is None:
            raise PermissionDenied("You are not a member of this workspace")
        if write and role < ROLE.MEMBER.value:
            raise PermissionDenied("Guests cannot change the wiki")
        return wiki_id

    def folder(self, wiki_id, folder_id):
        folder = PageFolder.objects.filter(pk=folder_id, project_id=wiki_id).select_related("parent").first()
        if folder is None:
            raise NotFound("Collection not found")
        return folder

    def pages(self, request, wiki_id):
        """Wiki pages the caller can see: their own and the public ones."""
        return Page.objects.filter(
            project_pages__project_id=wiki_id,
            project_pages__deleted_at__isnull=True,
        ).filter(Q(owned_by=request.user) | Q(access=Page.PUBLIC_ACCESS))


class CollectionAPIEndpoint(WikiCollectionMixin, BaseAPIView):
    def get(self, request, slug, pk=None):
        wiki_id = self.wiki(request, slug)
        if pk:
            folder = self.folder(wiki_id, pk)
            return Response(_collection(folder, Page.objects.filter(folder=folder).exists()))
        folders = PageFolder.objects.filter(project_id=wiki_id).select_related("parent")
        filled = set(Page.objects.filter(folder__in=folders).values_list("folder_id", flat=True))
        return Response([_collection(f, f.id in filled) for f in folders])

    def post(self, request, slug):
        wiki_id = self.wiki(request, slug, write=True)
        name = (request.data.get("name") or "").strip()
        if not name:
            raise ValidationError({"name": "Collection name is required"})
        if request.data.get("access") == 1:
            raise ValidationError({"access": "Private collections are not supported"})
        parent = self.folder(wiki_id, request.data["parent_id"]) if request.data.get("parent_id") else None
        folder = PageFolder.objects.create(project_id=wiki_id, parent=parent, name=name[:255])
        return Response(_collection(folder, False), status=status.HTTP_201_CREATED)

    def patch(self, request, slug, pk):
        if "access" in request.data:
            raise ValidationError({"access": "The access of a collection cannot be changed"})
        folder = self.folder(self.wiki(request, slug, write=True), pk)
        if "name" in request.data:
            name = (request.data.get("name") or "").strip()
            if not name:
                raise ValidationError({"name": "Collection name is required"})
            folder.name = name[:255]
            folder.save()
        return Response(_collection(folder, Page.objects.filter(folder=folder).exists()))

    def delete(self, request, slug, pk):
        folder = self.folder(self.wiki(request, slug, write=True), pk)
        # Unlike the SDK's default (archive the pages), nothing is archived: as when a folder is
        # deleted in the app, its subfolders, pages and drawings move up to its parent.
        with transaction.atomic():
            PageFolder.objects.filter(parent=folder).update(parent=folder.parent)
            Page.objects.filter(folder=folder).update(folder=folder.parent)
            PageDrawing.objects.filter(folder=folder).update(folder=folder.parent)
            folder.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class CollectionPageAPIEndpoint(WikiCollectionMixin, BaseAPIView):
    def get(self, request, slug, collection_id):
        wiki_id = self.wiki(request, slug)
        folder = self.folder(wiki_id, collection_id)
        queryset = self.pages(request, wiki_id).filter(folder=folder).order_by("sort_order", "id")
        if search := request.query_params.get("search"):
            queryset = queryset.filter(name__icontains=search)
        if parent_id := request.query_params.get("parent_id"):
            queryset = queryset.filter(parent_id=parent_id)
        return self.paginate(
            request=request,
            queryset=queryset,
            on_results=lambda pages: [
                {
                    "page_collection_id": str(page.id),
                    "collection_id": str(folder.id),
                    "parent_id": page.parent_id and str(page.parent_id),
                    "sort_order": page.sort_order,
                    "page": PageSerializer(page).data,
                }
                for page in pages
            ],
        )

    def post(self, request, slug, collection_id):
        wiki_id = self.wiki(request, slug, write=True)
        folder = self.folder(wiki_id, collection_id)
        page_ids = request.data.get("page_ids")
        if not isinstance(page_ids, list) or not page_ids:
            raise ValidationError({"page_ids": "A list of page ids is required"})
        pages = list(self.pages(request, wiki_id).filter(pk__in=page_ids))
        if len(pages) != len(set(page_ids)):
            raise NotFound("Some pages were not found in the wiki")
        Page.objects.filter(pk__in=[p.id for p in pages]).update(folder=folder)
        return Response([_membership(p, folder.id) for p in pages], status=status.HTTP_201_CREATED)


class CollectionPageDetailAPIEndpoint(WikiCollectionMixin, BaseAPIView):
    def _page(self, request, slug, collection_id, page_id):
        wiki_id = self.wiki(request, slug, write=True)
        page = self.pages(request, wiki_id).filter(pk=page_id, folder_id=collection_id).first()
        if page is None:
            raise NotFound("The page is not in this collection")
        return wiki_id, page

    def patch(self, request, slug, collection_id, page_id):
        wiki_id, page = self._page(request, slug, collection_id, page_id)
        target = request.data.get("collection")
        if target:
            page.folder = self.folder(wiki_id, target)
            Page.objects.filter(pk=page.id).update(folder=page.folder)
        return Response(_membership(page, page.folder_id))

    def delete(self, request, slug, collection_id, page_id):
        _, page = self._page(request, slug, collection_id, page_id)
        Page.objects.filter(pk=page.id).update(folder=None)
        return Response(status=status.HTTP_204_NO_CONTENT)


class CollectionPageSearchAPIEndpoint(WikiCollectionMixin, BaseAPIView):
    def get(self, request, slug, collection_id):
        wiki_id = self.wiki(request, slug)
        folder = self.folder(wiki_id, collection_id)
        queryset = self.pages(request, wiki_id).exclude(folder=folder).filter(archived_at__isnull=True)
        if search := request.query_params.get("search"):
            queryset = queryset.filter(name__icontains=search)
        return Response(
            [{"id": str(p.id), "name": p.name, "logo_props": p.logo_props} for p in queryset.order_by("name")[:100]]
        )
