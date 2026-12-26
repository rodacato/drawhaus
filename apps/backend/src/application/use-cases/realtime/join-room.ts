import type { SessionRepository, AuthUser } from "../../../domain/ports/session-repository";
import type { DiagramRepository } from "../../../domain/ports/diagram-repository";
import type { SceneRepository } from "../../../domain/ports/scene-repository";
import type { DiagramRole } from "../../../domain/entities/diagram";
import type { Scene } from "../../../domain/entities/scene";
import { UnauthorizedError } from "../../../domain/errors";
import { requireAccess } from "../../helpers/require-access";

export class JoinRoomUseCase {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly diagrams: DiagramRepository,
    private readonly scenes: SceneRepository,
  ) {}

  async execute(
    sessionToken: string | null,
    roomId: string,
  ): Promise<{
    user: AuthUser;
    role: DiagramRole;
    title: string;
    scenes: Scene[];
    elements: unknown[];
    appState: Record<string, unknown>;
  }> {
    if (!sessionToken) throw new UnauthorizedError();
    const user = await this.sessions.findUserByToken(sessionToken);
    if (!user) throw new UnauthorizedError();

    const role = requireAccess(await this.diagrams.findAccessRole(roomId, user.id));

    const diagram = await this.diagrams.findById(roomId);
    let scenes = await this.scenes.findByDiagram(roomId);

    // Lazy migration: create default scene from diagram data
    if (scenes.length === 0) {
      const scene = await this.scenes.create({
        diagramId: roomId,
        name: "Scene 1",
        sortOrder: 0,
        elements: diagram?.elements ?? [],
        appState: diagram?.appState ?? {},
      });
      scenes = [scene];
    }

    const firstScene = scenes[0];
    return {
      user,
      role,
      title: diagram?.title ?? "",
      scenes,
      elements: firstScene.elements,
      appState: firstScene.appState,
    };
  }
}
