/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { Select, SelectContent, SelectItem, SelectList, SelectTrigger } from "@makeplane/propel/components/select";
import { useTranslation } from "@plane/i18n";
// hooks
import { useIssueModal } from "@/hooks/context/use-issue-modal";
// services
import type { TWorkItemTemplate } from "@/services/project/work-item-template.service";
import { WorkItemTemplateService } from "@/services/project/work-item-template.service";

const templateService = new WorkItemTemplateService();
const NONE = "none";

type Props = {
  workspaceSlug: string;
  projectId: string | null | undefined;
  disabled?: boolean;
};

/** Picks a project work item template; the form applies it through the issue modal context. */
export const IssueTemplateSelect = observer(function IssueTemplateSelect(props: Props) {
  const { workspaceSlug, projectId, disabled = false } = props;
  const { t } = useTranslation();
  const { workItemTemplateId, setWorkItemTemplateId } = useIssueModal();
  const [templates, setTemplates] = useState<TWorkItemTemplate[]>([]);

  useEffect(() => {
    if (!workspaceSlug || !projectId) return setTemplates([]);
    let cancelled = false;
    templateService
      .list(workspaceSlug, projectId)
      .then((list) => !cancelled && setTemplates(list))
      .catch(() => !cancelled && setTemplates([]));
    return () => {
      cancelled = true;
    };
  }, [workspaceSlug, projectId]);

  if (templates.length === 0) return null;

  const options = [
    { value: NONE, label: t("work_item_template.none") },
    ...templates.map((template) => ({ value: template.id, label: template.name })),
  ];

  return (
    <Select<string>
      items={options}
      value={workItemTemplateId ?? NONE}
      onValueChange={(value) => setWorkItemTemplateId(!value || value === NONE ? null : value)}
      disabled={disabled}
    >
      <SelectTrigger size="md" variant="ghost" placeholder={t("work_item_template.label")} />
      <SelectContent side="bottom" align="start">
        <SelectList>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value} size="md" label={option.label} />
          ))}
        </SelectList>
      </SelectContent>
    </Select>
  );
});
