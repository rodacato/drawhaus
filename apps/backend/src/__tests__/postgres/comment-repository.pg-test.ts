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
