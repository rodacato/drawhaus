import { it } from "node:test";
import assert from "node:assert/strict";
import { createRepositories, createServices, createUseCases } from "../../composition";
import { createUser } from "./fixtures";
import { useTestDatabase } from "./test-database";

useTestDatabase();

it("a diagram created in any way without a workspace shows in the personal one of its owner", async () => {
  const repos = createRepositories();
  const services = createServices(repos);
  Object.assign(services.tokenRefresher, { getValidAccessToken: async () => "token" });
  Object.assign(services.driveService, { downloadFile: async () => '{"elements":[]}' });
  const useCases = createUseCases(repos, services);
  const userId = await createUser();
  const template = await repos.templateRepo.create({
    creatorId: userId,
    title: "Template",
    description: "",
    category: "general",
    elements: [],
    appState: {},
  });

  const blank = await useCases.createDiagram.execute({ ownerId: userId, title: "Blank" });
  await useCases.duplicateDiagram.execute(blank.id, userId);
  await useCases.useTemplate.execute({ templateId: template.id, userId });
  await useCases.importFromDrive.execute(userId, { fileId: "file-1", fileName: "Drive" });

  const personal = await repos.workspaceRepo.findPersonal(userId);
  const listed = await useCases.listDiagrams.execute(userId, undefined, personal!.id);
  assert.deepEqual(
    new Set(listed.map((d) => d.title)),
    new Set(["Blank", "Blank (copy)", "Drive", "Template"]),
  );
});
