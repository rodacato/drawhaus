type NamedElement = {
  id: string;
  type?: string;
  isDeleted?: boolean;
  text?: string;
  originalText?: string;
  name?: string | null;
  containerId?: string | null;
};

const TYPE_NAMES: Record<string, string> = {
  freedraw: "Drawing",
  stickynote: "Sticky note",
  magicframe: "Frame",
};

/** What the element says, without the line breaks that only make it fit in its shape. */
const saidBy = (el?: NamedElement) =>
  (el?.originalText ?? el?.text ?? "").replace(/\s+/g, " ").trim();

function typeName(type = "element"): string {
  return TYPE_NAMES[type] ?? type.charAt(0).toUpperCase() + type.slice(1);
}

/**
 * How a person would call an element: by the text they see on it, or by its type when it has none.
 * Null when it is not on the board.
 */
export function elementName(elements: readonly unknown[], elementId: string): string | null {
  const live = (elements as readonly NamedElement[]).filter((el) => !el.isDeleted);
  const element = live.find((el) => el.id === elementId);
  if (!element) return null;
  const textIn = (id: string) => live.find((el) => el.type === "text" && el.containerId === id);
  return (
    saidBy(element) ||
    saidBy(textIn(elementId)) ||
    // A group drawn by an agent has its title in a band of its own, with this id.
    saidBy(textIn(`${elementId}__title`)) ||
    element.name?.trim() ||
    typeName(element.type)
  );
}

export function shorten(name: string, max = 32): string {
  const letters = [...name];
  return letters.length > max ? `${letters.slice(0, max).join("").trimEnd()}…` : name;
}
