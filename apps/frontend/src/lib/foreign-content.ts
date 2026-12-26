import type { ExcalidrawApi } from "@/lib/excalidraw";

/** Sites that a board can show inside it. They load for whoever opens it, without a click. */
const EMBED_HOSTS = new Set([
  "youtube.com",
  "youtu.be",
  "vimeo.com",
  "player.vimeo.com",
  "drive.google.com",
  "figma.com",
  "link.excalidraw.com",
  "gist.github.com",
  "twitter.com",
  "x.com",
  "stackblitz.com",
  "val.town",
  "giphy.com",
  "reddit.com",
  "instagram.com",
]);

export function canEmbed(link: string | null | undefined): boolean {
  if (!link || !URL.canParse(link)) return false;
  const { protocol, hostname } = new URL(link);
  const host = hostname.replace(/^www\./, "");
  return (
    /^https?:$/.test(protocol) && (EMBED_HOSTS.has(host) || /^[^.]+\.simplepdf\.eu$/.test(host))
  );
}

type Iframe = { type?: unknown; customData?: unknown };

/**
 * The editor draws an `iframe` element as the page in its `customData`, which only its AI features
 * write, and they are off here. A copy of the element would also read it from an own `__proto__`.
 */
function bringsHtml(element: unknown): element is Iframe {
  const { type, customData } = (element ?? {}) as Iframe;
  return type === "iframe" && (customData != null || Object.hasOwn(element as object, "__proto__"));
}

export const hasForeignHtml = (elements: readonly unknown[]): boolean => elements.some(bringsHtml);

export const withoutForeignHtml = (elements: readonly unknown[]): unknown[] =>
  elements.map((element) => {
    if (!bringsHtml(element)) return element;
    const { customData: _, ["__proto__"]: __, ...kept } = element as Record<string, unknown>;
    return kept;
  });

/** The same api, with every scene that enters through it cleaned. */
export function guarded(api: ExcalidrawApi): ExcalidrawApi {
  type Update = ExcalidrawApi["updateScene"];
  const updateScene = ((scene: Parameters<Update>[0]) =>
    api.updateScene(
      scene.elements
        ? ({ ...scene, elements: withoutForeignHtml(scene.elements) } as typeof scene)
        : scene,
    )) as Update;
  return Object.create(api, { updateScene: { value: updateScene, enumerable: true } });
}
