/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
// plane imports
import { useTranslation } from "@plane/i18n";
// components
import { LogoSpinner } from "@/components/common/logo-spinner";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useAppRouter } from "@/hooks/use-app-router";
// services
import { WorkspaceWikiService } from "@/services/project/wiki.service";

const wikiService = new WorkspaceWikiService();

/** The wiki is a hidden pages-only project: make sure it exists and the user is in it, then open its pages. */
function WorkspaceWikiPage() {
  const { workspaceSlug } = useParams();
  const router = useAppRouter();
  const { t } = useTranslation();
  const { fetchProjects } = useProject();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const slug = workspaceSlug?.toString();
    if (!slug) return;
    const openWiki = async () => {
      try {
        const { project_id } = await wikiService.open(slug);
        await fetchProjects(slug);
        router.replace(`/${slug}/projects/${project_id}/pages/`);
      } catch {
        setFailed(true);
      }
    };
    void openWiki();
  }, [workspaceSlug, fetchProjects, router]);

  return (
    <div className="grid h-full w-full place-items-center">
      {failed ? <p className="text-body-sm-regular text-secondary">{t("something_went_wrong")}</p> : <LogoSpinner />}
    </div>
  );
}

export default observer(WorkspaceWikiPage);
