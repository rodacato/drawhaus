// --- Auth ---
import { RegisterUseCase } from "../application/use-cases/auth/register";
import { LoginUseCase } from "../application/use-cases/auth/login";
import { LogoutUseCase } from "../application/use-cases/auth/logout";
import { GetCurrentUserUseCase } from "../application/use-cases/auth/get-current-user";
import { UpdateProfileUseCase } from "../application/use-cases/auth/update-profile";
import { ChangePasswordUseCase } from "../application/use-cases/auth/change-password";
import { AcceptInviteUseCase } from "../application/use-cases/auth/accept-invite";
import { ForgotPasswordUseCase } from "../application/use-cases/auth/forgot-password";
import { ResetPasswordUseCase } from "../application/use-cases/auth/reset-password";
import { DeleteAccountUseCase } from "../application/use-cases/auth/delete-account";
import { GoogleAuthUseCase } from "../application/use-cases/auth/google-auth";
import { GitHubAuthUseCase } from "../application/use-cases/auth/github-auth";
import { UnlinkOAuthUseCase } from "../application/use-cases/auth/unlink-oauth";

// --- Diagrams ---
import { CreateDiagramUseCase } from "../application/use-cases/diagrams/create-diagram";
import { GetDiagramUseCase } from "../application/use-cases/diagrams/get-diagram";
import { ListDiagramsUseCase } from "../application/use-cases/diagrams/list-diagrams";
import { SearchDiagramsUseCase } from "../application/use-cases/diagrams/search-diagrams";
import { DrawDiagramUseCase } from "../application/use-cases/diagrams/draw-diagram";
import { EditDiagramUseCase } from "../application/use-cases/diagrams/edit-diagram";
import { UpdateDiagramUseCase } from "../application/use-cases/diagrams/update-diagram";
import { DeleteDiagramUseCase } from "../application/use-cases/diagrams/delete-diagram";
import { GetBoardFileUseCase } from "../application/use-cases/board-files/get-board-file";
import { SaveBoardFileUseCase } from "../application/use-cases/board-files/save-board-file";
import { GetDiagramImageUseCase } from "../application/use-cases/diagrams/get-diagram-image";
import { UpdateThumbnailUseCase } from "../application/use-cases/diagrams/update-thumbnail";
import { ToggleStarUseCase } from "../application/use-cases/diagrams/toggle-star";
import { DuplicateDiagramUseCase } from "../application/use-cases/diagrams/duplicate-diagram";

// --- Workspaces ---
import { CreateWorkspaceUseCase } from "../application/use-cases/workspaces/create-workspace";
import { ListWorkspacesUseCase } from "../application/use-cases/workspaces/list-workspaces";
import { GetWorkspaceUseCase } from "../application/use-cases/workspaces/get-workspace";
import { UpdateWorkspaceUseCase } from "../application/use-cases/workspaces/update-workspace";
import { DeleteWorkspaceUseCase } from "../application/use-cases/workspaces/delete-workspace";
import {
  AddWorkspaceMemberUseCase,
  UpdateWorkspaceMemberRoleUseCase,
  RemoveWorkspaceMemberUseCase,
} from "../application/use-cases/workspaces/manage-members";
import { InviteToWorkspaceUseCase } from "../application/use-cases/workspaces/invite-to-workspace";
import { AcceptWorkspaceInviteUseCase } from "../application/use-cases/workspaces/accept-workspace-invite";
import { ResolveWorkspaceInviteUseCase } from "../application/use-cases/workspaces/resolve-workspace-invite";
import { EnsurePersonalWorkspaceUseCase } from "../application/use-cases/workspaces/ensure-personal-workspace";

// --- Folders ---
import { CreateFolderUseCase } from "../application/use-cases/folders/create-folder";
import { ListFoldersUseCase } from "../application/use-cases/folders/list-folders";
import { UpdateFolderUseCase } from "../application/use-cases/folders/update-folder";
import { DeleteFolderUseCase } from "../application/use-cases/folders/delete-folder";
import { MoveDiagramUseCase } from "../application/use-cases/folders/move-diagram";

// --- Share ---
import { CreateShareLinkUseCase } from "../application/use-cases/share/create-link";
import { ResolveLinkUseCase } from "../application/use-cases/share/resolve-link";
import { ListLinksUseCase } from "../application/use-cases/share/list-links";
import { DeleteLinkUseCase } from "../application/use-cases/share/delete-link";

