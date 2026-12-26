import { z } from "zod";

export interface ValidationError {
  elementIndex: number;
  elementId?: string;
  field: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
  warnings: ValidationError[];
}

const VALID_TYPES = [
  "rectangle",
  "stickynote",
  "text",
  "arrow",
  "line",
  "diamond",
  "ellipse",
  "freedraw",
  "image",
  "frame",
  "magicframe",
  "embeddable",
] as const;

const BOX_TYPES = [
  "rectangle",
  "stickynote",
  "diamond",
  "ellipse",
  "image",
  "frame",
  "magicframe",
  "embeddable",
];

const DANGEROUS_KEYS = ["__proto__", "constructor", "prototype"];

export const MAX_ELEMENTS = 5000;
const MAX_TEXT_LENGTH = 2000;
const COORD_MIN = -50000;
const COORD_MAX = 50000;
const DIM_MAX = 10000;
const FONT_SIZE_MIN = 8;
const FONT_SIZE_MAX = 100;
const STROKE_WIDTH_MIN = 0.5;
const STROKE_WIDTH_MAX = 10;

const pointSchema = z.tuple([z.number(), z.number()]);

const labelSchema = z.object({ text: z.string().max(MAX_TEXT_LENGTH) }).loose();

const baseElementSchema = z
  .object({
    type: z.enum(VALID_TYPES),
    x: z.number(),
    y: z.number(),
  })
  .loose();

function hasDangerousKeys(obj: Record<string, unknown>): string | null {
  for (const key of Object.keys(obj)) {
    if (DANGEROUS_KEYS.includes(key)) return key;
  }
  return null;
}

