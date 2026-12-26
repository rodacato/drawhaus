import { useEffect, useState } from "react";
import type { Socket } from "socket.io-client";

/** The title of an open diagram, which an agent or another person can change. */
export function useDiagramTitle(
  diagramId: string,
  initialTitle: string,
  socketRef: React.MutableRefObject<Socket | null>,
) {
  const [title, setTitle] = useState(initialTitle);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;
    const handleRenamed = (event: { diagramId: string; title: string }) => {
      if (event.diagramId === diagramId) setTitle(event.title);
    };
    socket.on("diagram-renamed", handleRenamed);
    return () => {
      socket.off("diagram-renamed", handleRenamed);
    };
  }, [diagramId, socketRef]);

  return [title, setTitle] as const;
}
