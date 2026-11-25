/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
// plane imports
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Input } from "@makeplane/propel/components/input";
import { DeleteOutline } from "@makeplane/propel/icons";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
// components
import { NotAuthorizedView } from "@/components/auth-screens/not-authorized-view";
import { PageHead } from "@/components/core/page-title";
import { SettingsContentWrapper } from "@/components/settings/content-wrapper";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
// services
import type { TWorkItemTemplate } from "@/services/project/work-item-template.service";
import { WorkItemTemplateService } from "@/services/project/work-item-template.service";
// local imports
import { TemplatesProjectSettingsHeader } from "./header";

const templateService = new WorkItemTemplateService();

function TemplatesSettingsPage() {
  const { workspaceSlug, projectId } = useParams();
  const { t } = useTranslation();
  const { currentProjectDetails } = useProject();
  const { workspaceUserInfo, allowPermissions } = useUserPermissions();
  const [templates, setTemplates] = useState<TWorkItemTemplate[]>([]);

  const slug = workspaceSlug?.toString() ?? "";
  const project = projectId?.toString() ?? "";
  const canManage = allowPermissions([EUserPermissions.ADMIN, EUserPermissions.MEMBER], EUserPermissionsLevel.PROJECT);

  useEffect(() => {
    if (!slug || !project) return;
    templateService
      .list(slug, project)
      .then(setTemplates)
      .catch(() => setTemplates([]));
  }, [slug, project]);

  const handleRename = async (template: TWorkItemTemplate, name: string) => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === template.name) return;
    try {
      const updated = await templateService.update(slug, project, template.id, { name: trimmed });
      setTemplates((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    } catch {
      setToast({ type: "error", title: t("work_item_template.error") });
    }
  };

  const handleDelete = async (template: TWorkItemTemplate) => {
    try {
      await templateService.remove(slug, project, template.id);
      setTemplates((prev) => prev.filter((item) => item.id !== template.id));
      setToast({ type: "success", title: t("work_item_template.deleted") });
    } catch {
      setToast({ type: "error", title: t("work_item_template.error") });
    }
  };

  if (workspaceUserInfo && !canManage) {
    return <NotAuthorizedView section="settings" isProjectView className="h-auto" />;
  }

  const pageTitle = currentProjectDetails?.name ? `${currentProjectDetails.name} - Templates` : undefined;

  return (
    <SettingsContentWrapper header={<TemplatesProjectSettingsHeader />}>
      <PageHead title={pageTitle} />
      <div className="flex w-full flex-col gap-4">
        <p className="text-body-sm-regular text-secondary">{t("work_item_template.settings_description")}</p>
        {templates.length === 0 ? (
          <p className="text-body-sm-regular text-placeholder">{t("work_item_template.empty")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-subtle rounded-md border border-subtle">
            {templates.map((template) => (
              <li key={template.id} className="flex items-center gap-3 px-4 py-3">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <Input
                    size="md"
                    id={`template-${template.id}`}
                    type="text"
                    defaultValue={template.name}
                    aria-label={t("work_item_template.name")}
                    onBlur={(e) => void handleRename(template, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                  />
                  {template.template_data.name && (
                    <span className="truncate text-caption-md-regular text-tertiary">
                      {template.template_data.name}
                    </span>
                  )}
                </div>
                <IconButton
                  variant="ghost"
                  size="sm"
                  aria-label={t("work_item_template.delete")}
                  icon={<Icon icon={DeleteOutline} />}
                  onClick={() => void handleDelete(template)}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </SettingsContentWrapper>
  );
}

export default observer(TemplatesSettingsPage);
