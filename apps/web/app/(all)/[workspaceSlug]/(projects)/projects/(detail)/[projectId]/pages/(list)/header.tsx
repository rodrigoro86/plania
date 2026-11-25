/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
// constants
import { EPageAccess } from "@plane/constants";
// plane types
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import { ChevronDownOutline, CreateFolderOutline, PagesOutline, PenToolOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@plane/i18n";
import { setToast } from "@plane/blocks/toast";
import type { TPage } from "@plane/types";
// plane ui
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { Header } from "@plane/blocks/layout";
// helpers
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
// hooks
import { useProject } from "@/hooks/store/use-project";
// plane web imports
import { CommonProjectBreadcrumbs } from "@/components/breadcrumbs/common";
import { useProjectCrumbProps } from "@/components/breadcrumbs/use-project-crumb-props";
import { EPageStoreType, usePageStore } from "@/hooks/store";
import { requestNewWikiFolder } from "@/components/pages/list/wiki-folder-ui";
import { PageDrawingService } from "@/services/page/page-drawing.service";

const drawingService = new PageDrawingService();

export const PagesListHeader = observer(function PagesListHeader() {
  // states
  const [isCreatingPage, setIsCreatingPage] = useState(false);
  const { t } = useTranslation();
  // router
  const router = useRouter();
  const { workspaceSlug, projectId } = useParams();
  const projectCrumb = useProjectCrumbProps(workspaceSlug?.toString(), projectId?.toString());
  const searchParams = useSearchParams();
  const pageType = searchParams.get("type");
  // store hooks
  const { currentProjectDetails, loader } = useProject();
  const { canCurrentUserCreatePage, createPage } = usePageStore(EPageStoreType.PROJECT);
  // a new drawing opens straight in the Excalidraw editor
  const handleCreateDrawing = async () => {
    if (!workspaceSlug || !projectId) return;
    try {
      const drawing = await drawingService.create(workspaceSlug.toString(), projectId.toString(), {
        name: t("wiki_folders.untitled_drawing"),
        folder: null,
      });
      router.push(`/${workspaceSlug}/projects/${projectId}/drawings/${drawing.id}/`);
    } catch {
      setToast({ type: "error", title: t("wiki_folders.save_error") });
    }
  };

  // handle page create
  const handleCreatePage = async () => {
    setIsCreatingPage(true);

    const payload: Partial<TPage> = {
      access: pageType === "private" ? EPageAccess.PRIVATE : EPageAccess.PUBLIC,
    };

    await createPage(payload)
      // oxlint-disable-next-line promise/always-return
      .then((res) => {
        const pageId = `/${workspaceSlug}/projects/${currentProjectDetails?.id}/pages/${res?.id}`;
        router.push(pageId);
      })
      .catch((err) => {
        setToast({
          type: "error",
          title: "Error!",
          message: err?.data?.error || "Page could not be created. Please try again.",
        });
      })
      .finally(() => setIsCreatingPage(false));
  };

  return (
    <Header>
      <Header.LeftItem>
        <Breadcrumbs isLoading={loader === "init-loader"}>
          <CommonProjectBreadcrumbs
            workspaceSlug={workspaceSlug?.toString()}
            projectId={projectId?.toString()}
            {...projectCrumb}
          />
          <Breadcrumbs.Item
            component={
              <BreadcrumbLink
                label="Pages"
                href={`/${workspaceSlug}/projects/${currentProjectDetails?.id}/pages/`}
                icon={<PagesOutline className="h-4 w-4 text-tertiary" />}
                isLast
              />
            }
            isLast
          />
        </Breadcrumbs>
      </Header.LeftItem>
      {canCurrentUserCreatePage && (
        <Header.RightItem>
          {/* one "Add" button for pages and folders */}
          <Menu>
            <MenuTrigger
              render={
                <Button
                  variant="primary"
                  size="md"
                  stretch="auto"
                  label={isCreatingPage ? "Adding" : t("wiki_folders.add")}
                  icon={<Icon icon={ChevronDownOutline} />}
                  iconPosition="end"
                  loading={isCreatingPage}
                />
              }
            />
            <MenuContent side="bottom" align="end">
              <MenuItem
                icon={<Icon icon={PagesOutline} />}
                label={t("wiki_folders.page")}
                onClick={() => void handleCreatePage()}
              />
              <MenuItem
                icon={<Icon icon={CreateFolderOutline} />}
                label={t("wiki_folders.folder")}
                onClick={requestNewWikiFolder}
              />
              <MenuItem
                icon={<Icon icon={PenToolOutline} />}
                label={t("wiki_folders.drawing")}
                onClick={() => void handleCreateDrawing()}
              />
            </MenuContent>
          </Menu>
        </Header.RightItem>
      )}
    </Header>
  );
});
