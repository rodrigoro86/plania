/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, observable } from "mobx";

/** Lets the pages header "Add > Folder" ask the wiki folder tree to open its new-folder input. */
export const wikiFolderUi = observable({ newFolderRequests: 0 });

export const requestNewWikiFolder = action(() => {
  wikiFolderUi.newFolderRequests += 1;
});
