/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";

export type TIssueRecurrenceInterval = "daily" | "weekly" | "monthly" | "yearly";

/** Repeats a work item: a copy is created on each `next_run_date`. */
export type TIssueRecurrence = {
  id: string;
  interval_type: TIssueRecurrenceInterval;
  interval_count: number;
  start_date: string;
  end_date: string | null;
  is_active: boolean;
  next_run_date: string | null;
  occurrences: number;
};

export type TIssueRecurrenceForm = Pick<
  TIssueRecurrence,
  "interval_type" | "interval_count" | "start_date" | "end_date" | "is_active"
>;

export class IssueRecurrenceService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  private url(workspaceSlug: string, projectId: string, issueId: string) {
    return `/api/workspaces/${workspaceSlug}/projects/${projectId}/issues/${issueId}/recurrence/`;
  }

  /** null when the work item does not repeat (204). */
  async retrieve(workspaceSlug: string, projectId: string, issueId: string): Promise<TIssueRecurrence | null> {
    const response = await this.get(this.url(workspaceSlug, projectId, issueId));
    return response?.status === 204 ? null : (response?.data ?? null);
  }

  async save(
    workspaceSlug: string,
    projectId: string,
    issueId: string,
    data: TIssueRecurrenceForm
  ): Promise<TIssueRecurrence> {
    const response = await this.put(this.url(workspaceSlug, projectId, issueId), data);
    return response?.data;
  }

  async remove(workspaceSlug: string, projectId: string, issueId: string): Promise<void> {
    await this.delete(this.url(workspaceSlug, projectId, issueId));
  }
}
