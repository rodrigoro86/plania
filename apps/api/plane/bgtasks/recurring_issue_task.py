# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Python imports
import json
from datetime import date, datetime
from zoneinfo import ZoneInfo

# Third party imports
from celery import shared_task
from dateutil.relativedelta import relativedelta

# Django imports
from django.db import transaction
from django.utils import timezone

# Module imports
from plane.bgtasks.issue_activities_task import issue_activity
from plane.db.models import Issue, IssueAssignee, IssueLabel, IssueRecurrence
from plane.utils.exception_logger import log_exception

_STEP = {
    IssueRecurrence.IntervalType.DAILY: lambda n: relativedelta(days=n),
    IssueRecurrence.IntervalType.WEEKLY: lambda n: relativedelta(weeks=n),
    IssueRecurrence.IntervalType.MONTHLY: lambda n: relativedelta(months=n),
    IssueRecurrence.IntervalType.YEARLY: lambda n: relativedelta(years=n),
}


def occurrence_date(start: date, interval_type: str, interval_count: int, index: int) -> date:
    """The `index`-th run (0 = start). Computed from `start` so Jan 31 monthly gives Feb 28, then Mar 31."""
    return start + _STEP[interval_type](interval_count * index)


def first_run_on_or_after(start: date, interval_type: str, interval_count: int, day: date) -> tuple[date, int]:
    index = 0
    run = start
    while run < day:
        index += 1
        run = occurrence_date(start, interval_type, interval_count, index)
    return run, index


def project_today(recurrence: IssueRecurrence, moment: datetime | None = None) -> date:
    """Calendar date of `moment` (default: now) in the project's timezone."""
    try:
        tz = ZoneInfo(recurrence.project.timezone or "UTC")
    except Exception:
        tz = ZoneInfo("UTC")
    return (moment or timezone.now()).astimezone(tz).date()


def schedule_next(recurrence: IssueRecurrence, after: date | None = None) -> None:
    """Set `next_run_date` to the first run strictly after `after` (or on/after today when None)."""
    day = (after + relativedelta(days=1)) if after else project_today(recurrence)
    run, _ = first_run_on_or_after(recurrence.start_date, recurrence.interval_type, recurrence.interval_count, day)
    recurrence.next_run_date = None if recurrence.end_date and run > recurrence.end_date else run


def copy_issue(template: Issue, run_date: date, author_id=None) -> Issue:
    start_date = run_date
    target_date = None
    if template.target_date:
        span = (template.target_date - template.start_date) if template.start_date else relativedelta()
        target_date = run_date + span
    copy = Issue(
        project_id=template.project_id,
        name=template.name,
        description_html=template.description_html,
        description_json=template.description_json,
        description_binary=template.description_binary,
        priority=template.priority,
        estimate_point_id=template.estimate_point_id,
        parent_id=template.parent_id,
        type_id=template.type_id,
        start_date=start_date,
        target_date=target_date,
        created_by_id=author_id,
        updated_by_id=author_id,
    )
    # no request user in celery: keep the given author instead of letting save() blank it
    copy.save(disable_auto_set_user=True)
    IssueAssignee.objects.bulk_create(
        [
            IssueAssignee(
                issue=copy,
                assignee_id=a.assignee_id,
                project_id=template.project_id,
                workspace_id=template.workspace_id,
                created_by_id=author_id,
            )
            for a in IssueAssignee.objects.filter(issue=template)
        ],
        ignore_conflicts=True,
    )
    IssueLabel.objects.bulk_create(
        [
            IssueLabel(
                issue=copy,
                label_id=lbl.label_id,
                project_id=template.project_id,
                workspace_id=template.workspace_id,
                created_by_id=author_id,
            )
            for lbl in IssueLabel.objects.filter(issue=template)
        ],
        ignore_conflicts=True,
    )
    return copy


@shared_task
def create_recurring_issues():
    due = IssueRecurrence.objects.filter(
        is_active=True,
        next_run_date__isnull=False,
        issue__deleted_at__isnull=True,
        issue__archived_at__isnull=True,
        project__archived_at__isnull=True,
    ).values_list("id", flat=True)
    for recurrence_id in due:
        try:
            with transaction.atomic():
                recurrence = (
                    IssueRecurrence.objects.select_for_update(skip_locked=True)
                    .select_related("issue", "project")
                    .filter(pk=recurrence_id)
                    .first()
                )
                today = recurrence and project_today(recurrence)
                if not recurrence or not recurrence.next_run_date or recurrence.next_run_date > today:
                    continue
                author_id = recurrence.issue.created_by_id or recurrence.created_by_id
                copy = copy_issue(recurrence.issue, recurrence.next_run_date, author_id)
                recurrence.occurrences += 1
                recurrence.last_run_at = timezone.now()
                # after downtime, create one copy and skip the missed runs instead of flooding the project
                schedule_next(recurrence, after=max(recurrence.next_run_date, today))
                recurrence.save(update_fields=["occurrences", "last_run_at", "next_run_date", "updated_at"])
            if not author_id:
                continue
            issue_activity.delay(
                type="issue.activity.created",
                requested_data=json.dumps({"name": copy.name}),
                actor_id=str(author_id),
                issue_id=str(copy.id),
                project_id=str(copy.project_id),
                current_instance=None,
                epoch=int(timezone.now().timestamp()),
            )
        except Exception as e:
            log_exception(e)
