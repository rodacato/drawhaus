import { useEffect } from "react";

export interface UseBoardShortcutsParams {
  flushSave: () => Promise<boolean>;
  toast: (msg: string, type?: "success" | "error" | "info") => void;
}

export function useBoardShortcuts({ flushSave, toast }: UseBoardShortcutsParams) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        flushSave().then((ok) => {
          toast(ok ? "Diagram saved" : "Failed to save the diagram", ok ? "success" : "error");
        });
      }
    }
    globalThis.addEventListener("keydown", handleKeyDown);
    return () => globalThis.removeEventListener("keydown", handleKeyDown);
  }, [flushSave, toast]);
}
