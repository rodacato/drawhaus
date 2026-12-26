import type { LibraryPersistenceAdapter } from "@excalidraw/excalidraw/data/library";
import type { LibraryItems } from "@excalidraw/excalidraw/types";
import { libraryApi } from "@/api/library";

/** Excalidraw loads again before each save, to keep what another tab added. */
export const personalLibrary: LibraryPersistenceAdapter = {
  load: async () => ({ libraryItems: (await libraryApi.get()).items as LibraryItems }),
  save: async ({ libraryItems }) => {
    await libraryApi.save(libraryItems);
  },
};
