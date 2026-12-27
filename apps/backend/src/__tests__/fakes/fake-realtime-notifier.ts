import type {
  AccessRevoked,
  CommentChanged,
  RealtimeNotifier,
  RoleChanged,
  SceneMerged,
  SceneReplaced,
  SnapshotCreated,
  SnapshotRestored,
  TitleChanged,
} from "../../domain/ports/realtime-notifier";

export class FakeRealtimeNotifier implements RealtimeNotifier {
  readonly scenesReplaced: SceneReplaced[] = [];
  readonly scenesMerged: SceneMerged[] = [];
  readonly titlesChanged: TitleChanged[] = [];
  readonly snapshotsRestored: SnapshotRestored[] = [];
  readonly snapshotsCreated: SnapshotCreated[] = [];
  readonly commentsChanged: CommentChanged[] = [];
  readonly rolesChanged: RoleChanged[] = [];
  readonly accessesRevoked: AccessRevoked[] = [];

  /** `onAccessRevoked` lets a test look at the credential store at the moment of the revoke. */
  constructor(private readonly onAccessRevoked: (event: AccessRevoked) => void = () => {}) {}

  sceneReplaced(event: SceneReplaced): void {
    this.scenesReplaced.push(event);
  }

  sceneMerged(event: SceneMerged): void {
    this.scenesMerged.push(event);
  }

  titleChanged(event: TitleChanged): void {
    this.titlesChanged.push(event);
  }

  snapshotRestored(event: SnapshotRestored): void {
    this.snapshotsRestored.push(event);
  }

  snapshotCreated(event: SnapshotCreated): void {
    this.snapshotsCreated.push(event);
  }

  commentChanged(event: CommentChanged): void {
    this.commentsChanged.push(event);
  }

  roleChanged(event: RoleChanged): void {
    this.rolesChanged.push(event);
  }

  accessRevoked(event: AccessRevoked): void {
    this.onAccessRevoked(event);
    this.accessesRevoked.push(event);
  }
}
