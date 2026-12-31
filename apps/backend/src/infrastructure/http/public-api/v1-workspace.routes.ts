import { Router } from "express";
import { automaticColor, automaticLetters, inkOn } from "@drawhaus/helpers";
import type {
  BoardStats,
  GetWorkspaceOverviewUseCase,
} from "../../../application/use-cases/workspaces/get-workspace-overview";
import type { Folder } from "../../../domain/entities/folder";
import { asyncRoute } from "../middleware/async-handler";
import type { ApiKeyAuthedRequest } from "./middleware/require-api-key";

/** As the app shows it, so that nobody has to work out what the person did not choose. */
function markOf(folder: Folder) {
  const color = folder.color ?? automaticColor(folder.id);
  return {
    color,
    textColor: inkOn(color),
    letters: folder.letters ?? automaticLetters(folder.name),
    icon: folder.icon,
  };
}

export function createV1WorkspaceRoutes(
  useCases: { overview: GetWorkspaceOverviewUseCase },
  frontendUrl: string,
): Router {
  const router = Router();

  const formatStats = ({ latest, ...stats }: BoardStats) => ({
    ...stats,
    latest: latest && {
      id: latest.id,
      title: latest.title,
      url: `${frontendUrl}/board/${latest.id}`,
      updatedAt: latest.updatedAt.toISOString(),
    },
  });

  // GET /v1/workspace — The workspace of the API key, folder by folder
  router.get(
    "/",
    asyncRoute(async (req, res) => {
      const { authUser, apiKeyWorkspaceId } = req as ApiKeyAuthedRequest;
      const { workspace, total, folders, unfiled } = await useCases.overview.execute(
        authUser.id,
        apiKeyWorkspaceId,
      );

      return res.json({
        data: {
          id: workspace.id,
          name: workspace.name,
          color: workspace.color,
          icon: workspace.icon,
          ...formatStats(total),
          folders: folders.map(({ folder, stats }) => ({
            id: folder.id,
            name: folder.name,
            mark: markOf(folder),
            ...formatStats(stats),
          })),
          unfiled: formatStats(unfiled),
        },
      });
    }),
  );

  return router;
}
