/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams } from "next/navigation";
// types
import type { TPageNavigationTabs } from "@plane/types";
// components
import { ListLayout } from "@/components/core/list";
// plane web hooks
import type { EPageStoreType } from "@/hooks/store";
import { usePageStore } from "@/hooks/store";
import { useProject } from "@/hooks/store/use-project";
// local imports
import { PageListBlock } from "./block";
import { WikiFolderTree } from "./wiki-folder-tree";

type TPagesListRoot = {
  pageType: TPageNavigationTabs;
  storeType: EPageStoreType;
};

export const PagesListRoot = observer(function PagesListRoot(props: TPagesListRoot) {
  const { pageType, storeType } = props;
  // store hooks
  const { getCurrentProjectFilteredPageIdsByTab } = usePageStore(storeType);
  // derived values
  const filteredPageIds = getCurrentProjectFilteredPageIdsByTab(pageType);
  const { workspaceSlug, projectId } = useParams();
  const { currentProjectDetails } = useProject();

  if (!filteredPageIds) return <></>;
  if (currentProjectDetails?.is_wiki && workspaceSlug && projectId)
    return (
      <WikiFolderTree
        workspaceSlug={workspaceSlug.toString()}
        projectId={projectId.toString()}
        pageIds={filteredPageIds}
        storeType={storeType}
      />
    );
  return (
    <ListLayout>
      {filteredPageIds.map((pageId) => (
        <PageListBlock key={pageId} pageId={pageId} storeType={storeType} />
      ))}
    </ListLayout>
  );
});
