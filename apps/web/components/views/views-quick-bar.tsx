/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import Link from "next/link";
import { Logo } from "@plane/blocks/emoji-icon-picker";
import { useTranslation } from "@plane/i18n";
import { cn } from "@plane/utils";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useProjectView } from "@/hooks/store/use-project-view";

type Props = {
  workspaceSlug: string;
  projectId: string;
  activeViewId?: string;
};

// One-click buttons for the project's saved views, shown above the work item filters.
export const ProjectViewsQuickBar = observer(function ProjectViewsQuickBar(props: Props) {
  const { workspaceSlug, projectId, activeViewId } = props;
  const { t } = useTranslation();
  const { getProjectById } = useProject();
  const { getProjectViews } = useProjectView();

  const views = getProjectViews(projectId);
  if (!getProjectById(projectId)?.issue_views_view || !views?.length) return null;

  const chip = (href: string, active: boolean, label: React.ReactNode, key: string) => (
    <Link
      key={key}
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-body-xs-medium whitespace-nowrap transition-colors",
        active
          ? "border-accent-strong bg-accent-subtle text-accent-primary"
          : "border-subtle text-secondary hover:bg-layer-1-hover hover:text-primary"
      )}
    >
      {label}
    </Link>
  );

  return (
    <div className="flex items-center gap-2 overflow-x-auto border-b border-subtle px-page-x py-2">
      {chip(`/${workspaceSlug}/projects/${projectId}/issues`, !activeViewId, t("work_items"), "all")}
      {views.map((view) =>
        chip(
          `/${workspaceSlug}/projects/${projectId}/views/${view.id}`,
          view.id === activeViewId,
          <>
            {view.logo_props?.in_use && <Logo logo={view.logo_props} size={14} type="lucide" />}
            <span className="max-w-48 truncate">{view.name}</span>
          </>,
          view.id
        )
      )}
    </div>
  );
});
