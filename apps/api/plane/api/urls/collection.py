# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.urls import path

from plane.api.views import (
    CollectionAPIEndpoint,
    CollectionPageAPIEndpoint,
    CollectionPageDetailAPIEndpoint,
    CollectionPageSearchAPIEndpoint,
)

# Collections are the workspace wiki's folders (see plane/api/views/collection.py).
urlpatterns = [
    path(
        "workspaces/<str:slug>/collections/",
        CollectionAPIEndpoint.as_view(http_method_names=["get", "post"]),
        name="wiki-collections",
    ),
    path(
        "workspaces/<str:slug>/collections/<uuid:pk>/",
        CollectionAPIEndpoint.as_view(http_method_names=["get", "patch", "delete"]),
        name="wiki-collection",
    ),
    path(
        "workspaces/<str:slug>/collections/<uuid:collection_id>/pages/",
        CollectionPageAPIEndpoint.as_view(http_method_names=["get", "post"]),
        name="wiki-collection-pages",
    ),
    path(
        "workspaces/<str:slug>/collections/<uuid:collection_id>/pages/<uuid:page_id>/",
        CollectionPageDetailAPIEndpoint.as_view(http_method_names=["patch", "delete"]),
        name="wiki-collection-page",
    ),
    path(
        "workspaces/<str:slug>/collections/<uuid:collection_id>/pages-search/",
        CollectionPageSearchAPIEndpoint.as_view(http_method_names=["get"]),
        name="wiki-collection-pages-search",
    ),
]
