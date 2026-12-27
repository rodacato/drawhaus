import type { TemplateRepository } from "../../../domain/ports/template-repository";
import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import { findReadableTemplate } from "../../helpers/find-readable-template";
import type { CreateDiagramUseCase } from "../diagrams/create-diagram";

export class UseTemplateUseCase {
  constructor(
    private readonly templates: TemplateRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly create: CreateDiagramUseCase,
  ) {}

  async execute(input: {
    templateId: string;
    userId: string;
    title?: string;
    workspaceId?: string | null;
    folderId?: string | null;
  }) {
    const template = await findReadableTemplate(
      { templates: this.templates, workspaces: this.workspaces },
      input.templateId,
      input.userId,
    );

    const diagram = await this.create.execute({
      ownerId: input.userId,
      title: input.title ?? template.title,
      workspaceId: input.workspaceId,
      folderId: input.folderId,
      elements: template.elements,
      appState: template.appState,
    });

    // Fire and forget — don't block diagram creation
    this.templates.incrementUsageCount(input.templateId).catch(() => {});

    return diagram;
  }
}
