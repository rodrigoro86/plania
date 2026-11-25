/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";

/** Time logged against a work item; `duration` is in minutes. */
export type TIssueWorkLog = {
  id: string;
  issue: string;
  project: string;
  duration: number;
  description: string;
  logged_by: string;
  created_at: string;
};

export class IssueWorkLogService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  private url(workspaceSlug: string, projectId: string, issueId: string) {
    return `/api/workspaces/${workspaceSlug}/projects/${projectId}/issues/${issueId}/worklogs/`;
  }

  async list(workspaceSlug: string, projectId: string, issueId: string): Promise<TIssueWorkLog[]> {
    const response = await this.get(this.url(workspaceSlug, projectId, issueId));
    return response?.data;
  }

  async create(
    workspaceSlug: string,
    projectId: string,
    issueId: string,
    data: Pick<TIssueWorkLog, "duration" | "description">
  ): Promise<TIssueWorkLog> {
    const response = await this.post(this.url(workspaceSlug, projectId, issueId), data);
    return response?.data;
  }

  async remove(workspaceSlug: string, projectId: string, issueId: string, workLogId: string): Promise<void> {
    await this.delete(`${this.url(workspaceSlug, projectId, issueId)}${workLogId}/`);
  }
}
