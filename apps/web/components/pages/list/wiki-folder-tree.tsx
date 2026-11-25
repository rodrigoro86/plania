/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sortBy } from "lodash-es";
import { observer } from "mobx-react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Input } from "@makeplane/propel/components/input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import {
  ChevronDownOutline,
  ChevronRightOutline,
  CreateFolderOutline,
  DeleteOutline,
  EditOutline,
  ExportOutline,
  PenToolOutline,
  FolderFilled,
  FolderOpenFilled,
  MoreHorizontalOutline,
} from "@makeplane/propel/icons";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
import { cn } from "@plane/utils";
// components
import { ListLayout } from "@/components/core/list";
// hooks
import type { EPageStoreType } from "@/hooks/store";
import { usePage } from "@/hooks/store";
// services
import type { TPageFolder } from "@/services/page/page-folder.service";
import { PageFolderService } from "@/services/page/page-folder.service";
import type { TPageDrawing } from "@/services/page/page-drawing.service";
import { PageDrawingService } from "@/services/page/page-drawing.service";
import { useAppRouter } from "@/hooks/use-app-router";
// local imports
import { PageListBlock } from "./block";
import { wikiFolderUi } from "./wiki-folder-ui";

const folderService = new PageFolderService();
const drawingService = new PageDrawingService();
const ROOT = "root";

const indent = (depth: number) => ({ paddingLeft: `${depth * 20}px` });

/** "Processos / Atendimento" for every folder, used by the move dialog. */
export const buildFolderPaths = (folders: TPageFolder[]) => {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const paths = new Map<string, string>();
  for (const folder of folders) {
    const names: string[] = [];
    const seen = new Set<string>();
    let current: TPageFolder | undefined = folder;
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      names.unshift(current.name);
      current = current.parent ? byId.get(current.parent) : undefined;
    }
    paths.set(folder.id, names.join(" / "));
  }
  return paths;
};

type TFolderNameInputProps = {
  initialValue?: string;
  onSubmit: (name: string) => void;
  onCancel: () => void;
};

function FolderNameInput(props: TFolderNameInputProps) {
  const { initialValue = "", onSubmit, onCancel } = props;
  const { t } = useTranslation();
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  // the input only appears after the user picks "folder" / "rename", so take focus then
  useEffect(() => inputRef.current?.focus(), []);
  const submit = () => (value.trim() ? onSubmit(value.trim()) : onCancel());
  return (
    <Input
      size="md"
      id="wiki-folder-name"
      type="text"
      ref={inputRef}
      value={value}
      placeholder={t("wiki_folders.name_placeholder")}
      aria-label={t("wiki_folders.name_placeholder")}
      onChange={(e) => setValue(e.target.value)}
      onBlur={submit}
      onKeyDown={(e) => {
        if (e.key === "Enter") submit();
        if (e.key === "Escape") onCancel();
      }}
    />
  );
}

type TMoveTarget = { kind: "page" | "folder" | "drawing"; id: string; name: string; current: string | null };

type TMoveDialogProps = {
  target: TMoveTarget | null;
  options: { id: string | null; label: string }[];
  onMove: (destination: string | null) => void;
  onClose: () => void;
};

/** Destination picker for "Move" on a page or a folder. */
function MoveDialog(props: TMoveDialogProps) {
  const { target, options, onMove, onClose } = props;
  const { t } = useTranslation();
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => setSelected(target?.current ?? null), [target]);

  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="sm">
        <DialogMain>
          <DialogHeader>
            <DialogTitle>{t("wiki_folders.move_title", { name: target?.name ?? "" })}</DialogTitle>
          </DialogHeader>
          <div className="flex max-h-80 flex-col gap-px overflow-y-auto" role="listbox">
            {options.map((option) => (
              <button
                key={option.id ?? ROOT}
                type="button"
                role="option"
                aria-selected={selected === option.id}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-body-sm-regular text-primary hover:bg-layer-transparent-hover",
                  { "bg-layer-transparent-active text-body-sm-semibold": selected === option.id }
                )}
                onClick={() => setSelected(option.id)}
              >
                <Icon icon={option.id ? FolderFilled : FolderOpenFilled} />
                <span className="truncate">{option.label}</span>
              </button>
            ))}
          </div>
        </DialogMain>
        <DialogActions>
          <Button variant="secondary" size="md" stretch="auto" label={t("cancel")} onClick={onClose} />
          <Button
            variant="primary"
            size="md"
            stretch="auto"
            label={t("wiki_folders.move")}
            disabled={selected === (target?.current ?? null)}
            onClick={() => onMove(selected)}
          />
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}

type TConfirmDeleteProps = {
  drawing: TPageDrawing | null;
  onConfirm: () => void;
  onClose: () => void;
};

