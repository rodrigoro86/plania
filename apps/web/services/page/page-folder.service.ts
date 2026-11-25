/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";

/** A wiki folder; `page_ids` are the pages directly inside it. */
export type TPageFolder = {
  id: string;
  name: string;
  parent: string | null;
  page_ids: string[];
};

export class PageFolderService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  private url(workspaceSlug: string, projectId: string) {
    return `/api/workspaces/${workspaceSlug}/projects/${projectId}/page-folders/`;
  }

  async list(workspaceSlug: string, projectId: string): Promise<TPageFolder[]> {
    const response = await this.get(this.url(workspaceSlug, projectId));
    return response?.data ?? [];
  }

  async create(workspaceSlug: string, projectId: string, data: { name: string; parent: string | null }) {
    const response = await this.post(this.url(workspaceSlug, projectId), data);
    return response?.data as TPageFolder;
  }

  async update(
    workspaceSlug: string,
    projectId: string,
    folderId: string,
    data: Partial<{ name: string; parent: string | null }>
  ) {
    const response = await this.patch(`${this.url(workspaceSlug, projectId)}${folderId}/`, data);
    return response?.data as TPageFolder;
  }

  async remove(workspaceSlug: string, projectId: string, folderId: string): Promise<void> {
    await this.delete(`${this.url(workspaceSlug, projectId)}${folderId}/`);
  }

  async movePage(workspaceSlug: string, projectId: string, pageId: string, folderId: string | null): Promise<void> {
    await this.patch(`/api/workspaces/${workspaceSlug}/projects/${projectId}/pages/${pageId}/folder/`, {
      folder: folderId,
    });
  }
}
