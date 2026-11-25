/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { useTheme } from "next-themes";
// oxlint-disable-next-line import/no-unassigned-import -- Excalidraw ships its styles as a side-effect stylesheet
import "@excalidraw/excalidraw/index.css";
// plane imports
import { Input } from "@makeplane/propel/components/input";
import { useTranslation } from "@plane/i18n";
// components
import { LogoSpinner } from "@/components/common/logo-spinner";
import { PageHead } from "@/components/core/page-title";
// services
import type { TDrawingScene, TPageDrawing } from "@/services/page/page-drawing.service";
import { PageDrawingService } from "@/services/page/page-drawing.service";

// fonts are served by Plane itself (public/excalidraw/fonts, copied from the package without the 13 MB CJK
// Xiaolai set) so text is measured with the right font and the editor works offline
declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string | string[];
  }
}
if (typeof window !== "undefined") window.EXCALIDRAW_ASSET_PATH = "/excalidraw/";

// Excalidraw is large: load it only when a drawing is opened
const Excalidraw = lazy(() => import("@excalidraw/excalidraw").then((module) => ({ default: module.Excalidraw })));

const drawingService = new PageDrawingService();
const SAVE_DELAY_MS = 1000;

type TSaveStatus = "idle" | "saving" | "saved" | "error" | "too_large";

/** What Plane keeps from an Excalidraw change: live elements, the canvas colour and grid, embedded files. */
export const toScene = (
  elements: readonly { isDeleted?: boolean }[],
  appState: { viewBackgroundColor?: string; gridModeEnabled?: boolean },
  files: Record<string, unknown>
): TDrawingScene => ({
  elements: elements.filter((element) => !element.isDeleted),
  appState: { viewBackgroundColor: appState.viewBackgroundColor, gridModeEnabled: appState.gridModeEnabled },
  files,
});

function ProjectDrawingPage() {
  const { workspaceSlug, projectId, drawingId } = useParams();
  const slug = workspaceSlug?.toString() ?? "";
  const project = projectId?.toString() ?? "";
  const drawingKey = drawingId?.toString() ?? "";
  const { t, currentLocale } = useTranslation();
  const { resolvedTheme } = useTheme();
  // states
  const [drawing, setDrawing] = useState<TPageDrawing | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [status, setStatus] = useState<TSaveStatus>("idle");
  // refs
  const lastSaved = useRef<string>("");
  const pending = useRef<TDrawingScene | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!slug || !project || !drawingKey) return;
    let cancelled = false;
    const load = async () => {
      try {
        const value = await drawingService.retrieve(slug, project, drawingKey);
        if (cancelled) return;
        lastSaved.current = JSON.stringify(value.scene ?? {});
        setDrawing(value);
      } catch {
        if (!cancelled) setNotFound(true);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [slug, project, drawingKey]);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const scene = pending.current;
    pending.current = null;
    if (!scene) return;
    const serialized = JSON.stringify(scene);
    if (serialized === lastSaved.current) return;
    setStatus("saving");
    try {
      await drawingService.update(slug, project, drawingKey, { scene });
      lastSaved.current = serialized;
      setStatus("saved");
    } catch (error) {
      const code = (error as { response?: { status?: number } } | undefined)?.response?.status;
      setStatus(code === 413 || code === 400 ? "too_large" : "error");
    }
  }, [slug, project, drawingKey]);

  // save what is pending when leaving the drawing
  useEffect(
    () => () => {
      void flush();
    },
    [flush]
  );

  const handleChange = (
    elements: readonly { isDeleted?: boolean }[],
    appState: { viewBackgroundColor?: string; gridModeEnabled?: boolean },
    files: Record<string, unknown>
  ) => {
    const scene = toScene(elements, appState, files);
    if (JSON.stringify(scene) === lastSaved.current) return;
    pending.current = scene;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  const handleRename = async (name: string) => {
    const trimmed = name.trim();
    if (!drawing || !trimmed || trimmed === drawing.name) return;
    try {
      const updated = await drawingService.update(slug, project, drawingKey, { name: trimmed });
      setDrawing((prev) => (prev ? { ...prev, name: updated.name } : prev));
    } catch {
      setStatus("error");
    }
  };

  if (notFound)
    return (
      <div className="grid h-full w-full place-items-center text-body-sm-regular text-secondary">
        {t("wiki_folders.not_found")}
      </div>
    );
  if (!drawing)
    return (
      <div className="grid h-full w-full place-items-center">
        <LogoSpinner />
      </div>
    );

  const statusLabel = {
    idle: "",
    saving: t("wiki_folders.saving"),
    saved: t("wiki_folders.saved"),
    error: t("wiki_folders.save_error"),
    too_large: t("wiki_folders.too_large"),
  }[status];

  return (
    <div className="flex h-full w-full flex-col">
      <PageHead title={drawing.name} />
      <div className="flex items-center gap-3 border-b border-subtle px-4 py-2">
        <div className="w-80 max-w-[60%]">
          <Input
            size="md"
            id="drawing-name"
            type="text"
            defaultValue={drawing.name}
            aria-label={t("wiki_folders.drawing_name")}
            onBlur={(e) => void handleRename(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
        </div>
        <span
          className={`text-caption-md-regular ${status === "error" || status === "too_large" ? "text-danger-primary" : "text-tertiary"}`}
          role="status"
        >
          {statusLabel}
        </span>
      </div>
      <div className="relative min-h-0 flex-1">
        <Suspense
          fallback={
            <div className="grid h-full w-full place-items-center">
              <LogoSpinner />
            </div>
          }
        >
          <Excalidraw
            initialData={{
              elements: (drawing.scene?.elements ?? []) as never,
              appState: (drawing.scene?.appState ?? {}) as never,
              files: (drawing.scene?.files ?? {}) as never,
            }}
            theme={resolvedTheme === "dark" ? "dark" : "light"}
            langCode={currentLocale === "pt-BR" ? "pt-BR" : "en"}
            onChange={(elements, appState, files) =>
              handleChange(elements, appState, files as unknown as Record<string, unknown>)
            }
          />
        </Suspense>
      </div>
    </div>
  );
}

export default observer(ProjectDrawingPage);
