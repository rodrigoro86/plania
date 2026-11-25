/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect, useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Input } from "@makeplane/propel/components/input";
import { DeleteOutline } from "@makeplane/propel/icons";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
import { calculateTimeAgo } from "@plane/utils";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useUser } from "@/hooks/store/user";
// services
import type { TIssueWorkLog } from "@/services/issue/worklog.service";
import { IssueWorkLogService } from "@/services/issue/worklog.service";

const workLogService = new IssueWorkLogService();

/** 95 -> "1h 35m", 30 -> "30m", 120 -> "2h". */
export const formatDuration = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
};

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  disabled: boolean;
};

export const IssueWorkLogSection = observer(function IssueWorkLogSection(props: Props) {
  const { workspaceSlug, projectId, issueId, disabled } = props;
  const { t } = useTranslation();
  const { data: currentUser } = useUser();
  const { getUserDetails } = useMember();
  // states
  const [workLogs, setWorkLogs] = useState<TIssueWorkLog[]>([]);
  const [hours, setHours] = useState("");
  const [minutes, setMinutes] = useState("");
  const [description, setDescription] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const showError = useCallback((title: string) => setToast({ type: "error", title }), []);

  useEffect(() => {
    let cancelled = false;
    workLogService
      .list(workspaceSlug, projectId, issueId)
      .then((logs) => !cancelled && setWorkLogs(logs ?? []))
      .catch(() => !cancelled && setWorkLogs([]));
    return () => {
      cancelled = true;
    };
  }, [workspaceSlug, projectId, issueId]);

  const total = workLogs.reduce((sum, log) => sum + log.duration, 0);

  const handleAdd = async () => {
    const duration = (parseInt(hours, 10) || 0) * 60 + (parseInt(minutes, 10) || 0);
    if (duration <= 0) return showError(t("worklog.invalid"));
    setIsSubmitting(true);
    try {
      const created = await workLogService.create(workspaceSlug, projectId, issueId, {
        duration,
        description: description.trim(),
      });
      setWorkLogs((prev) => [created, ...prev]);
      setHours("");
      setMinutes("");
      setDescription("");
    } catch {
      showError(t("worklog.error"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (workLogId: string) => {
    try {
      await workLogService.remove(workspaceSlug, projectId, issueId, workLogId);
      setWorkLogs((prev) => prev.filter((log) => log.id !== workLogId));
    } catch {
      showError(t("worklog.error"));
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between text-body-sm-regular">
        <span className="text-secondary">{t("worklog.total")}</span>
        <span className="text-body-sm-semibold text-primary">{formatDuration(total)}</span>
      </div>

      {!disabled && (
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <Input
              size="md"
              id="worklog-hours"
              type="number"
              min={0}
              value={hours}
              onChange={(e) => setHours(e.target.value)}
              placeholder={t("worklog.hours")}
              aria-label={t("worklog.hours")}
            />
            <Input
              size="md"
              id="worklog-minutes"
              type="number"
              min={0}
              max={59}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              placeholder={t("worklog.minutes")}
              aria-label={t("worklog.minutes")}
            />
          </div>
          <Input
            size="md"
            id="worklog-description"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleAdd();
              }
            }}
            placeholder={t("worklog.description")}
            aria-label={t("worklog.description")}
          />
          <Button
            variant="secondary"
            size="md"
            stretch="auto"
            loading={isSubmitting}
            onClick={() => void handleAdd()}
            label={t("worklog.add")}
          />
        </div>
      )}

      {workLogs.length === 0 ? (
        <span className="text-caption-md-regular text-placeholder">{t("worklog.empty")}</span>
      ) : (
        <ul className="flex flex-col gap-2">
          {workLogs.map((log) => (
            <li key={log.id} className="flex items-start justify-between gap-2 rounded-sm py-1">
              <div className="flex min-w-0 flex-col">
                <span className="text-body-sm-semibold text-primary">
                  {formatDuration(log.duration)}
                  <span className="ml-2 text-caption-md-regular text-tertiary">
                    {getUserDetails(log.logged_by)?.display_name} · {calculateTimeAgo(log.created_at)}
                  </span>
                </span>
                {log.description && (
                  <span className="truncate text-caption-md-regular text-secondary">{log.description}</span>
                )}
              </div>
              {!disabled && log.logged_by === currentUser?.id && (
                <IconButton
                  variant="ghost"
                  size="sm"
                  aria-label={t("worklog.delete")}
                  icon={<Icon icon={DeleteOutline} />}
                  onClick={() => void handleDelete(log.id)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
