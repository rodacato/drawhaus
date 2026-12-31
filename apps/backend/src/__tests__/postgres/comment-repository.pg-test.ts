import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PgCommentRepository } from "../../infrastructure/persistence/pg-comment-repository";
import { PgDiagramRepository } from "../../infrastructure/persistence/pg-diagram-repository";
import { createUser } from "./fixtures";
import { useTestDatabase } from "./test-database";

useTestDatabase();

const comments = new PgCommentRepository();
const diagrams = new PgDiagramRepository();

describe("PgCommentRepository.addReply", () => {
  it("keeps which agent wrote a reply, and none when a person did", async () => {
    const authorId = await createUser("Ana");
    const { id: diagramId } = await diagrams.create({ title: "D", ownerId: authorId });
    const { id: threadId } = await comments.createThread({
      diagramId,
      elementId: "api",
      authorId,
      body: "Why?",
    });

    const added = await comments.addReply({ threadId, authorId, body: "So", agentName: "Claude" });
    await comments.addReply({ threadId, authorId, body: "Ok" });

    assert.equal(added.agentName, "Claude");
    assert.equal(added.authorName, "Ana");
    const [thread] = await comments.findByDiagram(diagramId);
    assert.deepEqual(
      thread.replies.map(({ body, agentName }) => [body, agentName]),
      [
        ["So", "Claude"],
        ["Ok", null],
      ],
    );
  });
});

describe("PgCommentRepository.countWaiting", () => {
  it("says who each open thread waits for, from its last message", async () => {
    const ana = await createUser("Ana");
    const ben = await createUser("Ben");
    const { id: diagramId } = await diagrams.create({ title: "D", ownerId: ana });
    const { id: quiet } = await diagrams.create({ title: "Quiet", ownerId: ana });
    const ask = async (authorId: string) =>
      (await comments.createThread({ diagramId, elementId: "api", authorId, body: "Why?" })).id;
    await ask(ana);
    await ask(ben);
    const answered = await ask(ana);
    await comments.addReply({ threadId: answered, authorId: ana, body: "So", agentName: "Claude" });
    const again = await ask(ana);
    await comments.addReply({ threadId: again, authorId: ana, body: "So", agentName: "Claude" });
    await comments.addReply({ threadId: again, authorId: ana, body: "And then?" });
    await comments.resolveThread(await ask(ben), ana);

    const forAna = await comments.countWaiting([diagramId, quiet], ana);
    const forBen = await comments.countWaiting([diagramId], ben);

    assert.deepEqual([...forAna], [[diagramId, { person: 2, agent: 2 }]]);
    assert.deepEqual(forBen.get(diagramId), { person: 3, agent: 1 });
    assert.equal((await comments.countWaiting([], ana)).size, 0);
  });
});
