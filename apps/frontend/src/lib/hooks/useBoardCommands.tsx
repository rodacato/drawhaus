import { useMemo } from "react";
import type { CommandPaletteItem } from "@excalidraw/excalidraw/components/CommandPalette/types";
import type { ActivePanel } from "@/components/BoardSidebar";
import {
  CodeIcon,
  CommentIcon,
  HistoryIcon,
  ShareIcon,
  TemplateIcon,
} from "@/components/board-sidebar/icons";

const CATEGORY = "Drawhaus";

type BoardCommandsParams = {
  onOpenPanel: (panel: ActivePanel) => void;
  onToggleComments: () => void;
};

/** What Drawhaus adds to the command palette of the editor. Both callbacks must be stable. */
export function useBoardCommands({
  onOpenPanel,
  onToggleComments,
}: BoardCommandsParams): CommandPaletteItem[] {
  return useMemo(
    () => [
      {
        label: "Comments",
        icon: <CommentIcon />,
        category: CATEGORY,
        order: 0,
        keywords: ["reply", "discuss"],
        viewMode: true,
        perform: onToggleComments,
      },
      {
        label: "Share and collaborate",
        icon: <ShareIcon />,
        category: CATEGORY,
        order: 0,
        keywords: ["link", "invite", "people"],
        viewMode: true,
        perform: () => onOpenPanel("share"),
      },
      {
        label: "Version history",
        icon: <HistoryIcon />,
        category: CATEGORY,
        order: 0,
        keywords: ["earlier versions", "previous", "snapshot", "restore"],
        viewMode: false,
        perform: () => onOpenPanel("snapshots"),
      },
      {
        label: "Import from code",
        icon: <CodeIcon />,
        category: CATEGORY,
        order: 0,
        keywords: ["mermaid", "plantuml"],
        viewMode: false,
        perform: () => onOpenPanel("code"),
      },
      {
        label: "Save as template",
        icon: <TemplateIcon />,
        category: CATEGORY,
        order: 0,
        viewMode: false,
        perform: () => onOpenPanel("template"),
      },
    ],
    [onOpenPanel, onToggleComments],
  );
}
