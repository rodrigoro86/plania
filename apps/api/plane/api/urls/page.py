# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.urls import path

from plane.api.views import PageAPIViewSet

pages = PageAPIViewSet.as_view({"get": "list", "post": "create"})
page = PageAPIViewSet.as_view({"get": "retrieve", "put": "update", "patch": "update", "delete": "destroy"})
archive = PageAPIViewSet.as_view({"post": "archive", "delete": "unarchive"})

# Routes without a project work on the workspace wiki (see PageAPIViewSet).
urlpatterns = [
    path("workspaces/<str:slug>/projects/<uuid:project_id>/pages/", pages, name="project-pages"),
    path("workspaces/<str:slug>/projects/<uuid:project_id>/pages/<uuid:page_id>/", page, name="project-page"),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages/<uuid:page_id>/archive/",
        archive,
        name="project-page-archive",
    ),
    path("workspaces/<str:slug>/pages/", pages, name="wiki-pages"),
    path("workspaces/<str:slug>/pages/<uuid:page_id>/", page, name="wiki-page"),
    path("workspaces/<str:slug>/pages/<uuid:page_id>/archive/", archive, name="wiki-page-archive"),
]
