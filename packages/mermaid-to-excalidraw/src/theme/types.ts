export type StrokeStyle = "solid" | "dashed" | "dotted";

/** Style for a shape (rectangle, ellipse, etc.) */
export interface ShapeStyle {
  fill: string;
  stroke: string;
  strokeStyle: StrokeStyle;
}

/** Style for arrows / lines */
export interface ArrowStyle {
  stroke: string;
  strokeWidth: number;
}

/** Theme for the diagrams this package converts itself. */
export interface MermaidTheme {
  mindmapRoot: ShapeStyle;
  mindmapNode: ShapeStyle;
  mindmapLeaf: ShapeStyle;
  mindmapBranch: ArrowStyle;
}
