/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";

/** Excalidraw scene as stored by Plane: elements, a slice of app state, and embedded files. */
export type TDrawingScene = {
  elements?: unknown[];
  appState?: Record<string, unknown>;
  files?: Record<string, unknown>;
};

export type TPageDrawing = {
  id: string;
  name: string;
  folder: string | null;
  updated_at: string;
  scene?: TDrawingScene;
};

export class PageDrawingService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  private url(workspaceSlug: string, projectId: string) {
    return `/api/workspaces/${workspaceSlug}/projects/${projectId}/page-drawings/`;
  }

  async list(workspaceSlug: string, projectId: string): Promise<TPageDrawing[]> {
    const response = await this.get(this.url(workspaceSlug, projectId));
    return response?.data ?? [];
  }

  async retrieve(workspaceSlug: string, projectId: string, drawingId: string): Promise<TPageDrawing> {
    const response = await this.get(`${this.url(workspaceSlug, projectId)}${drawingId}/`);
    return response?.data;
  }

  async create(workspaceSlug: string, projectId: string, data: { name: string; folder: string | null }) {
    const response = await this.post(this.url(workspaceSlug, projectId), data);
    return response?.data as TPageDrawing;
  }

  async update(
    workspaceSlug: string,
    projectId: string,
    drawingId: string,
    data: Partial<{ name: string; folder: string | null; scene: TDrawingScene }>
  ) {
    const response = await this.patch(`${this.url(workspaceSlug, projectId)}${drawingId}/`, data);
    return response?.data as TPageDrawing;
  }

  async remove(workspaceSlug: string, projectId: string, drawingId: string): Promise<void> {
    await this.delete(`${this.url(workspaceSlug, projectId)}${drawingId}/`);
  }
}