// --- Webhooks ---
import { ListWebhooksUseCase } from "../application/use-cases/webhooks/list-webhooks";
import { CreateWebhookUseCase } from "../application/use-cases/webhooks/create-webhook";
import { UpdateWebhookUseCase } from "../application/use-cases/webhooks/update-webhook";
import { DeleteWebhookUseCase } from "../application/use-cases/webhooks/delete-webhook";
import { RegenerateWebhookSecretUseCase } from "../application/use-cases/webhooks/regenerate-webhook-secret";
import { ListWebhookDeliveriesUseCase } from "../application/use-cases/webhooks/list-webhook-deliveries";
import { SendTestWebhookEventUseCase } from "../application/use-cases/webhooks/send-test-webhook-event";

// --- Admin ---
import { ListUsersUseCase } from "../application/use-cases/admin/list-users";
import { AdminUpdateUserUseCase } from "../application/use-cases/admin/update-user";
import { AdminDeleteUserUseCase } from "../application/use-cases/admin/delete-user";
import { GetSiteSettingsUseCase } from "../application/use-cases/admin/get-site-settings";
import { CheckMaintenanceUseCase } from "../application/use-cases/admin/check-maintenance";
import { UpdateSiteSettingsUseCase } from "../application/use-cases/admin/update-site-settings";
import { GetMetricsUseCase } from "../application/use-cases/admin/get-metrics";
import { InviteUserUseCase } from "../application/use-cases/admin/invite-user";

// --- Scenes ---
import { ListScenesUseCase } from "../application/use-cases/scenes/list-scenes";
import { GetSceneUseCase } from "../application/use-cases/scenes/get-scene";

// --- Tags ---
import { DeleteForeverUseCase } from "../application/use-cases/trash/delete-forever";
import { ListTrashUseCase } from "../application/use-cases/trash/list-trash";
import { PurgeTrashUseCase } from "../application/use-cases/trash/purge-trash";
import { RestoreDiagramUseCase } from "../application/use-cases/trash/restore-diagram";
import { GetLibraryUseCase } from "../application/use-cases/library/get-library";
import { SaveLibraryUseCase } from "../application/use-cases/library/save-library";
import { CreateTagUseCase } from "../application/use-cases/tags/create-tag";
import { ListTagsUseCase } from "../application/use-cases/tags/list-tags";
import { ListDiagramTagsUseCase } from "../application/use-cases/tags/list-diagram-tags";
import { DeleteTagUseCase } from "../application/use-cases/tags/delete-tag";
import { UpdateTagUseCase } from "../application/use-cases/tags/update-tag";
import { AssignTagUseCase } from "../application/use-cases/tags/assign-tag";
import { UnassignTagUseCase } from "../application/use-cases/tags/unassign-tag";

// --- Comments ---
import { ListCommentsUseCase } from "../application/use-cases/comments/list-comments";
import { ListOpenCommentsUseCase } from "../application/use-cases/comments/list-open-comments";
import { CountWaitingCommentsUseCase } from "../application/use-cases/comments/count-waiting-comments";
import { GetWorkspaceOverviewUseCase } from "../application/use-cases/workspaces/get-workspace-overview";
import { CreateCommentUseCase } from "../application/use-cases/comments/create-comment";
import { ReplyCommentUseCase } from "../application/use-cases/comments/reply-comment";
import { ResolveCommentUseCase } from "../application/use-cases/comments/resolve-comment";
import { DeleteCommentUseCase } from "../application/use-cases/comments/delete-comment";
import { ToggleLikeUseCase } from "../application/use-cases/comments/toggle-like";

// --- Realtime ---
import { AuthenticateSocketUseCase } from "../application/use-cases/realtime/authenticate-socket";
import { JoinRoomUseCase } from "../application/use-cases/realtime/join-room";
import { JoinRoomGuestUseCase } from "../application/use-cases/realtime/join-room-guest";
import { SaveSceneUseCase } from "../application/use-cases/realtime/save-scene";

