# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Third Party imports
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ProjectEntityPermission, issue_hidden_from_guest
from plane.app.serializers import IssueRecurrenceSerializer
from plane.app.views.base import BaseAPIView
from plane.bgtasks.recurring_issue_task import project_today, schedule_next
from plane.db.models import Issue, IssueRecurrence


class IssueRecurrenceEndpoint(BaseAPIView):
    """One recurrence per work item: GET (204 when none), PUT (create or replace), DELETE."""

    permission_classes = [ProjectEntityPermission]

    def _issue(self, request, slug, project_id, issue_id):
        if issue_hidden_from_guest(request, slug, project_id, issue_id):
            raise PermissionDenied("You are not allowed to view this work item")
        return Issue.objects.get(pk=issue_id, workspace__slug=slug, project_id=project_id)

    def get(self, request, slug, project_id, issue_id):
        issue = self._issue(request, slug, project_id, issue_id)
        recurrence = IssueRecurrence.objects.filter(issue=issue).first()
        if not recurrence:
            return Response(status=status.HTTP_204_NO_CONTENT)
        return Response(IssueRecurrenceSerializer(recurrence).data)

    def put(self, request, slug, project_id, issue_id):
        issue = self._issue(request, slug, project_id, issue_id)
        existing = IssueRecurrence.objects.filter(issue=issue).first()
        serializer = IssueRecurrenceSerializer(existing, data=request.data)
        serializer.is_valid(raise_exception=True)
        recurrence = serializer.save(project_id=project_id, issue=issue)
        today = project_today(recurrence)
        # don't create today's copy twice when a rule is edited after it already ran today
        ran_today = recurrence.last_run_at and project_today(recurrence, recurrence.last_run_at) >= today
        schedule_next(recurrence, after=today if ran_today else None)
        recurrence.save(update_fields=["next_run_date", "updated_at"])
        code = status.HTTP_200_OK if existing else status.HTTP_201_CREATED
        return Response(IssueRecurrenceSerializer(recurrence).data, status=code)

    def delete(self, request, slug, project_id, issue_id):
        issue = self._issue(request, slug, project_id, issue_id)
        IssueRecurrence.objects.filter(issue=issue).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
