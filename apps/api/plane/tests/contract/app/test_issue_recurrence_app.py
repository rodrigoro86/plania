# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Recurring work items: date math, the endpoint, and the beat task that creates the copies."""

from datetime import date, timedelta
from unittest import mock

import pytest
from django.utils import timezone
from rest_framework import status

from plane.bgtasks.recurring_issue_task import create_recurring_issues, occurrence_date
from plane.db.models import Issue, IssueAssignee, IssueRecurrence, Project, ProjectMember


@pytest.fixture(autouse=True)
def _no_side_effects():
    with mock.patch("plane.bgtasks.recurring_issue_task.issue_activity"):
        yield


@pytest.fixture
def project(workspace, create_user):
    project = Project.objects.create(name="Rec", identifier="REC", workspace=workspace, created_by=create_user)
    ProjectMember.objects.create(project=project, member=create_user, workspace=workspace, role=20)
    return project


@pytest.fixture
def template(project, create_user):
    issue = Issue.objects.create(
        name="Weekly report",
        project=project,
        workspace=project.workspace,
        priority="high",
        start_date=date(2026, 1, 5),
        target_date=date(2026, 1, 7),
    )
    # save() blanks created_by without a request user
    Issue.objects.filter(pk=issue.pk).update(created_by=create_user)
    issue.refresh_from_db()
    IssueAssignee.objects.create(issue=issue, assignee=create_user, project=project, workspace=project.workspace)
    return issue


def _url(workspace, project, issue):
    return f"/api/workspaces/{workspace.slug}/projects/{project.id}/issues/{issue.id}/recurrence/"


@pytest.mark.unit
def test_occurrence_dates_keep_month_end():
    start = date(2026, 1, 31)
    assert [occurrence_date(start, "monthly", 1, i) for i in range(3)] == [
        date(2026, 1, 31),
        date(2026, 2, 28),
        date(2026, 3, 31),
    ]
    assert occurrence_date(date(2026, 1, 1), "weekly", 2, 1) == date(2026, 1, 15)


@pytest.mark.contract
@pytest.mark.django_db
def test_put_get_delete(session_client, workspace, project, template):
    today = timezone.now().date()
    payload = {"interval_type": "weekly", "interval_count": 1, "start_date": str(today + timedelta(days=3))}

    created = session_client.put(_url(workspace, project, template), payload, format="json")
    assert created.status_code == status.HTTP_201_CREATED, created.content
    assert created.json()["next_run_date"] == str(today + timedelta(days=3))

    assert session_client.get(_url(workspace, project, template)).json()["interval_type"] == "weekly"

    bad = session_client.put(
        _url(workspace, project, template),
        {**payload, "end_date": str(today)},
        format="json",
    )
    assert bad.status_code == status.HTTP_400_BAD_REQUEST

    assert session_client.delete(_url(workspace, project, template)).status_code == status.HTTP_204_NO_CONTENT
    assert session_client.get(_url(workspace, project, template)).status_code == status.HTTP_204_NO_CONTENT


@pytest.mark.contract
@pytest.mark.django_db
def test_task_creates_one_copy_and_advances(project, template, create_user):
    today = timezone.now().date()
    # due three weeks ago: one copy only, next run moves past today
    recurrence = IssueRecurrence.objects.create(
        project=project,
        issue=template,
        interval_type="weekly",
        interval_count=1,
        start_date=today - timedelta(weeks=3),
        next_run_date=today - timedelta(weeks=3),
    )

    create_recurring_issues()

    copies = Issue.objects.filter(project=project).exclude(pk=template.pk)
    assert copies.count() == 1
    copy = copies.get()
    assert copy.name == template.name and copy.priority == "high"
    assert copy.created_by_id == create_user.id
    assert copy.start_date == today - timedelta(weeks=3)
    assert copy.target_date == copy.start_date + timedelta(days=2)
    assert list(copy.assignees.values_list("id", flat=True)) == [create_user.id]

    recurrence.refresh_from_db()
    assert recurrence.occurrences == 1 and recurrence.next_run_date > today

    create_recurring_issues()  # nothing due now
    assert Issue.objects.filter(project=project).count() == 2


@pytest.mark.contract
@pytest.mark.django_db
def test_task_stops_after_end_date(project, template):
    today = timezone.now().date()
    recurrence = IssueRecurrence.objects.create(
        project=project,
        issue=template,
        interval_type="daily",
        interval_count=1,
        start_date=today,
        end_date=today,
        next_run_date=today,
    )

    create_recurring_issues()

    recurrence.refresh_from_db()
    assert recurrence.occurrences == 1 and recurrence.next_run_date is None
