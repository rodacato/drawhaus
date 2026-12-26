import type { Canvas } from "@napi-rs/canvas";
import { installDom, loadFontsFor } from "./dom.js";
import { limitMemory } from "./guard.js";
import { READY, type PaintReply, type PaintRequest } from "./protocol.js";

const MAX_MEMORY = 512 * 1024 * 1024;

limitMemory(MAX_MEMORY);
installDom();
const { exportScene, restoreElements } = await import("./exporter.js");

type Stored = Parameters<typeof restoreElements>[0];
type Exported = Parameters<typeof exportScene>[0]["data"]["elements"];

process.on("message", async (request: PaintRequest) => {
  process.send!(await reply(request));
});
// The server ended, or it does not need this any more.
process.on("disconnect", () => process.exit());
process.send!(READY);

async function reply({ board, maxSize }: PaintRequest): Promise<PaintReply> {
  try {
    const elements = JSON.parse(board) as unknown[];
    loadFontsFor(elements);
    const canvas = await exportScene({
      type: "canvas",
      data: {
        elements: restoreElements(elements as Stored, null) as Exported,
        appState: { viewBackgroundColor: "#ffffff" },
        files: null,
      },
      config: { maxWidthOrHeight: maxSize },
    });
    return { png: (canvas as unknown as Canvas).toBuffer("image/png") };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}
