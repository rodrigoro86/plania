# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Django imports
from django.db.models import Sum

# Third Party imports
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ProjectEntityPermission, issue_hidden_from_guest
from plane.app.serializers import IssueWorkLogSerializer
from plane.app.views.base import BaseAPIView
from plane.db.models import Issue, IssueWorkLog, ProjectMember
from plane.db.models.project import ROLE


class IssueWorkLogMixin:
    """Work item time tracking. Mixed into both the app (session) and the public v1 (API key) base views,
    so the routes match the official SDK: .../work-items/<issue_id>/worklogs/[<pk>/]. Durations are minutes."""

    permission_classes = [ProjectEntityPermission]

    def _worklogs(self, slug, project_id, issue_id):
        if issue_hidden_from_guest(self.request, slug, project_id, issue_id):
            raise PermissionDenied("You are not allowed to view this work item")
        return IssueWorkLog.objects.filter(
            workspace__slug=slug,
            project_id=project_id,
            issue_id=issue_id,
            project__archived_at__isnull=True,
        ).order_by("-created_at")

    def _can_change(self, worklog):
        if worklog.logged_by_id == self.request.user.id:
            return True
        return ProjectMember.objects.filter(
            project_id=worklog.project_id,
            member=self.request.user,
            role=ROLE.ADMIN.value,
            is_active=True,
        ).exists()

    def get(self, request, slug, project_id, issue_id, pk=None):
        worklogs = self._worklogs(slug, project_id, issue_id)
        if pk:
            return Response(IssueWorkLogSerializer(worklogs.get(pk=pk)).data)
        return Response(IssueWorkLogSerializer(worklogs, many=True).data)

    def post(self, request, slug, project_id, issue_id):
        self._worklogs(slug, project_id, issue_id)  # guest check
        Issue.objects.get(pk=issue_id, workspace__slug=slug, project_id=project_id)
        serializer = IssueWorkLogSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(project_id=project_id, issue_id=issue_id, logged_by=request.user)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    def patch(self, request, slug, project_id, issue_id, pk):
        worklog = self._worklogs(slug, project_id, issue_id).get(pk=pk)
        if not self._can_change(worklog):
            raise PermissionDenied("Only the author or a project admin can edit this work log")
        serializer = IssueWorkLogSerializer(worklog, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    def delete(self, request, slug, project_id, issue_id, pk):
        worklog = self._worklogs(slug, project_id, issue_id).get(pk=pk)
        if not self._can_change(worklog):
            raise PermissionDenied("Only the author or a project admin can delete this work log")
        worklog.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ProjectWorkLogSummaryMixin:
    """Total minutes logged per work item in a project: [{"issue_id", "duration"}]."""

    permission_classes = [ProjectEntityPermission]

    def get(self, request, slug, project_id):
        # guests could otherwise see totals for work items hidden from them
        if not ProjectMember.objects.filter(
            workspace__slug=slug,
            project_id=project_id,
            member=request.user,
            role__gte=ROLE.MEMBER.value,
            is_active=True,
        ).exists():
            raise PermissionDenied("Only project members can view the work log summary")
        totals = (
            IssueWorkLog.objects.filter(
                workspace__slug=slug,
                project_id=project_id,
                project__archived_at__isnull=True,
                issue__deleted_at__isnull=True,
            )
            .values("issue_id")
            .annotate(duration=Sum("duration"))
            .order_by("issue_id")
        )
        return Response([{"issue_id": str(t["issue_id"]), "duration": t["duration"]} for t in totals])


class IssueWorkLogEndpoint(IssueWorkLogMixin, BaseAPIView):
    pass


class ProjectWorkLogSummaryEndpoint(ProjectWorkLogSummaryMixin, BaseAPIView):
    pass
