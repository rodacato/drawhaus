import { shareApi } from "@/api/share";

type ShareLinkSummary = {
  token: string;
  role: string;
  expiresAt?: string | null;
  isMine: boolean;
};

export function shareUrlFor(token: string): string {
  return `${globalThis.location.origin}/share/${token}`;
}

/** One of another person is not reused: it stops working when they leave the workspace. */
export function findPermanentLink<Link extends ShareLinkSummary>(
  links: readonly Link[],
  role: string,
): Link | undefined {
  return links.find((link) => link.isMine && link.role === role && !link.expiresAt);
}

export async function createShareLink(
  diagramId: string,
  role: string,
  expiresInHours?: number,
): Promise<string> {
  const created = await shareApi.create(diagramId, role, expiresInHours);
  const token = created.shareLink?.token;
  if (!token) throw new Error("The server returned no share token");
  return token;
}

/** Whoever pastes it expects it to last, so a link that will expire is not reused. */
export async function findOrCreateEmbedCode(diagramId: string): Promise<string> {
  const { links = [] } = (await shareApi.list(diagramId)) as { links?: ShareLinkSummary[] };
  const token =
    findPermanentLink(links, "viewer")?.token ?? (await createShareLink(diagramId, "viewer"));
  const embedUrl = `${globalThis.location.origin}/embed/${token}`;
  return `<iframe src="${embedUrl}" width="100%" height="400" style="border:none;border-radius:8px;" loading="lazy"></iframe>`;
}
