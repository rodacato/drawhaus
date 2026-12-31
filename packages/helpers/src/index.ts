// Element builders
export {
  createRect,
  createText,
  createArrow,
  createLine,
  createDiamond,
  createEllipse,
  resetIdCounter,
} from "./elements.js";

// Layout engine
export {
  layoutGraph,
  type LayoutNode,
  type LayoutEdge,
  type NodePosition,
  type EdgePosition,
  type LayoutResult,
} from "./layout.js";

// Arrow routing
export { clampToBoxBorder, buildArrowPoints } from "./arrows.js";

// Defaults and styles
export { DIAGRAM_STYLES, type DiagramType } from "./defaults.js";

// Validator
export {
  MAX_ELEMENTS,
  validateElements,
  normalizeElements,
  type ValidationError,
  type ValidationResult,
} from "./validator.js";

// Labels
export {
  expandLabels,
  fontSizeBeforeFit,
  measure as measureLine,
  SMALLER_FONT_SIZES,
} from "./labels.js";

// Converter output
export { skeletonsToElements } from "./skeletons.js";

// Merge utilities
export {
  mergeElements,
  mergeDelta,
  mergeSceneEdits,
  diffElements,
  type ElementDelta,
  type SceneEdit,
} from "./merge.js";

// Types
export type { ExcalidrawElement, Box } from "./types.js";

// Description in words
export {
  describeBoard,
  describeElements,
  partOf,
  shownId,
  type BoardDescription,
  type DescribeOptions,
} from "./describe.js";
export { converterId, areOfOtherImports, MAX_ID, newImportPrefix } from "./converter-ids.js";
export type { Participant, ParticipantFigure } from "./participants.js";
export { quoteText } from "./quote.js";

// The mark of a folder
export {
  automaticColor,
  automaticLetters,
  cleanLetters,
  contrast,
  FOLDER_COLORS,
  inkOn,
  MAX_LETTERS,
} from "./folder-mark.js";

// Logs and error reports
export { hideLinkTokens, withoutLinkTokens } from "./link-tokens.js";
