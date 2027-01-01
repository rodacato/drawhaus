/** "agent" is the content that an agent or the API replaced. Only "manual" was saved by a person. */
export type SnapshotTrigger = "open" | "close" | "interval" | "manual" | "restore" | "agent";

/** Whether a name counts toward the limit: the backups of earlier versions got theirs from the app. */
export function isNamedByPerson({ name, trigger }: Pick<DiagramSnapshot, "name" | "trigger">) {
  return name !== null && trigger !== "restore";
}

export type DiagramSnapshot = {
  id: string;
  diagramId: string;
  createdBy: string | null;
  createdByName: string | null;
  activeUsers: number;
  contentHash: string | null;
  trigger: SnapshotTrigger;
  name: string | null;
  elements: unknown[];
  appState: Record<string, unknown>;
  createdAt: Date;
};
