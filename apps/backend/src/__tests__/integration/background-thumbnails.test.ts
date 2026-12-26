import test, { beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import { CreateDiagramUseCase } from "../../application/use-cases/diagrams/create-diagram";
import { UpdateDiagramUseCase } from "../../application/use-cases/diagrams/update-diagram";
import { BusyError } from "../../domain/errors";
import type { BoardPainter } from "../../domain/ports/board-painter";
import { BackgroundThumbnails } from "../../infrastructure/services/background-thumbnails";
import { ExcalidrawBoardPainter } from "../../infrastructure/services/excalidraw-board-painter";
import { InMemoryDiagramRepository } from "../fakes/in-memory-diagram-repository";
import { InMemoryFolderRepository } from "../fakes/in-memory-folder-repository";
import { InMemoryWorkspaceRepository } from "../fakes/in-memory-workspace-repository";

const box = (width: number, more = {}) => [
  { id: "a", type: "rectangle", x: 0, y: 0, width, height: 100, ...more },
];

const DRAW = { drawThumbnail: true };

let diagrams: InMemoryDiagramRepository;
let thumbnails: BackgroundThumbnails;
let create: CreateDiagramUseCase;
let update: UpdateDiagramUseCase;

beforeEach(() => {
  diagrams = new InMemoryDiagramRepository();
  thumbnails = new BackgroundThumbnails(new ExcalidrawBoardPainter(), diagrams, diagrams.scenes);
  create = new CreateDiagramUseCase(
    diagrams,
    new InMemoryWorkspaceRepository(),
    new InMemoryFolderRepository(),
    undefined,
    thumbnails,
  );
  update = new UpdateDiagramUseCase(
    diagrams,
    diagrams.scenes,
    undefined,
    undefined,
    undefined,
    thumbnails,
  );
});

const thumbnailOf = async (id: string) => (await diagrams.findById(id))!.thumbnail;

describe("BackgroundThumbnails", () => {
  test("a new diagram gets a thumbnail, and an empty one does not", async () => {
    const drawn = await create.execute({ ownerId: "u1", elements: box(200) });
    const empty = await create.execute({ ownerId: "u1" });
    await thumbnails.idle();

    assert.match((await thumbnailOf(drawn.id))!, /^data:image\/png;base64,iVBOR/);
    assert.equal(await thumbnailOf(empty.id), null);
  });

  test("the last of several writes is the one on the thumbnail", async () => {
    const { id } = await create.execute({ ownerId: "u1", elements: box(200) });
    await update.execute(id, "u1", { elements: box(900) }, DRAW);
    await update.execute(id, "u1", { elements: box(500) }, DRAW);
    await thumbnails.idle();
    const afterAll = await thumbnailOf(id);

    const alone = await create.execute({ ownerId: "u1", elements: box(500) });
    await thumbnails.idle();
    assert.equal(afterAll, await thumbnailOf(alone.id));
  });

  test("a board that cannot be drawn keeps its write, and the next one is drawn", async () => {
    const huge = box(9e6, { height: 9e6, fillStyle: "hachure", backgroundColor: "#000000" });
    const bad = await create.execute({ ownerId: "u1", elements: huge });
    const good = await create.execute({ ownerId: "u1", elements: box(200) });
    await thumbnails.idle();

    assert.equal((await diagrams.findById(bad.id))!.elements.length, 1);
    assert.equal(await thumbnailOf(bad.id), null);
    assert.ok(await thumbnailOf(good.id));
  });

  test("a board that is cleared loses its thumbnail", async () => {
    const { id } = await create.execute({ ownerId: "u1", elements: box(200) });
    await thumbnails.idle();
    await update.execute(id, "u1", { elements: box(200, { isDeleted: true }) }, DRAW);
    await thumbnails.idle();

    assert.equal(await thumbnailOf(id), null);
  });

  test("leaves the thumbnail that a browser made", async () => {
    const { id } = await create.execute({ ownerId: "u1", elements: box(200) });
    await thumbnails.idle();
    await diagrams.updateThumbnail(id, "from the browser");

    await update.execute(id, "u1", { elements: box(500) });
    await thumbnails.idle();
    assert.equal(await thumbnailOf(id), "from the browser");

    const pasted = [...box(500), { id: "i", type: "image", x: 0, y: 0, width: 9, height: 9 }];
    await update.execute(id, "u1", { elements: pasted }, DRAW);
    await thumbnails.idle();
    assert.equal(await thumbnailOf(id), "from the browser");
  });

  test("takes turns between users, and tries again when the painter is busy", async () => {
    const drawn: number[] = [];
    let busy = true;
    const painter: BoardPainter = {
      paint: async ([el]) => {
        if (busy) {
          busy = false;
          throw new BusyError("Busy");
        }
        drawn.push((el as { width: number }).width);
        return Buffer.from("png");
      },
    };
    const queue = new BackgroundThumbnails(painter, diagrams, diagrams.scenes);
    for (const [width, ownerId] of [
      [1, "u1"],
      [2, "u1"],
      [3, "u1"],
      [4, "u2"],
    ] as const) {
      const { id } = await diagrams.create({ title: "D", ownerId, elements: box(width) });
      queue.refresh(id, ownerId);
    }
    await queue.idle();

    assert.deepEqual(
      [...drawn].sort((a, b) => a - b),
      [1, 2, 3, 4],
    );
    assert.ok(drawn.indexOf(4) < 2, `${drawn}`);
  });
});