// --- Drive ---
import { SyncToDriveUseCase } from "../application/use-cases/drive/sync-to-drive";
import { ExportToDriveUseCase } from "../application/use-cases/drive/export-to-drive";
import { GetDriveStatusUseCase } from "../application/use-cases/drive/get-drive-status";
import { ToggleDriveBackupUseCase } from "../application/use-cases/drive/toggle-drive-backup";
import { DisconnectDriveUseCase } from "../application/use-cases/drive/disconnect-drive";
import { ListDriveFilesUseCase } from "../application/use-cases/drive/list-drive-files";
import { ImportFromDriveUseCase } from "../application/use-cases/drive/import-from-drive";

// --- Templates ---
import { CreateTemplateUseCase } from "../application/use-cases/templates/create-template";
import { GetTemplateUseCase } from "../application/use-cases/templates/get-template";
import { ListTemplatesUseCase } from "../application/use-cases/templates/list-templates";
import { UpdateTemplateUseCase } from "../application/use-cases/templates/update-template";
import { DeleteTemplateUseCase } from "../application/use-cases/templates/delete-template";
import { UseTemplateUseCase } from "../application/use-cases/templates/use-template";

// --- Snapshots ---
import { CreateSnapshotUseCase } from "../application/use-cases/snapshots/create-snapshot";
import { ListSnapshotsUseCase } from "../application/use-cases/snapshots/list-snapshots";
import { RestoreSnapshotUseCase } from "../application/use-cases/snapshots/restore-snapshot";
import { RenameSnapshotUseCase } from "../application/use-cases/snapshots/rename-snapshot";
import { DeleteSnapshotUseCase } from "../application/use-cases/snapshots/delete-snapshot";
import { GetSnapshotUseCase } from "../application/use-cases/snapshots/get-snapshot";

// --- API Keys ---
import { CreateApiKeyUseCase } from "../application/use-cases/api-keys/create-api-key";
import { ListApiKeysUseCase } from "../application/use-cases/api-keys/list-api-keys";
import { RevokeApiKeyUseCase } from "../application/use-cases/api-keys/revoke-api-key";
import { ValidateApiKeyUseCase } from "../application/use-cases/api-keys/validate-api-key";

// --- Ownership Transfer ---
import { TransferWorkspaceOwnershipUseCase } from "../application/use-cases/workspaces/transfer-ownership";
import { TransferDiagramOwnershipUseCase } from "../application/use-cases/diagrams/transfer-ownership";
import { TransferTemplateOwnershipUseCase } from "../application/use-cases/templates/transfer-ownership";

import type { Repositories } from "./repositories";
import type { Services } from "./services";