export function validateElements(elements: unknown[]): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationError[] = [];

  if (!Array.isArray(elements)) {
    errors.push({
      elementIndex: -1,
      field: "elements",
      message: "Expected an array of elements",
    });
    return { valid: false, errors, warnings };
  }

  // Each label is saved as one more element.
  const count = elements.length + elements.filter(hasLabel).length;
  if (count > MAX_ELEMENTS) {
    errors.push({
      elementIndex: -1,
      field: "elements",
      message: `Too many elements: ${count} (max ${MAX_ELEMENTS})`,
    });
    return { valid: false, errors, warnings };
  }

  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];

    if (typeof el !== "object" || el === null || Array.isArray(el)) {
      errors.push({
        elementIndex: i,
        field: "element",
        message: "Element must be a plain object",
      });
      continue;
    }

    const record = el as Record<string, unknown>;
    const elId = typeof record.id === "string" ? record.id : undefined;

    // Skip soft-deleted elements — Excalidraw keeps them in the array
    if (record.isDeleted === true) {
      continue;
    }

    // Check dangerous keys
    const dangerousKey = hasDangerousKeys(record);
    if (dangerousKey) {
      errors.push({
        elementIndex: i,
        elementId: elId,
        field: dangerousKey,
        message: `Dangerous key "${dangerousKey}" is not allowed`,
      });
      continue;
    }

    // Validate base structure (type + x/y must exist and be correct type)
    const baseResult = baseElementSchema.safeParse(record);
    if (!baseResult.success) {
      for (const issue of baseResult.error.issues) {
        errors.push({
          elementIndex: i,
          elementId: elId,
          field: issue.path.join(".") || "element",
          message: issue.message,
        });
      }
      continue;
    }

    const type = record.type as string;
    const x = record.x as number;
    const y = record.y as number;

    // Coordinates out of range → warning
    if (x < COORD_MIN || x > COORD_MAX) {
      warnings.push({
        elementIndex: i,
        elementId: elId,
        field: "x",
        message: `x is out of typical range (${COORD_MIN} to ${COORD_MAX}), got ${x}`,
      });
    }
    if (y < COORD_MIN || y > COORD_MAX) {
      warnings.push({
        elementIndex: i,
        elementId: elId,
        field: "y",
        message: `y is out of typical range (${COORD_MIN} to ${COORD_MAX}), got ${y}`,
      });
    }

    // Type-specific validation
    if (BOX_TYPES.includes(type)) {
      validateShapeElement(record, i, elId, errors, warnings);
    } else if (type === "text") {
      validateTextElement(record, i, elId, errors, warnings);
    } else if (type === "arrow" || type === "line") {
      validateLinearElement(record, i, elId, errors, warnings);
    }
    // freedraw: no specific validation needed

    validateLabel(record, i, elId, errors);

    // Common optional field warnings
    if (record.fontSize !== undefined) {
      const fs = record.fontSize as number;
      if (typeof fs !== "number" || fs < FONT_SIZE_MIN || fs > FONT_SIZE_MAX) {
        warnings.push({
          elementIndex: i,
          elementId: elId,
          field: "fontSize",
          message: `fontSize should be between ${FONT_SIZE_MIN} and ${FONT_SIZE_MAX}, got ${fs}`,
        });
      }
    }

    if (record.strokeWidth !== undefined) {
      const sw = record.strokeWidth as number;
      if (typeof sw !== "number" || sw < STROKE_WIDTH_MIN || sw > STROKE_WIDTH_MAX) {
        warnings.push({
          elementIndex: i,
          elementId: elId,
          field: "strokeWidth",
          message: `strokeWidth should be between ${STROKE_WIDTH_MIN} and ${STROKE_WIDTH_MAX}, got ${sw}`,
        });
      }
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Normalize elements: remove deleted, strip dangerous keys,
 * deduplicate consecutive arrow/line points, and clean text whitespace.
 * Call explicitly when you want a clean array — validateElements never mutates.
 */
export function normalizeElements(elements: unknown[]): Record<string, unknown>[] {
  if (!Array.isArray(elements)) return [];

  const result: Record<string, unknown>[] = [];

  for (const el of elements) {
    if (typeof el !== "object" || el === null || Array.isArray(el)) continue;

    const record = el as Record<string, unknown>;

    // Remove deleted elements
    if (record.isDeleted === true) continue;

    // Strip dangerous keys
    const cleaned = { ...record };
    for (const key of DANGEROUS_KEYS) {
      delete cleaned[key];
    }

    // Normalize text whitespace
    if (typeof cleaned.text === "string") {
      cleaned.text = normalizeText(cleaned.text);
    }

    // Deduplicate consecutive points on arrows/lines
    if (Array.isArray(cleaned.points) && cleaned.points.length > 2) {
      cleaned.points = dedupeConsecutivePoints(cleaned.points);
    }

    result.push(cleaned);
  }

  return result;
}

/** Trim, collapse internal whitespace runs (preserving newlines). */
function normalizeText(text: string): string {
  const lines = text.split("\n").map((line) => line.trim().split(/\s+/).join(" "));
  // Index walk, not shift/pop: shift() is O(n), so trimming n blank lines would be quadratic.
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start] === "") start++;
  while (end > start && lines[end - 1] === "") end--;
  return lines.slice(start, end).join("\n");
}

/** Remove consecutive points closer than threshold (euclidean). */
const DEDUP_THRESHOLD = 0.5;

function dedupeConsecutivePoints(points: unknown[]): unknown[] {
  const result: unknown[] = [points[0]];

  for (let i = 1; i < points.length; i++) {
    const prev = result[result.length - 1];
    const curr = points[i];

    if (!isPoint(prev) || !isPoint(curr)) {
      result.push(curr);
      continue;
    }

    const dx = curr[0] - prev[0];
    const dy = curr[1] - prev[1];
    const dist = Math.sqrt(dx * dx + dy * dy);

    // Always keep the last point, skip intermediate duplicates
    if (dist > DEDUP_THRESHOLD || i === points.length - 1) {
      result.push(curr);
    }
  }

  return result;
}

function isPoint(p: unknown): p is [number, number] {
  return Array.isArray(p) && p.length === 2 && typeof p[0] === "number" && typeof p[1] === "number";
}