/** Deleting a drawing cannot be undone, so it asks first. */
function ConfirmDeleteDrawing(props: TConfirmDeleteProps) {
  const { drawing, onConfirm, onClose } = props;
  const { t } = useTranslation();
  return (
    <Dialog open={!!drawing} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="sm">
        <DialogMain>
          <DialogHeader>
            <DialogTitle>{`${t("wiki_folders.delete_drawing")}: ${drawing?.name ?? ""}`}</DialogTitle>
          </DialogHeader>
        </DialogMain>
        <DialogActions>
          <Button variant="secondary" size="md" stretch="auto" label={t("cancel")} onClick={onClose} />
          <Button
            variant="danger"
            size="md"
            stretch="auto"
            label={t("wiki_folders.delete_drawing")}
            onClick={onConfirm}
          />
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}

type TWikiPageRowProps = {
  pageId: string;
  depth: number;
  storeType: EPageStoreType;
  onMove: (pageId: string, name: string) => void;
};

const WikiPageRow = observer(function WikiPageRow(props: TWikiPageRowProps) {
  const { pageId, depth, storeType, onMove } = props;
  const { t } = useTranslation();
  const page = usePage({ pageId, storeType });
  return (
    <div style={indent(depth)}>
      <PageListBlock
        pageId={pageId}
        storeType={storeType}
        extraMenuOptions={[
          {
            key: "move-to-folder",
            title: t("wiki_folders.move"),
            icon: ExportOutline,
            action: () => onMove(pageId, page?.name ?? ""),
            shouldRender: true,
          },
        ]}
      />
    </div>
  );
});

type Props = {
  workspaceSlug: string;
  projectId: string;
  pageIds: string[];
  storeType: EPageStoreType;
};

/** Wiki pages grouped in nestable folders; pages outside any folder stay at the root. */
export const WikiFolderTree = observer(function WikiFolderTree(props: Props) {
  const { workspaceSlug, projectId, pageIds, storeType } = props;
  const { t } = useTranslation();
  // states
  const [folders, setFolders] = useState<TPageFolder[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [creatingIn, setCreatingIn] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState<TMoveTarget | null>(null);
  const [drawings, setDrawings] = useState<TPageDrawing[]>([]);
  const [deletingDrawing, setDeletingDrawing] = useState<TPageDrawing | null>(null);
  const router = useAppRouter();

  const reload = useCallback(async () => {
    try {
      setFolders(await folderService.list(workspaceSlug, projectId));
    } catch {
      setFolders([]);
    }
    try {
      setDrawings(await drawingService.list(workspaceSlug, projectId));
    } catch {
      setDrawings([]);
    }
  }, [workspaceSlug, projectId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // "Add > Folder" in the pages header
  const newFolderRequests = wikiFolderUi.newFolderRequests;
  const lastRequest = useRef(newFolderRequests);
  useEffect(() => {
    if (newFolderRequests !== lastRequest.current) setCreatingIn(ROOT);
    lastRequest.current = newFolderRequests;
  }, [newFolderRequests]);

  const paths = useMemo(() => buildFolderPaths(folders), [folders]);
  const folderOfPage = useMemo(() => {
    const map = new Map<string, string>();
    folders.forEach((folder) => folder.page_ids.forEach((pageId) => map.set(pageId, folder.id)));
    return map;
  }, [folders]);

  const fail = () => setToast({ type: "error", title: t("wiki_folders.error") });
  const toggle = (folderId: string, open?: boolean) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (open ?? !next.has(folderId)) next.add(folderId);
      else next.delete(folderId);
      return next;
    });

  const handleCreate = async (parent: string | null, name: string) => {
    setCreatingIn(null);
    try {
      const folder = await folderService.create(workspaceSlug, projectId, { name, parent });
      setFolders((prev) => [...prev, folder]);
      if (parent) toggle(parent, true);
    } catch {
      fail();
    }
  };

  const handleRename = async (folder: TPageFolder, name: string) => {
    setRenamingId(null);
    if (name === folder.name) return;
    try {
      await folderService.update(workspaceSlug, projectId, folder.id, { name });
      setFolders((prev) => prev.map((item) => (item.id === folder.id ? { ...item, name } : item)));
    } catch {
      fail();
    }
  };

  const handleDelete = async (folder: TPageFolder) => {
    try {
      await folderService.remove(workspaceSlug, projectId, folder.id);
      await reload();
    } catch {
      fail();
    }
  };

  const handleMove = async (target: TMoveTarget, destination: string | null) => {
    setMoveTarget(null);
    try {
      if (target.kind === "drawing") {
        await drawingService.update(workspaceSlug, projectId, target.id, { folder: destination });
        setDrawings((prev) => prev.map((item) => (item.id === target.id ? { ...item, folder: destination } : item)));
      } else if (target.kind === "folder") {
        await folderService.update(workspaceSlug, projectId, target.id, { parent: destination });
        setFolders((prev) => prev.map((item) => (item.id === target.id ? { ...item, parent: destination } : item)));
      } else {
        await folderService.movePage(workspaceSlug, projectId, target.id, destination);
        setFolders((prev) =>
          prev.map((folder) => {
            const without = folder.page_ids.filter((id) => id !== target.id);
            return { ...folder, page_ids: folder.id === destination ? [...without, target.id] : without };
          })
        );
      }
      if (destination) toggle(destination, true);
    } catch {
      fail();
    }
  };

  const descendantsOf = (folderId: string): Set<string> => {
    const result = new Set<string>([folderId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const folder of folders) {
        if (folder.parent && result.has(folder.parent) && !result.has(folder.id)) {
          result.add(folder.id);
          grew = true;
        }
      }
    }
    return result;
  };

  const moveOptions = (exclude: Set<string> = new Set()) => [
    { id: null, label: t("wiki_folders.root") },
    ...sortBy(
      folders
        .filter((folder) => !exclude.has(folder.id))
        .map((folder) => ({ id: folder.id, label: paths.get(folder.id) ?? folder.name })),
      (option) => option.label.toLowerCase()
    ),
  ];

  const openPageMove = (pageId: string, name: string) =>
    setMoveTarget({ kind: "page", id: pageId, name, current: folderOfPage.get(pageId) ?? null });

  const handleRenameDrawing = async (drawing: TPageDrawing, name: string) => {
    setRenamingId(null);
    if (name === drawing.name) return;
    try {
      await drawingService.update(workspaceSlug, projectId, drawing.id, { name });
      setDrawings((prev) => prev.map((item) => (item.id === drawing.id ? { ...item, name } : item)));
    } catch {
      fail();
    }
  };

  const handleDeleteDrawing = async () => {
    const drawing = deletingDrawing;
    setDeletingDrawing(null);
    if (!drawing) return;
    try {
      await drawingService.remove(workspaceSlug, projectId, drawing.id);
      setDrawings((prev) => prev.filter((item) => item.id !== drawing.id));
    } catch {
      fail();
    }
  };

  const renderDrawing = (drawing: TPageDrawing, depth: number) => (
    <div
      key={drawing.id}
      className="group flex min-h-11 items-center gap-2 border-b border-subtle px-5 py-2 hover:bg-layer-transparent-hover"
      style={{ paddingLeft: `${20 + depth * 20}px` }}
    >
      {renamingId === drawing.id ? (
        <div className="flex-1">
          <FolderNameInput
            initialValue={drawing.name}
            onSubmit={(name) => void handleRenameDrawing(drawing, name)}
            onCancel={() => setRenamingId(null)}
          />
        </div>
      ) : (
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          onClick={() => router.push(`/${workspaceSlug}/projects/${projectId}/drawings/${drawing.id}/`)}
        >
          <span className="grid size-6 shrink-0 place-items-center">
            <Icon icon={PenToolOutline} />
          </span>
          <span className="truncate text-body-sm-medium text-primary">{drawing.name}</span>
        </button>
      )}
      <Menu>
        <MenuTrigger
          render={
            <IconButton
              variant="ghost"
              size="sm"
              aria-label={t("wiki_folders.drawing_actions")}
              icon={<Icon icon={MoreHorizontalOutline} />}
            />
          }
        />
        <MenuContent side="bottom" align="end">
          <MenuItem
            icon={<Icon icon={EditOutline} />}
            label={t("wiki_folders.rename")}
            onClick={() => setRenamingId(drawing.id)}
          />
          <MenuItem
            icon={<Icon icon={ExportOutline} />}
            label={t("wiki_folders.move")}
            onClick={() =>
              setMoveTarget({ kind: "drawing", id: drawing.id, name: drawing.name, current: drawing.folder })
            }
          />
          <MenuItem
            icon={<Icon icon={DeleteOutline} />}
            label={t("wiki_folders.delete_drawing")}
            onClick={() => setDeletingDrawing(drawing)}
          />
        </MenuContent>
      </Menu>
    </div>
  );

  const renderPage = (pageId: string, depth: number) => (
    <WikiPageRow key={pageId} pageId={pageId} depth={depth} storeType={storeType} onMove={openPageMove} />
  );

  const renderFolder = (folder: TPageFolder, depth: number): React.ReactNode => {
    const isOpen = expanded.has(folder.id);
    const childFolders = sortBy(
      folders.filter((item) => item.parent === folder.id),
      (item) => item.name.toLowerCase()
    );
    const childPages = pageIds.filter((pageId) => folderOfPage.get(pageId) === folder.id);
    const childDrawings = sortBy(
      drawings.filter((drawing) => drawing.folder === folder.id),
      (drawing) => drawing.name.toLowerCase()
    );
    return (
      <div key={folder.id}>
        <div
          className="group flex min-h-11 items-center gap-2 border-b border-subtle px-5 py-2 hover:bg-layer-transparent-hover"
          style={{ paddingLeft: `${20 + depth * 20}px` }}
        >
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
            onClick={() => toggle(folder.id)}
            aria-expanded={isOpen}
          >
            <Icon icon={isOpen ? ChevronDownOutline : ChevronRightOutline} />
            <Icon icon={isOpen ? FolderOpenFilled : FolderFilled} />
            {renamingId === folder.id ? null : (
              <span className="truncate text-body-sm-semibold text-primary">{folder.name}</span>
            )}
          </button>
          {renamingId === folder.id && (
            <div className="flex-1">
              <FolderNameInput
                initialValue={folder.name}
                onSubmit={(name) => void handleRename(folder, name)}
                onCancel={() => setRenamingId(null)}
              />
            </div>
          )}
          <Menu>
            <MenuTrigger
              render={
                <IconButton
                  variant="ghost"
                  size="sm"
                  aria-label={t("wiki_folders.folder_actions")}
                  icon={<Icon icon={MoreHorizontalOutline} />}
                />
              }
            />
            <MenuContent side="bottom" align="end">
              <MenuItem
                icon={<Icon icon={CreateFolderOutline} />}
                label={t("wiki_folders.new_subfolder")}
                onClick={() => {
                  toggle(folder.id, true);
                  setCreatingIn(folder.id);
                }}
              />
              <MenuItem
                icon={<Icon icon={EditOutline} />}
                label={t("wiki_folders.rename")}
                onClick={() => setRenamingId(folder.id)}
              />
              <MenuItem
                icon={<Icon icon={ExportOutline} />}
                label={t("wiki_folders.move")}
                onClick={() =>
                  setMoveTarget({ kind: "folder", id: folder.id, name: folder.name, current: folder.parent })
                }
              />
              <MenuItem
                icon={<Icon icon={DeleteOutline} />}
                label={t("wiki_folders.delete")}
                description={t("wiki_folders.delete_hint")}
                onClick={() => void handleDelete(folder)}
              />
            </MenuContent>
          </Menu>
        </div>
        {isOpen && (
          <>
            {creatingIn === folder.id && (
              <div className="border-b border-subtle px-5 py-2" style={{ paddingLeft: `${40 + depth * 20}px` }}>
                <FolderNameInput
                  onSubmit={(name) => void handleCreate(folder.id, name)}
                  onCancel={() => setCreatingIn(null)}
                />
              </div>
            )}
            {childFolders.map((child) => renderFolder(child, depth + 1))}
            {childPages.map((pageId) => renderPage(pageId, depth + 1))}
            {childDrawings.map((drawing) => renderDrawing(drawing, depth + 1))}
            {childFolders.length === 0 &&
              childPages.length === 0 &&
              childDrawings.length === 0 &&
              creatingIn !== folder.id && (
                <div
                  className="border-b border-subtle py-2 text-caption-md-regular text-placeholder"
                  style={{ paddingLeft: `${60 + depth * 20}px` }}
                >
                  {t("wiki_folders.empty")}
                </div>
              )}
          </>
        )}
      </div>
    );
  };

  const rootFolders = sortBy(
    folders.filter((folder) => !folder.parent),
    (folder) => folder.name.toLowerCase()
  );
  const rootPages = pageIds.filter((pageId) => !folderOfPage.has(pageId));
  const rootDrawings = sortBy(
    drawings.filter((drawing) => !drawing.folder),
    (drawing) => drawing.name.toLowerCase()
  );

  return (
    <>
      <ListLayout>
        {creatingIn === ROOT && (
          <div className="border-b border-subtle px-5 py-2">
            <FolderNameInput onSubmit={(name) => void handleCreate(null, name)} onCancel={() => setCreatingIn(null)} />
          </div>
        )}
        {rootFolders.map((folder) => renderFolder(folder, 0))}
        {rootPages.map((pageId) => renderPage(pageId, 0))}
        {rootDrawings.map((drawing) => renderDrawing(drawing, 0))}
      </ListLayout>
      <MoveDialog
        target={moveTarget}
        options={moveTarget?.kind === "folder" ? moveOptions(descendantsOf(moveTarget.id)) : moveOptions()}
        onMove={(destination) => moveTarget && void handleMove(moveTarget, destination)}
        onClose={() => setMoveTarget(null)}
      />
      <ConfirmDeleteDrawing
        drawing={deletingDrawing}
        onConfirm={() => void handleDeleteDrawing()}
        onClose={() => setDeletingDrawing(null)}
      />
    </>
  );
});