export function createUseCases(repos: Repositories, services: Services) {
  // Auth
  const register = new RegisterUseCase(
    repos.userRepo,
    repos.sessionRepo,
    services.hasher,
    repos.siteSettingsRepo,
  );
  const login = new LoginUseCase(
    repos.userRepo,
    repos.sessionRepo,
    services.hasher,
    services.auditLogger,
  );
  const logout = new LogoutUseCase(repos.sessionRepo, services.realtimeNotifier);
  const getCurrentUser = new GetCurrentUserUseCase(repos.sessionRepo);
  const updateProfile = new UpdateProfileUseCase(repos.userRepo, repos.passwordResetRepo);
  const changePassword = new ChangePasswordUseCase(
    repos.userRepo,
    services.hasher,
    repos.sessionRepo,
    services.realtimeNotifier,
    repos.passwordResetRepo,
  );
  const acceptInvite = new AcceptInviteUseCase(
    repos.userRepo,
    repos.sessionRepo,
    repos.invitationRepo,
    services.hasher,
  );
  const forgotPassword = new ForgotPasswordUseCase(
    repos.userRepo,
    repos.passwordResetRepo,
    services.emailService,
  );
  const resetPassword = new ResetPasswordUseCase(
    repos.userRepo,
    repos.sessionRepo,
    repos.passwordResetRepo,
    services.hasher,
    services.realtimeNotifier,
  );
  const deleteAccount = new DeleteAccountUseCase(
    repos.userRepo,
    services.hasher,
    services.auditLogger,
    repos.workspaceRepo,
    services.realtimeNotifier,
    () => services.configProvider.invalidate(),
  );
  const googleAuth = new GoogleAuthUseCase(
    repos.userRepo,
    repos.sessionRepo,
    repos.oauthTokenRepo,
    repos.siteSettingsRepo,
    services.googleOAuthProvider,
    repos.driveBackupRepo,
  );
  const githubAuth = new GitHubAuthUseCase(
    repos.userRepo,
    repos.sessionRepo,
    repos.oauthTokenRepo,
    repos.siteSettingsRepo,
    services.githubOAuthProvider,
  );
  const unlinkOAuth = new UnlinkOAuthUseCase(
    repos.userRepo,
    repos.oauthTokenRepo,
    repos.driveBackupRepo,
  );

  // Diagrams
  const createDiagram = new CreateDiagramUseCase(
    repos.diagramRepo,
    repos.workspaceRepo,
    repos.folderRepo,
    services.webhookDispatcher,
    services.thumbnails,
  );
  const getDiagram = new GetDiagramUseCase(repos.diagramRepo, repos.sceneRepo);
  const getDiagramImage = new GetDiagramImageUseCase(getDiagram, services.boardPainter);
  const listDiagrams = new ListDiagramsUseCase(repos.diagramRepo);
  const searchDiagrams = new SearchDiagramsUseCase(repos.diagramRepo);
  const updateDiagram = new UpdateDiagramUseCase(
    repos.diagramRepo,
    repos.sceneRepo,
    services.realtimeNotifier,
    services.webhookDispatcher,
    services.recentEdits,
    services.thumbnails,
  );
  const deleteDiagram = new DeleteDiagramUseCase(
    repos.diagramRepo,
    repos.workspaceRepo,
    services.realtimeNotifier,
    services.webhookDispatcher,
  );
  const listTrash = new ListTrashUseCase(repos.diagramRepo);
  const restoreDiagram = new RestoreDiagramUseCase(
    repos.diagramRepo,
    repos.workspaceRepo,
    services.webhookDispatcher,
  );
  const deleteForever = new DeleteForeverUseCase(repos.diagramRepo, repos.workspaceRepo);
  const purgeTrash = new PurgeTrashUseCase(repos.diagramRepo);
  const updateThumbnail = new UpdateThumbnailUseCase(repos.diagramRepo);
  const toggleStar = new ToggleStarUseCase(repos.diagramRepo);
  const boardFileRepos = [repos.boardFileRepo, repos.diagramRepo, repos.shareRepo] as const;
  const getBoardFile = new GetBoardFileUseCase(...boardFileRepos);
  const saveBoardFile = new SaveBoardFileUseCase(...boardFileRepos);
  const duplicateDiagram = new DuplicateDiagramUseCase(
    repos.diagramRepo,
    repos.sceneRepo,
    repos.workspaceRepo,
    repos.folderRepo,
    repos.boardFileRepo,
    createDiagram,
  );

  // Workspaces
  const createWorkspace = new CreateWorkspaceUseCase(repos.workspaceRepo, repos.siteSettingsRepo);
  const listWorkspaces = new ListWorkspacesUseCase(repos.workspaceRepo);
  const getWorkspace = new GetWorkspaceUseCase(repos.workspaceRepo);
  const updateWorkspace = new UpdateWorkspaceUseCase(repos.workspaceRepo);
  const deleteWorkspace = new DeleteWorkspaceUseCase(
    repos.workspaceRepo,
    services.realtimeNotifier,
  );
  const addWorkspaceMember = new AddWorkspaceMemberUseCase(
    repos.workspaceRepo,
    repos.siteSettingsRepo,
    services.auditLogger,
  );
  const updateWorkspaceMemberRole = new UpdateWorkspaceMemberRoleUseCase(
    repos.workspaceRepo,
    services.realtimeNotifier,
  );
  const removeWorkspaceMember = new RemoveWorkspaceMemberUseCase(
    repos.workspaceRepo,
    services.realtimeNotifier,
  );
  const inviteToWorkspace = new InviteToWorkspaceUseCase(
    repos.workspaceRepo,
    repos.workspaceInvitationRepo,
    repos.siteSettingsRepo,
    services.emailService,
  );
  const acceptWorkspaceInvite = new AcceptWorkspaceInviteUseCase(
    repos.workspaceRepo,
    repos.workspaceInvitationRepo,
    repos.siteSettingsRepo,
  );
  const resolveWorkspaceInvite = new ResolveWorkspaceInviteUseCase(
    repos.workspaceRepo,
    repos.workspaceInvitationRepo,
  );
  const ensurePersonalWorkspace = new EnsurePersonalWorkspaceUseCase(repos.workspaceRepo);

  // Folders
  const createFolder = new CreateFolderUseCase(repos.folderRepo, repos.workspaceRepo);
  const getWorkspaceOverview = new GetWorkspaceOverviewUseCase(
    repos.workspaceRepo,
    repos.folderRepo,
    repos.diagramRepo,
    repos.commentRepo,
  );
  const listFolders = new ListFoldersUseCase(repos.folderRepo, repos.workspaceRepo);
  const updateFolder = new UpdateFolderUseCase(repos.folderRepo, repos.workspaceRepo);
  const deleteFolder = new DeleteFolderUseCase(repos.folderRepo, repos.workspaceRepo);
  const moveDiagram = new MoveDiagramUseCase(
    repos.diagramRepo,
    repos.folderRepo,
    repos.workspaceRepo,
    services.realtimeNotifier,
  );

  // Share
  const createLink = new CreateShareLinkUseCase(
    repos.shareRepo,
    repos.diagramRepo,
    services.webhookDispatcher,
  );
  const resolveLink = new ResolveLinkUseCase(repos.shareRepo, repos.diagramRepo, repos.sceneRepo);
  const listLinks = new ListLinksUseCase(repos.shareRepo, repos.diagramRepo);
  const deleteLink = new DeleteLinkUseCase(
    repos.shareRepo,
    repos.diagramRepo,
    services.realtimeNotifier,
  );

  // Admin
  const listUsers = new ListUsersUseCase(repos.userRepo);
  const adminUpdateUser = new AdminUpdateUserUseCase(
    repos.userRepo,
    repos.sessionRepo,
    services.auditLogger,
    services.realtimeNotifier,
  );
  const adminDeleteUser = new AdminDeleteUserUseCase(
    repos.userRepo,
    repos.sessionRepo,
    services.auditLogger,
    services.realtimeNotifier,
  );
  const getSettings = new GetSiteSettingsUseCase(repos.siteSettingsRepo);
  const checkMaintenance = new CheckMaintenanceUseCase(repos.siteSettingsRepo, repos.sessionRepo);
  const updateSettings = new UpdateSiteSettingsUseCase(
    repos.siteSettingsRepo,
    services.maintenanceMode,
  );
  const getMetrics = new GetMetricsUseCase(repos.metricsRepo);
  const inviteUser = new InviteUserUseCase(
    repos.userRepo,
    repos.invitationRepo,
    repos.siteSettingsRepo,
    services.emailService,
  );

  // Webhooks
  const webhookRepo = repos.webhookRepo;
  const adminWebhooks = webhookRepo
    ? {
        list: new ListWebhooksUseCase(webhookRepo),
        create: new CreateWebhookUseCase(webhookRepo),
        update: new UpdateWebhookUseCase(webhookRepo),
        remove: new DeleteWebhookUseCase(webhookRepo),
        regenerateSecret: new RegenerateWebhookSecretUseCase(webhookRepo),
        listDeliveries: new ListWebhookDeliveriesUseCase(webhookRepo),
        sendTest: new SendTestWebhookEventUseCase(webhookRepo, services.webhookSender),
      }
    : undefined;

  // Scenes
  const listScenes = new ListScenesUseCase(repos.sceneRepo, repos.diagramRepo);
  const getScene = new GetSceneUseCase(repos.sceneRepo, repos.diagramRepo);

  // Library
  const getLibrary = new GetLibraryUseCase(repos.libraryRepo);
  const saveLibrary = new SaveLibraryUseCase(repos.libraryRepo);

  // Tags
  const createTag = new CreateTagUseCase(repos.tagRepo);
  const listTags = new ListTagsUseCase(repos.tagRepo);
  const listDiagramTags = new ListDiagramTagsUseCase(repos.tagRepo);
  const deleteTag = new DeleteTagUseCase(repos.tagRepo);
  const updateTag = new UpdateTagUseCase(repos.tagRepo);
  const assignTag = new AssignTagUseCase(repos.tagRepo, repos.diagramRepo);
  const unassignTag = new UnassignTagUseCase(repos.tagRepo, repos.diagramRepo);

  // Comments
  const listComments = new ListCommentsUseCase(repos.commentRepo, repos.diagramRepo);
  const listOpenComments = new ListOpenCommentsUseCase(repos.commentRepo, repos.diagramRepo);
  const countWaitingComments = new CountWaitingCommentsUseCase(repos.commentRepo);
  const createComment = new CreateCommentUseCase(
    repos.commentRepo,
    repos.diagramRepo,
    repos.sceneRepo,
  );
  const replyComment = new ReplyCommentUseCase(repos.commentRepo, repos.diagramRepo);
  const resolveComment = new ResolveCommentUseCase(repos.commentRepo, repos.diagramRepo);
  const deleteComment = new DeleteCommentUseCase(repos.commentRepo, repos.diagramRepo);
  const toggleLike = new ToggleLikeUseCase(repos.commentRepo, repos.diagramRepo);

  // Realtime
  const authenticateSocket = new AuthenticateSocketUseCase(repos.sessionRepo, repos.shareRepo);
  const joinRoom = new JoinRoomUseCase(repos.sessionRepo, repos.diagramRepo, repos.sceneRepo);
  const joinRoomGuest = new JoinRoomGuestUseCase(
    repos.shareRepo,
    repos.diagramRepo,
    repos.sceneRepo,
  );
  const saveScene = new SaveSceneUseCase(
    repos.sceneRepo,
    repos.diagramRepo,
    repos.shareRepo,
    services.recentEdits,
    services.realtimeNotifier,
  );

  // Drive
  const syncToDrive = new SyncToDriveUseCase(
    services.driveService,
    repos.driveBackupRepo,
    services.tokenRefresher,
    repos.diagramRepo,
    repos.folderRepo,
  );
  const exportToDrive = new ExportToDriveUseCase(services.driveService, services.tokenRefresher);
  const getDriveStatus = new GetDriveStatusUseCase(repos.oauthTokenRepo, repos.driveBackupRepo);
  const toggleDriveBackup = new ToggleDriveBackupUseCase(
    repos.driveBackupRepo,
    repos.oauthTokenRepo,
  );
  const disconnectDrive = new DisconnectDriveUseCase(repos.driveBackupRepo, repos.oauthTokenRepo);
  const listDriveFiles = new ListDriveFilesUseCase(
    services.driveService,
    repos.driveBackupRepo,
    services.tokenRefresher,
  );
  const importFromDrive = new ImportFromDriveUseCase(
    services.driveService,
    createDiagram,
    services.tokenRefresher,
  );

  // Templates
  const createTemplate = new CreateTemplateUseCase(
    repos.templateRepo,
    repos.workspaceRepo,
    services.webhookDispatcher,
  );
  const getTemplate = new GetTemplateUseCase(repos.templateRepo, repos.workspaceRepo);
  const listTemplates = new ListTemplatesUseCase(repos.templateRepo, repos.workspaceRepo);
  const updateTemplate = new UpdateTemplateUseCase(repos.templateRepo, repos.workspaceRepo);
  const deleteTemplate = new DeleteTemplateUseCase(repos.templateRepo, repos.workspaceRepo);
  const useTemplate = new UseTemplateUseCase(
    repos.templateRepo,
    repos.workspaceRepo,
    createDiagram,
  );

  // Snapshots
  const createSnapshot = new CreateSnapshotUseCase(
    repos.snapshotRepo,
    repos.sceneRepo,
    repos.diagramRepo,
  );
  const drawDiagram = new DrawDiagramUseCase(
    services.diagramDrawer,
    repos.diagramRepo,
    repos.workspaceRepo,
    repos.folderRepo,
    createDiagram,
    updateDiagram,
    repos.snapshotRepo,
  );
  const editDiagram = new EditDiagramUseCase(
    services.diagramDrawer,
    repos.diagramRepo,
    repos.workspaceRepo,
    repos.folderRepo,
    updateDiagram,
    repos.snapshotRepo,
    services.recentEdits,
  );
  const listSnapshots = new ListSnapshotsUseCase(repos.snapshotRepo, repos.diagramRepo);
  const getSnapshot = new GetSnapshotUseCase(repos.snapshotRepo, repos.diagramRepo);
  const restoreSnapshot = new RestoreSnapshotUseCase(
    repos.snapshotRepo,
    repos.sceneRepo,
    repos.diagramRepo,
  );
  const renameSnapshot = new RenameSnapshotUseCase(repos.snapshotRepo, repos.diagramRepo);
  const deleteSnapshot = new DeleteSnapshotUseCase(repos.snapshotRepo, repos.diagramRepo);

  // API Keys
  const createApiKey = new CreateApiKeyUseCase(repos.apiKeyRepo, repos.workspaceRepo);
  const listApiKeys = new ListApiKeysUseCase(repos.apiKeyRepo);
  const revokeApiKey = new RevokeApiKeyUseCase(repos.apiKeyRepo);
  const validateApiKey = new ValidateApiKeyUseCase(repos.apiKeyRepo, repos.userRepo);

  // Ownership Transfer
  const transferWorkspaceOwnership = new TransferWorkspaceOwnershipUseCase(
    repos.workspaceRepo,
    services.auditLogger,
  );
  const transferDiagramOwnership = new TransferDiagramOwnershipUseCase(
    repos.diagramRepo,
    repos.workspaceRepo,
    repos.userRepo,
    services.auditLogger,
    services.realtimeNotifier,
  );
  const transferTemplateOwnership = new TransferTemplateOwnershipUseCase(
    repos.templateRepo,
    repos.workspaceRepo,
    services.auditLogger,
  );

  return {
    // auth
    register,
    login,
    logout,
    getCurrentUser,
    updateProfile,
    changePassword,
    acceptInvite,
    forgotPassword,
    resetPassword,
    deleteAccount,
    googleAuth,
    githubAuth,
    unlinkOAuth,
    // diagrams
    createDiagram,
    getDiagram,
    getDiagramImage,
    getBoardFile,
    saveBoardFile,
    listDiagrams,
    searchDiagrams,
    updateDiagram,
    drawDiagram,
    editDiagram,
    deleteDiagram,
    updateThumbnail,
    toggleStar,
    duplicateDiagram,
    // workspaces
    createWorkspace,
    listWorkspaces,
    getWorkspace,
    updateWorkspace,
    deleteWorkspace,
    addWorkspaceMember,
    updateWorkspaceMemberRole,
    removeWorkspaceMember,
    inviteToWorkspace,
    acceptWorkspaceInvite,
    resolveWorkspaceInvite,
    ensurePersonalWorkspace,
    // folders
    createFolder,
    getWorkspaceOverview,
    listFolders,
    updateFolder,
    deleteFolder,
    moveDiagram,
    // share
    createLink,
    resolveLink,
    listLinks,
    deleteLink,
    // admin
    listUsers,
    adminUpdateUser,
    adminDeleteUser,
    getSettings,
    checkMaintenance,
    updateSettings,
    getMetrics,
    inviteUser,
    // webhooks
    adminWebhooks,
    // scenes
    listScenes,
    getScene,
    // trash
    listTrash,
    restoreDiagram,
    deleteForever,
    purgeTrash,
    // library
    getLibrary,
    saveLibrary,
    // tags
    createTag,
    listTags,
    listDiagramTags,
    deleteTag,
    updateTag,
    assignTag,
    unassignTag,
    // comments
    listComments,
    listOpenComments,
    countWaitingComments,
    createComment,
    replyComment,
    resolveComment,
    deleteComment,
    toggleLike,
    // realtime
    authenticateSocket,
    joinRoom,
    joinRoomGuest,
    saveScene,
    // drive
    syncToDrive,
    exportToDrive,
    getDriveStatus,
    toggleDriveBackup,
    disconnectDrive,
    listDriveFiles,
    importFromDrive,
    // templates
    createTemplate,
    getTemplate,
    listTemplates,
    updateTemplate,
    deleteTemplate,
    useTemplate,
    // snapshots
    createSnapshot,
    listSnapshots,
    getSnapshot,
    restoreSnapshot,
    renameSnapshot,
    deleteSnapshot,
    // api keys
    createApiKey,
    listApiKeys,
    revokeApiKey,
    validateApiKey,
    // ownership transfer
    transferWorkspaceOwnership,
    transferDiagramOwnership,
    transferTemplateOwnership,
  };
}

export type UseCases = ReturnType<typeof createUseCases>;
