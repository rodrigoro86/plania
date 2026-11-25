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
  FolderFilled,
  FolderOpenFilled,
  MoreHorizontalOutline,
} from "@makeplane/propel/icons";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
// components
import { ListLayout } from "@/components/core/list";
// hooks
import type { EPageStoreType } from "@/hooks/store";
// services
import type { TPageFolder } from "@/services/page/page-folder.service";
import { PageFolderService } from "@/services/page/page-folder.service";
// local imports
import { PageListBlock } from "./block";

const folderService = new PageFolderService();
const ROOT = "root";

const indent = (depth: number) => ({ paddingLeft: `${depth * 20}px` });

/** "Processos / Atendimento" for every folder, used by the move menus. */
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
  // the input only appears after the user picks "new folder" / "rename", so take focus then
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

type TMoveMenuProps = {
  label: string;
  icon: typeof FolderFilled;
  options: { id: string | null; label: string }[];
  onSelect: (folderId: string | null) => void;
};

function MoveMenu(props: TMoveMenuProps) {
  const { label, icon, options, onSelect } = props;
  return (
    <Menu>
      <MenuTrigger render={<IconButton variant="ghost" size="sm" aria-label={label} icon={<Icon icon={icon} />} />} />
      <MenuContent side="bottom" align="end">
        {options.map((option) => (
          <MenuItem key={option.id ?? ROOT} label={option.label} onClick={() => onSelect(option.id)} />
        ))}
      </MenuContent>
    </Menu>
  );
}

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

  const reload = useCallback(async () => {
    try {
      setFolders(await folderService.list(workspaceSlug, projectId));
    } catch {
      setFolders([]);
    }
  }, [workspaceSlug, projectId]);

  useEffect(() => {
    void reload();
  }, [reload]);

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

  const handleMoveFolder = async (folder: TPageFolder, parent: string | null) => {
    try {
      await folderService.update(workspaceSlug, projectId, folder.id, { parent });
      setFolders((prev) => prev.map((item) => (item.id === folder.id ? { ...item, parent } : item)));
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

  const handleMovePage = async (pageId: string, folderId: string | null) => {
    try {
      await folderService.movePage(workspaceSlug, projectId, pageId, folderId);
      setFolders((prev) =>
        prev.map((folder) => {
          const without = folder.page_ids.filter((id) => id !== pageId);
          return { ...folder, page_ids: folder.id === folderId ? [...without, pageId] : without };
        })
      );
      if (folderId) toggle(folderId, true);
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

  const sortedOptions = (exclude: Set<string> = new Set()) => [
    { id: null, label: t("wiki_folders.root") },
    ...sortBy(
      folders
        .filter((folder) => !exclude.has(folder.id))
        .map((folder) => ({ id: folder.id, label: paths.get(folder.id) ?? folder.name })),
      (option) => option.label.toLowerCase()
    ),
  ];

  const renderPage = (pageId: string, depth: number) => (
    <div key={pageId} style={indent(depth)}>
      <PageListBlock
        pageId={pageId}
        storeType={storeType}
        extraActions={
          <MoveMenu
            label={t("wiki_folders.move_to")}
            icon={FolderFilled}
            options={sortedOptions()}
            onSelect={(folderId) => void handleMovePage(pageId, folderId)}
          />
        }
      />
    </div>
  );

  const renderFolder = (folder: TPageFolder, depth: number): React.ReactNode => {
    const isOpen = expanded.has(folder.id);
    const childFolders = sortBy(
      folders.filter((item) => item.parent === folder.id),
      (item) => item.name.toLowerCase()
    );
    const childPages = pageIds.filter((pageId) => folderOfPage.get(pageId) === folder.id);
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
          <MoveMenu
            label={t("wiki_folders.move_folder")}
            icon={FolderOpenFilled}
            options={sortedOptions(descendantsOf(folder.id))}
            onSelect={(parent) => void handleMoveFolder(folder, parent)}
          />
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
            {childFolders.length === 0 && childPages.length === 0 && creatingIn !== folder.id && (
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

  return (
    <ListLayout>
      <div className="flex items-center gap-2 border-b border-subtle px-5 py-2">
        {creatingIn === ROOT ? (
          <div className="flex-1">
            <FolderNameInput onSubmit={(name) => void handleCreate(null, name)} onCancel={() => setCreatingIn(null)} />
          </div>
        ) : (
          <Button
            variant="ghost"
            size="md"
            stretch="auto"
            icon={<Icon icon={CreateFolderOutline} />}
            label={t("wiki_folders.new_folder")}
            onClick={() => setCreatingIn(ROOT)}
          />
        )}
      </div>
      {rootFolders.map((folder) => renderFolder(folder, 0))}
      {rootPages.map((pageId) => renderPage(pageId, 0))}
    </ListLayout>
  );
});
