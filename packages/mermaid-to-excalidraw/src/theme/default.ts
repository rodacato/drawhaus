import type { MermaidTheme } from "./types.js";

/** Same visual language as the PlantUML converter. */
export const DEFAULT_THEME: MermaidTheme = {
  mindmapRoot: {
    fill: "#e8eef6", // slightly darker blue-grey for emphasis
    stroke: "#5b8fc9",
    strokeStyle: "solid",
  },
  mindmapNode: {
    fill: "#f0f4f8", // light blue-grey
    stroke: "#5b8fc9",
    strokeStyle: "solid",
  },
  mindmapLeaf: {
    fill: "#f0f5f0", // light sage
    stroke: "#6da670",
    strokeStyle: "solid",
  },
  mindmapBranch: {
    stroke: "#8e9baa",
    strokeWidth: 1,
  },
};
