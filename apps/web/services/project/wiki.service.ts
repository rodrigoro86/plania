/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";

export class WorkspaceWikiService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  /** Creates the workspace wiki on first use and adds the caller to it. */
  async open(workspaceSlug: string): Promise<{ project_id: string; identifier: string }> {
    const response = await this.post(`/api/workspaces/${workspaceSlug}/wiki/`);
    return response?.data;
  }
}
