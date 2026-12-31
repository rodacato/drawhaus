import { quoteText } from "@drawhaus/helpers";
import type {
  BoardStats,
  WorkspaceOverview,
} from "../../../application/use-cases/workspaces/get-workspace-overview";
import type { WaitingComments } from "../../../domain/entities/comment";

const MAX_FOLDERS = 50;

export function describeWaiting(waiting: WaitingComments | undefined): string[] {
  const count = (n: number) => (n === 1 ? "1 comment waits" : `${n} comments wait`);
  return [
    ...(waiting?.agent ? [`${count(waiting.agent)} for an agent`] : []),
    ...(waiting?.person ? [`${count(waiting.person)} for the person`] : []),
  ];
}

function describeStats({ diagrams, changedLast7Days, waiting }: BoardStats): string {
  return [
    diagrams === 1 ? "1 diagram" : `${diagrams} diagrams`,
    ...(changedLast7Days > 0 ? [`${changedLast7Days} changed in the last 7 days`] : []),
    ...describeWaiting(waiting),
  ].join(" · ");
}

/** All of it, or only one folder. A null folder is the diagrams that are in none. */
export function describeOverview(
  { workspace, total, folders, unfiled }: WorkspaceOverview,
  folderId: string | null | undefined,
): string {
  if (folderId === null) return `In no folder: ${describeStats(unfiled)}`;
  if (folderId) {
    const found = folders.find(({ folder }) => folder.id === folderId);
    return found ? `Folder ${quoteText(found.folder.name)}: ${describeStats(found.stats)}` : "";
  }

  const more = folders.length - MAX_FOLDERS;
  return [
    `Workspace ${quoteText(workspace.name)}: ${describeStats(total)}`,
    ...folders
      .slice(0, MAX_FOLDERS)
      .map(({ folder, stats }) => `- Folder ${quoteText(folder.name)}: ${describeStats(stats)}`),
    ...(more > 0 ? [`- and ${more} more folders`] : []),
    ...(folders.length > 0 && unfiled.diagrams > 0
      ? [`- In no folder: ${describeStats(unfiled)}`]
      : []),
  ].join("\n");
}
