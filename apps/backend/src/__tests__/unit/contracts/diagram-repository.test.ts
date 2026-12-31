import { describe, it } from "node:test";
import crypto from "node:crypto";
import {
  diagramRepositoryContract,
  type DiagramRepositoryFixture,
} from "../../contracts/diagram-repository-contract";
import { InMemoryDiagramRepository } from "../../fakes/in-memory-diagram-repository";
import { InMemorySceneRepository } from "../../fakes/in-memory-scene-repository";
import { InMemoryWorkspaceRepository } from "../../fakes/in-memory-workspace-repository";

function setup(): DiagramRepositoryFixture {
  const workspaces = new InMemoryWorkspaceRepository();
  const repo = new InMemoryDiagramRepository(new InMemorySceneRepository(), workspaces);
  return {
    repo,
    createUser: async () => crypto.randomUUID(),
    createWorkspace: async (ownerId) => (await workspaces.create({ name: "W", ownerId })).id,
    createFolder: async () => crypto.randomUUID(),
    addWorkspaceMember: (workspaceId, userId, role) =>
      workspaces.addMember(workspaceId, userId, role),
    addDiagramMember: async (diagramId, userId, role) => {
      repo.members.push({ diagramId, userId, role });
    },
    addTag: async (diagramId, ownerId, name) => {
      const known = (await repo.tags.list(ownerId)).find((t) => t.name === name);
      const tag = known ?? (await repo.tags.create(ownerId, name, "#000000"));
      await repo.tags.assignToDiagram(diagramId, tag.id);
    },
  };
}

describe("InMemoryDiagramRepository contract", () => {
  for (const { name, run } of diagramRepositoryContract) {
    it(name, () => run(setup()));
  }
});
