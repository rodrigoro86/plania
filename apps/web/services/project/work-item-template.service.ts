/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import type { TIssue } from "@plane/types";
import { APIService } from "@/services/api.service";

export type TWorkItemTemplateData = Partial<
  Pick<TIssue, "name" | "description_html" | "priority" | "label_ids" | "assignee_ids" | "estimate_point">
>;

export type TWorkItemTemplate = {
  id: string;
  project: string;
  name: string;
  description: string;
  template_data: TWorkItemTemplateData;
};

/** Templates seen by the last list call, so the create modal can apply one by id. */
export const workItemTemplateCache = new Map<string, TWorkItemTemplate>();

export class WorkItemTemplateService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  private url(workspaceSlug: string, projectId: string) {
    return `/api/workspaces/${workspaceSlug}/projects/${projectId}/work-item-templates/`;
  }

  async list(workspaceSlug: string, projectId: string): Promise<TWorkItemTemplate[]> {
    const response = await this.get(this.url(workspaceSlug, projectId));
    const templates: TWorkItemTemplate[] = response?.data ?? [];
    templates.forEach((template) => workItemTemplateCache.set(template.id, template));
    return templates;
  }

  async create(
    workspaceSlug: string,
    projectId: string,
    data: Pick<TWorkItemTemplate, "name" | "template_data">
  ): Promise<TWorkItemTemplate> {
    const response = await this.post(this.url(workspaceSlug, projectId), data);
    return response?.data;
  }

  async update(
    workspaceSlug: string,
    projectId: string,
    templateId: string,
    data: Partial<Pick<TWorkItemTemplate, "name" | "description">>
  ): Promise<TWorkItemTemplate> {
    const response = await this.patch(`${this.url(workspaceSlug, projectId)}${templateId}/`, data);
    return response?.data;
  }

  async remove(workspaceSlug: string, projectId: string, templateId: string): Promise<void> {
    await this.delete(`${this.url(workspaceSlug, projectId)}${templateId}/`);
    workItemTemplateCache.delete(templateId);
  }
}
