import { saveFilesOf } from "@/lib/board-files";
import { useState } from "react";
import { diagramsApi } from "@/api/diagrams";
import { foldersApi, type Folder, type FolderChanges } from "@/api/folders";
import { templatesApi } from "@/api/templates";
import { explainFailure } from "@/lib/api-error";
import { copyWhenReady } from "@/lib/clipboard";
import { findOrCreateEmbedCode } from "@/lib/share-links";
import { isValidExcalidrawFile } from "@/lib/diagram-filters";
import type { Diagram } from "./useDashboardData";

type ToastFn = (msg: string, type?: "success" | "error" | "info") => void;
type ConfirmFn = (opts: {
  title: string;
  message: string;
  confirmLabel?: string;
  variant?: "default" | "danger";
}) => Promise<boolean>;

/** Where the picker saves what it creates. */
type NewDiagramPlace = { workspaceId: string | null; folderId: string | null | undefined };

export interface UseDiagramActionsParams {
  navigate: (path: string) => void;
  toast: ToastFn;
  confirm: ConfirmFn;
  loadData: () => void;
  showFolder: (folder: Folder) => void;
  setDiagrams: React.Dispatch<React.SetStateAction<Diagram[]>>;
  diagrams: Diagram[];
  folderId: string | null | undefined;
  activeWorkspaceId: string | null;
  /** Null while the list is not complete, because it did not load. */
  everyWorkspace?: { id: string }[] | null;
}

