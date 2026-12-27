import { tagsApi, type Tag } from "@/api/tags";
import { explainFailure } from "@/lib/api-error";
import type { Diagram } from "./useDashboardData";

export interface UseTagActionsParams {
  toast: (msg: string, type?: "success" | "error" | "info") => void;
  diagrams: Diagram[];
  setDiagrams: React.Dispatch<React.SetStateAction<Diagram[]>>;
  setAllTags: React.Dispatch<React.SetStateAction<Tag[]>>;
}

function withTagRemoved(diagram: Diagram, tagId: string): Diagram {
  return { ...diagram, tags: (diagram.tags ?? []).filter((t) => t.id !== tagId) };
}

function withTagAdded(diagram: Diagram, tag: Tag): Diagram {
  return { ...diagram, tags: [...(diagram.tags ?? []), tag] };
}

export function useTagActions({ toast, diagrams, setDiagrams, setAllTags }: UseTagActionsParams) {
  async function toggleTag(diagramId: string, tag: Tag) {
    const diagram = diagrams.find((d) => d.id === diagramId);
    const hasTag = diagram?.tags?.some((t) => t.id === tag.id) ?? false;

    try {
      if (hasTag) {
        await tagsApi.unassign(tag.id, diagramId);
        setDiagrams((prev) =>
          prev.map((d) => (d.id === diagramId ? withTagRemoved(d, tag.id) : d)),
        );
      } else {
        await tagsApi.assign(tag.id, diagramId);
        setDiagrams((prev) => prev.map((d) => (d.id === diagramId ? withTagAdded(d, tag) : d)));
      }
    } catch (err) {
      const what = hasTag ? "Could not remove the tag." : "Could not add the tag.";
      toast(explainFailure(err, what), "error");
    }
  }

  async function createTag(name: string, color: string) {
    try {
      const res = await tagsApi.create(name, color);
      setAllTags((prev) => [...prev, res.tag]);
      return res.tag;
    } catch (err) {
      toast(explainFailure(err, "Could not create the tag."), "error");
      return null;
    }
  }

  async function deleteTag(tagId: string) {
    try {
      await tagsApi.delete(tagId);
      setAllTags((prev) => prev.filter((t) => t.id !== tagId));
      setDiagrams((prev) => prev.map((d) => withTagRemoved(d, tagId)));
    } catch (err) {
      toast(explainFailure(err, "Could not delete the tag."), "error");
    }
  }

  return { toggleTag, createTag, deleteTag };
}
