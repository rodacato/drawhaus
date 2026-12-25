import type { ExcalidrawElementSkeleton } from "./types.js";

let idCounter = 0;
function nextId(): string {
  return `mermaid_${Date.now()}_${++idCounter}`;
}

export function resetIdCounter() {
  idCounter = 0;
}

export function createRect(opts: {
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  roundness?: number;
  backgroundColor?: string;
  strokeColor?: string;
  strokeStyle?: "solid" | "dashed" | "dotted";
  strokeWidth?: number;
  fillStyle?: string;
}): ExcalidrawElementSkeleton {
  return {
    type: "rectangle",
    x: opts.x,
    y: opts.y,
    width: opts.width,
    height: opts.height,
    id: nextId(),
    strokeStyle: opts.strokeStyle,
    strokeColor: opts.strokeColor,
    strokeWidth: opts.strokeWidth,
    backgroundColor: opts.backgroundColor ?? "transparent",
    fillStyle: opts.fillStyle ?? "solid",
    roundness: opts.roundness ? { type: 3, value: opts.roundness } : null,
    ...(opts.label ? { label: { text: opts.label, x: opts.x, y: opts.y } } : {}),
  };
}

export function createDiamond(opts: {
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  backgroundColor?: string;
  strokeColor?: string;
  strokeStyle?: "solid" | "dashed" | "dotted";
}): ExcalidrawElementSkeleton {
  return {
    type: "diamond",
    x: opts.x,
    y: opts.y,
    width: opts.width,
    height: opts.height,
    id: nextId(),
    backgroundColor: opts.backgroundColor ?? "transparent",
    strokeColor: opts.strokeColor,
    strokeStyle: opts.strokeStyle ?? "solid",
    fillStyle: "solid",
    ...(opts.label ? { label: { text: opts.label, x: opts.x, y: opts.y } } : {}),
  };
}

export function createEllipse(opts: {
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  backgroundColor?: string;
  strokeColor?: string;
  strokeStyle?: "solid" | "dashed" | "dotted";
}): ExcalidrawElementSkeleton {
  return {
    type: "ellipse",
    x: opts.x,
    y: opts.y,
    width: opts.width,
    height: opts.height,
    id: nextId(),
    backgroundColor: opts.backgroundColor ?? "transparent",
    strokeColor: opts.strokeColor,
    strokeStyle: opts.strokeStyle ?? "solid",
    fillStyle: "solid",
    ...(opts.label ? { label: { text: opts.label, x: opts.x, y: opts.y } } : {}),
  };
}

export function createLine(opts: {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  strokeStyle?: "solid" | "dashed" | "dotted";
  strokeColor?: string;
  strokeWidth?: number;
}): ExcalidrawElementSkeleton {
  return {
    type: "line",
    x: opts.startX,
    y: opts.startY,
    width: opts.endX - opts.startX,
    height: opts.endY - opts.startY,
    id: nextId(),
    points: [
      [0, 0],
      [opts.endX - opts.startX, opts.endY - opts.startY],
    ],
    strokeStyle: opts.strokeStyle ?? "solid",
    strokeColor: opts.strokeColor,
    strokeWidth: opts.strokeWidth,
  };
}
