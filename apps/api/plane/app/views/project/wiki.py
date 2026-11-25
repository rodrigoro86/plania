# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Django imports
from django.db import IntegrityError, transaction

# Third Party imports
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import Project, ProjectIdentifier, ProjectMember, State, Workspace, WorkspaceMember
from plane.db.models.state import DEFAULT_STATES


def _free(model_qs, field, candidates):
    taken = set(model_qs.filter(**{f"{field}__in": candidates}).values_list(field, flat=True))
    return next(c for c in candidates if c not in taken)


def get_or_create_wiki_project(workspace: Workspace, user) -> Project:
    """The workspace's hidden wiki project, created on first use (pages only, every feature but pages off)."""
    wiki = Project.objects.filter(workspace=workspace, is_wiki=True).first()
    if wiki:
        return wiki
    names = ["Wiki"] + [f"Wiki {i}" for i in range(2, 50)]
    identifiers = ["WIKI"] + [f"WIKI{i}" for i in range(2, 50)]
    try:
        with transaction.atomic():
            wiki = Project.objects.create(
                workspace=workspace,
                name=_free(Project.objects.filter(workspace=workspace), "name", names),
                identifier=_free(ProjectIdentifier.objects.filter(workspace=workspace), "name", identifiers),
                is_wiki=True,
                network=2,
                page_view=True,
                cycle_view=False,
                module_view=False,
                issue_views_view=False,
                intake_view=False,
                created_by=user,
            )
            ProjectIdentifier.objects.create(name=wiki.identifier, project=wiki, workspace=workspace)
            # the project screens expect states to exist even though the wiki never shows work items
            State.objects.bulk_create(
                [
                    State(
                        name=state["name"],
                        color=state["color"],
                        project=wiki,
                        sequence=state["sequence"],
                        workspace=workspace,
                        group=state["group"],
                        default=state.get("default", False),
                        created_by=user,
                    )
                    for state in DEFAULT_STATES
                ]
            )
    except IntegrityError:
        # another request created it first
        wiki = Project.objects.get(workspace=workspace, is_wiki=True)
    return wiki


def ensure_wiki_member(wiki: Project, user, workspace_role: int) -> None:
    """Workspace members join the wiki with their workspace role (admin/member/guest)."""
    member = ProjectMember.objects.filter(project=wiki, member=user).first()
    if member is None:
        ProjectMember.objects.create(project=wiki, member=user, role=workspace_role, workspace=wiki.workspace)
    elif not member.is_active or member.role != workspace_role:
        member.is_active = True
        member.role = workspace_role
        member.save(update_fields=["is_active", "role", "updated_at"])


class WorkspaceWikiEndpoint(BaseAPIView):
    """POST: make sure the workspace wiki exists and the caller is in it; returns its project id."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def post(self, request, slug):
        workspace_member = WorkspaceMember.objects.select_related("workspace").get(
            workspace__slug=slug, member=request.user, is_active=True
        )
        wiki = get_or_create_wiki_project(workspace_member.workspace, request.user)
        ensure_wiki_member(wiki, request.user, workspace_member.role)
        return Response({"project_id": str(wiki.id), "identifier": wiki.identifier})
