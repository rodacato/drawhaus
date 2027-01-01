import { shareApi } from "@/api/share";
import { isExpired } from "@/lib/format-utils";

type ShareLinkSummary = { token: string; role: string; expiresAt?: string | null };

export function shareUrlFor(token: string): string {
  return `${globalThis.location.origin}/share/${token}`;
}

export async function findOrCreateShareUrl(
  diagramId: string,
  role: "viewer" | "editor",
  { permanent = false } = {},
): Promise<string> {
  const { links } = (await shareApi.list(diagramId)) as { links?: ShareLinkSummary[] };
  const live = links?.find(
    (link) => link.role === role && (permanent ? !link.expiresAt : !isExpired(link.expiresAt)),
  );
  if (live) return shareUrlFor(live.token);

  const created = await shareApi.create(diagramId, role);
  const token = created.shareLink?.token;
  if (!token) throw new Error("The server returned no share token");
  return shareUrlFor(token);
}

/** Whoever pastes it expects it to last, so a link that will expire is not reused. */
export async function findOrCreateEmbedCode(diagramId: string): Promise<string> {
  const url = await findOrCreateShareUrl(diagramId, "viewer", { permanent: true });
  const embedUrl = url.replace("/share/", "/embed/");
  return `<iframe src="${embedUrl}" width="100%" height="400" style="border:none;border-radius:8px;" loading="lazy"></iframe>`;
}
