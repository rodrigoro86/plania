# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Module imports
from plane.api.views.base import BaseAPIView
from plane.app.views.issue.worklog import IssueWorkLogMixin, ProjectWorkLogSummaryMixin


class IssueWorkLogAPIEndpoint(IssueWorkLogMixin, BaseAPIView):
    """Public v1 (API key) work logs, same logic as the app endpoint."""


class ProjectWorkLogSummaryAPIEndpoint(ProjectWorkLogSummaryMixin, BaseAPIView):
    """Public v1 (API key) total minutes per work item."""
