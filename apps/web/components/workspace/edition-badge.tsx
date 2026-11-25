/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import packageJson from "package.json";

/** Sidebar footer: the running version instead of the "Community" upgrade button. */
export const WorkspaceEditionBadge = observer(function WorkspaceEditionBadge() {
  return (
    <span className="px-2 text-caption-md-regular whitespace-nowrap text-tertiary select-text">
      v{packageJson.version}
    </span>
  );
});
