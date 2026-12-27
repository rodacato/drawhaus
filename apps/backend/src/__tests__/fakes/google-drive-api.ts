import { mock } from "node:test";

type FetchInit = Parameters<typeof fetch>[1];

type StoredFile = {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  content?: string;
};

const FOLDER_MIME = "application/vnd.google-apps.folder";
const NOT_FOUND = () => new Response("File not found", { status: 404 });

/** The part of Google Drive that the app calls, behind fetch: an id it does not have answers 404. */
export class FakeGoogleDriveApi {
  files = new Map<string, StoredFile>();

  install(): void {
    mock.method(globalThis, "fetch", async (input: unknown, init?: FetchInit) =>
      this.answer(new URL(String(input)), init),
    );
  }

  addFolder(id: string, name: string, parent = "root"): void {
    this.files.set(id, { id, name, mimeType: FOLDER_MIME, parents: [parent] });
  }

  addFile(id: string, name: string, parent = "root"): void {
    this.files.set(id, { id, name, mimeType: "application/json", parents: [parent] });
  }

  private has(id: string): boolean {
    return id === "root" || this.files.has(id);
  }

  private answer(url: URL, init?: FetchInit): Response {
    if (url.pathname.startsWith("/upload/")) return this.upload(url, init);
    if (init?.method === "POST") return this.create(JSON.parse(String(init.body)));
    return this.search(url.searchParams.get("q") ?? "");
  }

  private search(q: string): Response {
    const parent = /'([^']+)' in parents/.exec(q)?.[1];
    const name = /name='([^']+)'/.exec(q)?.[1];
    if (parent && !this.has(parent)) return NOT_FOUND();
    const files = [...this.files.values()].filter(
      (f) => (!parent || f.parents.includes(parent)) && (!name || f.name === name),
    );
    return Response.json({ files });
  }

  private create(data: Omit<StoredFile, "id" | "parents"> & { parents?: string[] }): Response {
    const parents = data.parents ?? ["root"];
    if (!parents.every((id) => this.has(id))) return NOT_FOUND();
    const file = { ...data, parents, id: `created-${this.files.size + 1}` };
    this.files.set(file.id, file);
    return Response.json(file);
  }

  private upload(url: URL, init?: FetchInit): Response {
    const [, , metadata, , , content] = String(init?.body).split(/\r\n(?:\r\n)?/);
    if (init?.method !== "PATCH") return this.create({ ...JSON.parse(metadata), content });
    const file = this.files.get(url.pathname.split("/").at(-1) ?? "");
    if (!file) return NOT_FOUND();
    file.content = content;
    return Response.json(file);
  }
}