function validateShapeElement(
  record: Record<string, unknown>,
  index: number,
  elId: string | undefined,
  errors: ValidationError[],
  warnings: ValidationError[],
): void {
  if (typeof record.width !== "number") {
    errors.push({
      elementIndex: index,
      elementId: elId,
      field: "width",
      message: "width is required for shape elements",
    });
  } else {
    if (record.width <= 0) {
      warnings.push({
        elementIndex: index,
        elementId: elId,
        field: "width",
        message: `width should be positive, got ${record.width}`,
      });
    }
    if (record.width > DIM_MAX) {
      warnings.push({
        elementIndex: index,
        elementId: elId,
        field: "width",
        message: `width exceeds typical maximum (${DIM_MAX}), got ${record.width}`,
      });
    }
  }

  if (typeof record.height !== "number") {
    errors.push({
      elementIndex: index,
      elementId: elId,
      field: "height",
      message: "height is required for shape elements",
    });
  } else {
    if (record.height <= 0) {
      warnings.push({
        elementIndex: index,
        elementId: elId,
        field: "height",
        message: `height should be positive, got ${record.height}`,
      });
    }
    if (record.height > DIM_MAX) {
      warnings.push({
        elementIndex: index,
        elementId: elId,
        field: "height",
        message: `height exceeds typical maximum (${DIM_MAX}), got ${record.height}`,
      });
    }
  }
}

function hasLabel(element: unknown): boolean {
  return (
    typeof element === "object" && element !== null && !!(element as { label?: unknown }).label
  );
}

function validateLabel(
  record: Record<string, unknown>,
  index: number,
  elId: string | undefined,
  errors: ValidationError[],
): void {
  if (record.label === undefined || record.label === null) return;

  if (record.type === "text" || record.type === "freedraw") {
    errors.push({
      elementIndex: index,
      elementId: elId,
      field: "label",
      message: `label is not supported on ${record.type} elements`,
    });
    return;
  }

  const result = labelSchema.safeParse(record.label);
  if (result.success) return;
  errors.push({
    elementIndex: index,
    elementId: elId,
    field: "label",
    message: `label must be an object with a text of at most ${MAX_TEXT_LENGTH} characters`,
  });
}

function validateTextElement(
  record: Record<string, unknown>,
  index: number,
  elId: string | undefined,
  errors: ValidationError[],
  _warnings: ValidationError[],
): void {
  if (typeof record.text !== "string") {
    errors.push({
      elementIndex: index,
      elementId: elId,
      field: "text",
      message: "text is required for text elements",
    });
    return;
  }

  // The line breaks of a text inside a shape come from wrapping it, so they do not count.
  const { length } = record.containerId ? record.text.replaceAll("\n", "") : record.text;
  if (length > MAX_TEXT_LENGTH) {
    errors.push({
      elementIndex: index,
      elementId: elId,
      field: "text",
      message: `text must be at most ${MAX_TEXT_LENGTH} characters, got ${length}`,
    });
  }
}

function validateLinearElement(
  record: Record<string, unknown>,
  index: number,
  elId: string | undefined,
  errors: ValidationError[],
  _warnings: ValidationError[],
): void {
  if (!Array.isArray(record.points)) {
    errors.push({
      elementIndex: index,
      elementId: elId,
      field: "points",
      message: "points array is required for arrow/line elements",
    });
    return;
  }

  if (record.points.length < 2) {
    errors.push({
      elementIndex: index,
      elementId: elId,
      field: "points",
      message: "points must have at least 2 entries",
    });
    return;
  }

  for (let j = 0; j < record.points.length; j++) {
    const pt = record.points[j];
    const result = pointSchema.safeParse(pt);
    if (!result.success) {
      errors.push({
        elementIndex: index,
        elementId: elId,
        field: `points[${j}]`,
        message: "Each point must be a [x, y] tuple of numbers",
      });
    }
  }
}
