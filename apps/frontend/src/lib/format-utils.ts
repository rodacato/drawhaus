export function formString(formData: FormData, name: string, fallback = ""): string {
  const raw = formData.get(name);
  return typeof raw === "string" ? raw : fallback;
}

export function isExpired(expiresAt?: string | null): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt) < new Date();
}

export function formatRelativeDate(dateStr: string): string {
  const now = new Date();
  const then = new Date(dateStr);
  const diffMs = now.getTime() - then.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 60) return `Created ${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `Created ${diffHours} hour${diffHours === 1 ? "" : "s"} ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `Created ${diffDays} day${diffDays === 1 ? "" : "s"} ago`;
}

export function formatSize(size?: string): string {
  if (!size) return "";
  const bytes = Number.parseInt(size, 10);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** The day where the person is, as a date input writes it. */
export function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, "0")}`;
}

/** The last moment of a day from a date input, where the person is. */
export function endOfLocalDay(day: string): Date {
  return new Date(`${day}T23:59:59.999`);
}

/** Cuts by what a person sees as one character: an emoji can be many. */
export function firstGraphemes(text: string, count: number): string {
  const segments = [...new Intl.Segmenter().segment(text)];
  return segments
    .slice(0, count)
    .map(({ segment }) => segment)
    .join("");
}

export type DiagramFormat = "mermaid" | "plantuml";

export function detectDiagramFormat(code: string): DiagramFormat {
  // Every kind of PlantUML diagram opens this way: @startuml, @startmindmap, @startjson...
  return /^\s*@start[a-z]/i.test(code) ? "plantuml" : "mermaid";
}

export function formatUpdatedAt(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