export function useDiagramActions({
  navigate,
  toast,
  confirm,
  loadData,
  showFolder,
  setDiagrams,
  diagrams,
  folderId,
  activeWorkspaceId,
  everyWorkspace = null,
}: UseDiagramActionsParams) {
  const [actionPending, setActionPending] = useState(false);
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [chosenPlace, setChosenPlace] = useState<NewDiagramPlace | null>(null);
  // The picker can open before the list says that the person is not in that workspace any more.
  const isPlaceGone =
    chosenPlace !== null &&
    everyWorkspace !== null &&
    !everyWorkspace.some((w) => w.id === chosenPlace.workspaceId);
  const newDiagramPlace: NewDiagramPlace = isPlaceGone
    ? { workspaceId: activeWorkspaceId, folderId: null }
    : (chosenPlace ?? { workspaceId: activeWorkspaceId, folderId });

  function openTemplatePicker(targetFolderId?: string) {
    setChosenPlace({ workspaceId: activeWorkspaceId, folderId: targetFolderId ?? folderId });
    setTemplatePickerOpen(true);
  }

  /** From a view of every workspace, where no folder is open. */
  function openTemplatePickerFromAnywhere() {
    setChosenPlace({ workspaceId: activeWorkspaceId, folderId: null });
    setTemplatePickerOpen(true);
  }

  /** A folder belongs to one workspace, so it does not go along. */
  function chooseNewDiagramWorkspace(workspaceId: string) {
    setChosenPlace({ workspaceId, folderId: null });
  }

  async function createDiagram(
    create: (place: { workspaceId?: string; folderId?: string }) => Promise<{
      diagram?: { id?: string };
    }>,
  ) {
    setTemplatePickerOpen(false);
    setActionPending(true);
    try {
      const payload = await create({
        folderId: newDiagramPlace.folderId ?? undefined,
        workspaceId: newDiagramPlace.workspaceId ?? undefined,
      });
      const id = payload.diagram?.id;
      if (id) navigate(`/board/${id}`);
      else {
        toast("Diagram created, but missing id.", "info");
        loadData();
      }
    } catch (err) {
      toast(explainFailure(err, "Could not create the diagram."), "error");
    } finally {
      setActionPending(false);
    }
  }

  const createBlankDiagram = () =>
    createDiagram((place) => diagramsApi.create({ title: "Untitled", ...place }));

  const createFromBuiltIn = (template: {
    name: string;
    elements: unknown[];
    appState: Record<string, unknown>;
  }) =>
    createDiagram((place) =>
      diagramsApi.create({
        title: template.name,
        ...place,
        elements: template.elements,
        appState: template.appState,
      }),
    );

  const createFromTemplate = (templateId: string, title: string) =>
    createDiagram((place) => templatesApi.use(templateId, { title, ...place }));

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setActionPending(true);
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!isValidExcalidrawFile(data)) {
        toast("Invalid .excalidraw file.", "error");
        setActionPending(false);
        return;
      }
      const title = file.name.replace(/\.(excalidraw|json)$/i, "") || "Imported";
      const payload = await diagramsApi.create({
        title,
        folderId: folderId ?? undefined,
        workspaceId: activeWorkspaceId ?? undefined,
        elements: data.elements,
      });
      const id = payload.diagram?.id;
      if (id && !(await saveFilesOf(id, data.elements, data.files ?? {}))) {
        toast("Imported, but some images could not be saved.", "error");
      }
      if (id) navigate(`/board/${id}`);
      else {
        toast("Imported, but missing id.", "info");
        loadData();
      }
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 413) toast("File is too large to import. Try a smaller diagram.", "error");
      else toast("Could not read file.", "error");
    } finally {
      setActionPending(false);
    }
  }

  async function moveDiagram(
    diagramId: string,
    targetFolderId: string | null,
    workspaceId?: string,
  ) {
    try {
      await diagramsApi.move(diagramId, targetFolderId, workspaceId);
      loadData();
    } catch (err) {
      toast(explainFailure(err, "Could not move the diagram."), "error");
    }
  }

  async function deleteDiagram(diagramId: string, title: string) {
    const ok = await confirm({
      title: "Move to trash",
      message: `"${title || "Untitled"}" closes for everyone, and its links stop working. You can restore it from the trash for 30 days.`,
      confirmLabel: "Move to trash",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await diagramsApi.delete(diagramId);
      toast("Diagram moved to the trash");
      loadData();
    } catch {
      toast("Failed to delete diagram.", "error");
    }
  }

  async function duplicateDiagram(diagramId: string) {
    try {
      const payload = await diagramsApi.duplicate(diagramId);
      const id = payload.diagram?.id;
      if (id) navigate(`/board/${id}`);
      else loadData();
    } catch (err: unknown) {
      const reason = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast(reason ?? "Could not duplicate the diagram.", "error");
    }
  }

  async function toggleStar(diagramId: string, starred: boolean) {
    try {
      await diagramsApi.toggleStar(diagramId, starred);
      setDiagrams((prev) => prev.map((d) => (d.id === diagramId ? { ...d, starred } : d)));
    } catch (err) {
      const what = starred ? "Could not star the diagram." : "Could not unstar the diagram.";
      toast(explainFailure(err, what), "error");
    }
  }

  async function embedDiagram(diagramId: string) {
    const snippet = findOrCreateEmbedCode(diagramId);
    const copied = copyWhenReady(snippet).then(
      () => true,
      () => false,
    );
    try {
      await snippet;
    } catch (err) {
      toast(explainFailure(err, "Could not create the embed link."), "error");
      return;
    }
    if (await copied) toast("Embed code copied!");
    else toast("Could not copy the embed code. Open the board and copy it from Share.", "error");
  }

  async function renameDiagram(diagramId: string, newTitle: string) {
    const title = newTitle.trim();
    if (!title) return;
    try {
      await diagramsApi.update(diagramId, { title });
      setDiagrams((prev) => prev.map((d) => (d.id === diagramId ? { ...d, title } : d)));
    } catch (err) {
      toast(explainFailure(err, "Could not rename the diagram."), "error");
    }
  }

  async function saveAsTemplate(diagramId: string, title: string) {
    try {
      const data = await diagramsApi.get(diagramId);
      const d = data.diagram ?? data;
      await templatesApi.create({
        title: `${title} Template`,
        elements: d.elements ?? [],
        appState: d.appState ?? d.app_state ?? {},
        thumbnail: d.thumbnail ?? null,
      });
      toast("Saved to your templates");
    } catch {
      toast("Could not save template.", "error");
    }
  }

  async function createFolder(name: string) {
    if (!name.trim()) return;
    try {
      await foldersApi.create(name.trim(), activeWorkspaceId ?? undefined);
      loadData();
    } catch (err) {
      toast(explainFailure(err, "Could not create the folder."), "error");
    }
  }

  async function updateFolder(id: string, changes: FolderChanges): Promise<boolean> {
    try {
      const { folder } = await foldersApi.update(id, changes);
      showFolder(folder);
      loadData();
      return true;
    } catch (err) {
      toast(explainFailure(err, "Could not save the folder."), "error");
      return false;
    }
  }

  async function deleteFolder(id: string, onLeaveFolder: () => void) {
    const hasDiagrams = diagrams.some((d) => d.folderId === id);
    if (hasDiagrams) {
      toast(
        "Cannot delete this folder because it still contains diagrams. Move or delete them first.",
        "error",
      );
      return;
    }
    const ok = await confirm({
      title: "Delete Folder",
      message: "This folder will be permanently deleted. This cannot be undone.",
      confirmLabel: "Delete",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await foldersApi.delete(id);
      if (folderId === id) onLeaveFolder();
      toast("Folder deleted");
      loadData();
    } catch {
      toast("Failed to delete folder.", "error");
    }
  }

  const diagramActions = {
    onMove: moveDiagram,
    onDelete: deleteDiagram,
    onDuplicate: duplicateDiagram,
    onToggleStar: toggleStar,
    onEmbed: embedDiagram,
    onRename: renameDiagram,
    onSaveAsTemplate: saveAsTemplate,
  };

  return {
    actionPending,
    templatePickerOpen,
    setTemplatePickerOpen,
    openTemplatePicker,
    openTemplatePickerFromAnywhere,
    newDiagramPlace,
    chooseNewDiagramWorkspace,
    createBlankDiagram,
    createFromBuiltIn,
    createFromTemplate,
    handleImport,
    createFolder,
    updateFolder,
    deleteFolder,
    diagramActions,
  };
}
