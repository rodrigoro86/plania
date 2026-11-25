/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { Input } from "@makeplane/propel/components/input";
import { Select, SelectContent, SelectItem, SelectList, SelectTrigger } from "@makeplane/propel/components/select";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
import { renderFormattedDate } from "@plane/utils";
// services
import type { TIssueRecurrence, TIssueRecurrenceInterval } from "@/services/issue/recurrence.service";
import { IssueRecurrenceService } from "@/services/issue/recurrence.service";

const recurrenceService = new IssueRecurrenceService();

const NONE = "none";
const INTERVALS: TIssueRecurrenceInterval[] = ["daily", "weekly", "monthly", "yearly"];

const pad = (n: number) => String(n).padStart(2, "0");

/** Local YYYY-MM-DD for `today + one interval`, the default first copy date. */
export const defaultStartDate = (interval: TIssueRecurrenceInterval, from: Date = new Date()) => {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  if (interval === "daily") d.setDate(d.getDate() + 1);
  if (interval === "weekly") d.setDate(d.getDate() + 7);
  if (interval === "monthly") d.setMonth(d.getMonth() + 1);
  if (interval === "yearly") d.setFullYear(d.getFullYear() + 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  disabled: boolean;
};

export const IssueRecurrenceSection = observer(function IssueRecurrenceSection(props: Props) {
  const { workspaceSlug, projectId, issueId, disabled } = props;
  const { t } = useTranslation();
  // states
  const [recurrence, setRecurrence] = useState<TIssueRecurrence | null>(null);
  const [intervalType, setIntervalType] = useState<string>(NONE);
  const [intervalCount, setIntervalCount] = useState("1");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fillForm = (value: TIssueRecurrence | null) => {
    setRecurrence(value);
    setIntervalType(value?.interval_type ?? NONE);
    setIntervalCount(String(value?.interval_count ?? 1));
    setStartDate(value?.start_date ?? "");
    setEndDate(value?.end_date ?? "");
  };

  useEffect(() => {
    let cancelled = false;
    recurrenceService
      .retrieve(workspaceSlug, projectId, issueId)
      .then((value) => !cancelled && fillForm(value))
      .catch(() => !cancelled && fillForm(null));
    return () => {
      cancelled = true;
    };
  }, [workspaceSlug, projectId, issueId]);

  const options = [NONE, ...INTERVALS].map((value) => ({ value, label: t(`recurrence.${value}`) }));
  const isRepeating = intervalType !== NONE;

  const handleIntervalChange = (value: string | null) => {
    const next = value ?? NONE;
    setIntervalType(next);
    if (next !== NONE && !startDate) setStartDate(defaultStartDate(next as TIssueRecurrenceInterval));
  };

  const handleSave = async () => {
    setIsSubmitting(true);
    try {
      if (!isRepeating) {
        if (recurrence) await recurrenceService.remove(workspaceSlug, projectId, issueId);
        fillForm(null);
      } else {
        const saved = await recurrenceService.save(workspaceSlug, projectId, issueId, {
          interval_type: intervalType as TIssueRecurrenceInterval,
          interval_count: Math.max(1, parseInt(intervalCount, 10) || 1),
          start_date: startDate,
          end_date: endDate || null,
          is_active: true,
        });
        fillForm(saved);
      }
      setToast({ type: "success", title: t("recurrence.saved") });
    } catch {
      setToast({ type: "error", title: t("recurrence.error") });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <Select<string> items={options} value={intervalType} onValueChange={handleIntervalChange} disabled={disabled}>
        <SelectTrigger size="md" variant="ghost" placeholder={t("recurrence.repeat")} />
        <SelectContent side="bottom" align="start">
          <SelectList>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value} size="md" label={option.label} />
            ))}
          </SelectList>
        </SelectContent>
      </Select>

      {isRepeating && (
        <>
          <label className="flex items-center gap-2 text-caption-md-regular text-secondary">
            <span className="shrink-0">{t("recurrence.every")}</span>
            <Input
              size="md"
              id="recurrence-count"
              type="number"
              min={1}
              max={365}
              value={intervalCount}
              disabled={disabled}
              onChange={(e) => setIntervalCount(e.target.value)}
              aria-label={t("recurrence.every")}
            />
          </label>
          <label className="flex flex-col gap-1 text-caption-md-regular text-secondary">
            {t("recurrence.start")}
            <Input
              size="md"
              id="recurrence-start"
              type="date"
              value={startDate}
              disabled={disabled}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-caption-md-regular text-secondary">
            {t("recurrence.end")}
            <Input
              size="md"
              id="recurrence-end"
              type="date"
              value={endDate}
              min={startDate || undefined}
              disabled={disabled}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </label>
          <span className="text-caption-md-regular text-placeholder">{t("recurrence.hint")}</span>
        </>
      )}

      {!disabled && (isRepeating || recurrence) && (
        <Button
          variant="secondary"
          size="md"
          stretch="auto"
          loading={isSubmitting}
          disabled={isRepeating && !startDate}
          onClick={() => void handleSave()}
          label={isRepeating ? t("recurrence.save") : t("recurrence.remove")}
        />
      )}

      {recurrence && (
        <span className="text-caption-md-regular text-tertiary">
          {recurrence.next_run_date
            ? t("recurrence.next_run", { date: renderFormattedDate(recurrence.next_run_date) })
            : t("recurrence.ended")}
          {recurrence.occurrences > 0 && ` · ${t("recurrence.created_count", { count: recurrence.occurrences })}`}
        </span>
      )}
    </div>
  );
});
