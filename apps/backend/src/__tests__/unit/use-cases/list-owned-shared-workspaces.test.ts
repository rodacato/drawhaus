import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ListOwnedSharedWorkspacesUseCase } from "../../../application/use-cases/workspaces/list-owned-shared-workspaces";
import { InMemoryWorkspaceRepository } from "../../fakes/in-memory-workspace-repository";

describe("ListOwnedSharedWorkspacesUseCase", () => {
  it("returns owned non-personal workspaces that have another member", async () => {
    const workspaces = new InMemoryWorkspaceRepository();
    const useCase = new ListOwnedSharedWorkspacesUseCase(workspaces);

    const shared = await workspaces.create({ name: "Team", ownerId: "owner-1" });
    await workspaces.addMember(shared.id, "member-1", "editor");
    await workspaces.create({ name: "Solo", ownerId: "owner-1" });
    const personal = await workspaces.create({
      name: "Personal",
      ownerId: "owner-1",
      isPersonal: true,
    });
    await workspaces.addMember(personal.id, "member-1", "viewer");

    const result = await useCase.execute("owner-1");

    assert.deepEqual(
      result.map((w) => w.id),
      [shared.id],
    );
  });

  it("returns an empty list when the user owns no shared workspace", async () => {
    const workspaces = new InMemoryWorkspaceRepository();
    const useCase = new ListOwnedSharedWorkspacesUseCase(workspaces);
    const other = await workspaces.create({ name: "Theirs", ownerId: "owner-2" });
    await workspaces.addMember(other.id, "owner-1", "editor");

    assert.deepEqual(await useCase.execute("owner-1"), []);
  });
});
