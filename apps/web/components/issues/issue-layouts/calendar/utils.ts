/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TIssue } from "@plane/types";

export const handleDragDrop = async (
  issueId: string,
  sourceDate: string,
  destinationDate: string,
  workspaceSlug: string | undefined,
  projectId: string | undefined,
  updateIssue?: (projectId: string, issueId: string, data: Partial<TIssue>) => Promise<void>
) => {
  if (!workspaceSlug || !projectId || !updateIssue) return;

  if (sourceDate === destinationDate) return;

  const updatedIssue = {
    id: issueId,
    target_date: destinationDate,
  };

  return await updateIssue(projectId, updatedIssue.id, updatedIssue);
};

export type TCalendarSpan = { issueId: string; start: number; span: number; lane: number };

/**
 * Lays out work items lasting more than one day as bars over a row of days ("YYYY-MM-DD", in order):
 * `start` and `span` are column positions, `lane` the bar's row so bars never overlap.
 */
export const getCalendarSpans = (
  days: string[],
  issues: Pick<TIssue, "id" | "start_date" | "target_date">[]
): TCalendarSpan[] => {
  const spans = issues
    .filter((issue) => issue.start_date && issue.target_date && issue.start_date < issue.target_date)
    .map((issue) => {
      const start = days.findIndex((day) => day >= issue.start_date!);
      const end = days.reduce((last, day, index) => (day <= issue.target_date! ? index : last), -1);
      return { issueId: issue.id, start, span: end - start + 1 };
    })
    .filter((item) => item.start >= 0 && item.span > 0)
    .sort((a, b) => a.start - b.start || b.span - a.span);
  const laneEnds: number[] = [];
  return spans.map((item) => {
    let lane = laneEnds.findIndex((end) => end < item.start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = item.start + item.span - 1;
    return { ...item, lane };
  });
};
