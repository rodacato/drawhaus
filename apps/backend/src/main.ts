import { MAX_PAYLOAD_BYTES } from "./infrastructure/payload-limit";
import * as Sentry from "@sentry/node";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import path from "node:path";
import { createServer } from "node:http";
import {
  authLimiter,
  createBoardLimits,
  filesLimiter,
  generalLimiter,
  healthLimiter,
} from "./infrastructure/http/middleware/rate-limit";
import { configureTrustProxy } from "./infrastructure/http/trust-proxy";
import { createMaintenanceGate } from "./infrastructure/http/middleware/maintenance";
import { createSetupLock } from "./infrastructure/http/middleware/setup-lock";
import { config } from "./infrastructure/config";
import { runMigrations, pool } from "./infrastructure/db";
import { logger } from "./infrastructure/logger";
import { redirectUriProblem } from "./infrastructure/own-redirect-uri";
import { requestId } from "./infrastructure/http/middleware/request-id";
import { errorHandler } from "./infrastructure/http/middleware/error-handler";
import { requestLogger } from "./infrastructure/http/middleware/request-logger";
import { asyncPublicRoute } from "./infrastructure/http/middleware/async-handler";
import { withoutLinkTokens } from "@drawhaus/helpers";
import { registerMetrics } from "./infrastructure/metrics";

// --- Sentry (must be configured before other imports) ---
if (config.sentryDsn) {
  Sentry.init({
    dsn: config.sentryDsn,
    environment: config.sentryEnvironment,
    tracesSampleRate: config.sentryTracesSampleRate,
    release: config.sentryRelease,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: {
        request: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
        response: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
      },
      httpBodies: [],
      urlQueryParams: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
      genAI: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      graphQL: { document: false, variables: false },
    },
    beforeSend(event) {
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
      }
      return withoutLinkTokens(event);
    },
    beforeSendSpan: withoutLinkTokens,
  });
}

// --- HTTP Routes ---
import { createAuthRoutes } from "./infrastructure/http/routes/auth.routes";
import { createBoardFileRoutes } from "./infrastructure/http/routes/board-file.routes";
import { createDiagramRoutes } from "./infrastructure/http/routes/diagram.routes";
import { createFolderRoutes } from "./infrastructure/http/routes/folder.routes";
import { createShareRoutes } from "./infrastructure/http/routes/share.routes";
import { createAdminRoutes } from "./infrastructure/http/routes/admin.routes";

import { createSnapshotRoutes } from "./infrastructure/http/routes/snapshot.routes";
import { createCommentRoutes } from "./infrastructure/http/routes/comment.routes";
import { createTrashRoutes } from "./infrastructure/http/routes/trash.routes";
import { createLibraryRoutes } from "./infrastructure/http/routes/library.routes";
import { createTagRoutes } from "./infrastructure/http/routes/tag.routes";
import { createDriveRoutes } from "./infrastructure/http/routes/drive.routes";
import { createWorkspaceRoutes } from "./infrastructure/http/routes/workspace.routes";
import { createTemplateRoutes } from "./infrastructure/http/routes/template.routes";
import { createSetupRoutes } from "./infrastructure/http/routes/setup.routes";
import { createApiKeyRoutes } from "./infrastructure/http/routes/api-key.routes";
import { createRequireAuth } from "./infrastructure/http/middleware/require-auth";

// --- Public API /v1/ ---
import { requireSdkHeader } from "./infrastructure/http/public-api/middleware/require-sdk-header";
import { createRequireApiKey } from "./infrastructure/http/public-api/middleware/require-api-key";
import { createLogApiRequest } from "./infrastructure/http/public-api/middleware/log-api-request";
import {
  apiIpRateLimiter,
  apiKeyRateLimiter,
} from "./infrastructure/http/public-api/middleware/api-rate-limit";
import { createV1DiagramRoutes } from "./infrastructure/http/public-api/v1-diagram.routes";
import { createV1WorkspaceRoutes } from "./infrastructure/http/public-api/v1-workspace.routes";
import { refuseReadOnlyKey } from "./infrastructure/http/public-api/middleware/refuse-read-only-key";
import { createV1DrawRoutes } from "./infrastructure/http/public-api/v1-draw.routes";
import { createMcpRoutes } from "./infrastructure/http/mcp/mcp.routes";
import { createV1HealthRoutes } from "./infrastructure/http/public-api/v1-health.routes";

// --- Socket ---
import { setupSocketServer } from "./infrastructure/socket";

// ============================================================
// Composition Root
// ============================================================

import { createCompositionRoot } from "./composition";

const { repos, services, useCases } = createCompositionRoot();

// Middleware
const requireAuth = createRequireAuth(useCases.getCurrentUser);
const maintenanceGate = createMaintenanceGate(useCases.checkMaintenance);

// ============================================================
// Express App
// ============================================================

export const app = express();
configureTrustProxy(app);

app.use(helmet());
app.use(requestId);
app.use(requestLogger);

// /metrics on the public hostname, token-gated and opt-in (METRICS_ENABLED).
// Mounted before setup-lock and rate limiting so scraping is never blocked.
registerMetrics(app);

app.use(cors({ origin: config.frontendUrl, credentials: true }));
app.use(express.json({ limit: MAX_PAYLOAD_BYTES }));

app.get("/health", healthLimiter, async (_req, res) => {
  let database = "ok";
  try {
    await pool.query("SELECT 1");
  } catch {
    database = "error";
  }
  const status = database === "ok" ? "ok" : "degraded";
  res.status(status === "ok" ? 200 : 503).json({
    status,
    version: config.appVersion,
    uptime: Math.floor(process.uptime()),
    database,
  });
});

app.get("/api/version", (_req, res) => {
  res.json({
    version: config.appVersion,
    commit: config.gitCommit,
    deployedAt: config.deployedAt,
  });
});

app.get(
  "/api/site/status",
  generalLimiter,
  asyncPublicRoute(async (_req, res) => {
    const settings = await useCases.getSettings.execute();
    res.json({ maintenanceMode: settings.maintenanceMode, instanceName: settings.instanceName });
  }),
);

// Setup lock (blocks all routes except whitelisted until setup is complete)
const setupLock = createSetupLock(repos.siteSettingsRepo);
app.use(setupLock.middleware);

// Rate limiting
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);
app.use("/api/auth/forgot-password", authLimiter);
app.use("/api/auth/reset-password", authLimiter);
// Before the general limit, which one board with many images would use up.
app.use(
  "/api/board-files",
  filesLimiter,
  maintenanceGate,
  createBoardFileRoutes({ get: useCases.getBoardFile, save: useCases.saveBoardFile }, requireAuth),
);
app.use("/api/diagrams", createBoardLimits(requireAuth));
app.use("/api", generalLimiter, maintenanceGate);

app.use(
  "/api/setup",
  createSetupRoutes(
    { getSettings: useCases.getSettings, updateSettings: useCases.updateSettings },
    repos.userRepo,
    requireAuth,
    setupLock.invalidate,
  ),
);
app.use(
  "/api/auth",
  createAuthRoutes(
    {
      register: useCases.register,
      login: useCases.login,
      logout: useCases.logout,
      getCurrentUser: useCases.getCurrentUser,
      updateProfile: useCases.updateProfile,
      changePassword: useCases.changePassword,
      acceptInvite: useCases.acceptInvite,
      forgotPassword: useCases.forgotPassword,
      resetPassword: useCases.resetPassword,
      deleteAccount: useCases.deleteAccount,
      googleAuth: useCases.googleAuth,
      githubAuth: useCases.githubAuth,
      unlinkOAuth: useCases.unlinkOAuth,
    },
    requireAuth,
  ),
);
app.use(
  "/api/diagrams",
  createDiagramRoutes(
    {
      create: useCases.createDiagram,
      get: useCases.getDiagram,
      list: useCases.listDiagrams,
      search: useCases.searchDiagrams,
      update: useCases.updateDiagram,
      saveScene: useCases.saveScene,
      updateThumbnail: useCases.updateThumbnail,
      delete: useCases.deleteDiagram,
      toggleStar: useCases.toggleStar,
      duplicate: useCases.duplicateDiagram,
      move: useCases.moveDiagram,
      transferOwnership: useCases.transferDiagramOwnership,
    },
    requireAuth,
    repos.tagRepo,
    repos.snapshotRepo,
  ),
);

app.use(
  "/api/diagrams/:diagramId/comments",
  createCommentRoutes(
    {
      list: useCases.listComments,
      create: useCases.createComment,
      reply: useCases.replyComment,
      resolve: useCases.resolveComment,
      delete: useCases.deleteComment,
      toggleLike: useCases.toggleLike,
    },
    requireAuth,
    services.realtimeNotifier,
  ),
);
app.use(
  "/api/diagrams/:diagramId/snapshots",
  createSnapshotRoutes(
    {
      create: useCases.createSnapshot,
      list: useCases.listSnapshots,
      get: useCases.getSnapshot,
      restore: useCases.restoreSnapshot,
      rename: useCases.renameSnapshot,
      delete: useCases.deleteSnapshot,
    },
    requireAuth,
    services.realtimeNotifier,
  ),
);
app.use(
  "/api/trash",
  createTrashRoutes(
    {
      list: useCases.listTrash,
      restore: useCases.restoreDiagram,
      deleteForever: useCases.deleteForever,
    },
    requireAuth,
  ),
);
app.use(
  "/api/library",
  createLibraryRoutes({ get: useCases.getLibrary, save: useCases.saveLibrary }, requireAuth),
);
app.use(
  "/api/tags",
  createTagRoutes(
    {
      create: useCases.createTag,
      list: useCases.listTags,
      delete: useCases.deleteTag,
      update: useCases.updateTag,
      assign: useCases.assignTag,
      unassign: useCases.unassignTag,
    },
    requireAuth,
  ),
);
app.use(
  "/api/folders",
  createFolderRoutes(
    {
      create: useCases.createFolder,
      list: useCases.listFolders,
      update: useCases.updateFolder,
      delete: useCases.deleteFolder,
    },
    requireAuth,
  ),
);
app.use(
  "/api/workspaces",
  createWorkspaceRoutes(
    {
      create: useCases.createWorkspace,
      list: useCases.listWorkspaces,
      get: useCases.getWorkspace,
      update: useCases.updateWorkspace,
      delete: useCases.deleteWorkspace,
      addMember: useCases.addWorkspaceMember,
      updateMemberRole: useCases.updateWorkspaceMemberRole,
      removeMember: useCases.removeWorkspaceMember,
      invite: useCases.inviteToWorkspace,
      acceptInvite: useCases.acceptWorkspaceInvite,
      resolveInvite: useCases.resolveWorkspaceInvite,
      ensurePersonal: useCases.ensurePersonalWorkspace,
      transferOwnership: useCases.transferWorkspaceOwnership,
    },
    requireAuth,
  ),
);
app.use(
  "/api/share",
  createShareRoutes(
    {
      createLink: useCases.createLink,
      resolveLink: useCases.resolveLink,
      listLinks: useCases.listLinks,
      deleteLink: useCases.deleteLink,
    },
    requireAuth,
  ),
);
app.use(
  "/api/admin",
  createAdminRoutes(
    {
      listUsers: useCases.listUsers,
      updateUser: useCases.adminUpdateUser,
      deleteUser: useCases.adminDeleteUser,
      getSettings: useCases.getSettings,
      updateSettings: useCases.updateSettings,
      getMetrics: useCases.getMetrics,
      inviteUser: useCases.inviteUser,
    },
    requireAuth,
    repos.invitationRepo,
    repos.integrationSecretsRepo
      ? {
          repo: repos.integrationSecretsRepo,
          configProvider: services.configProvider,
          audit: services.auditLogger,
        }
      : undefined,
    useCases.adminWebhooks,
  ),
);
app.use(
  "/api/templates",
  createTemplateRoutes(
    {
      create: useCases.createTemplate,
      get: useCases.getTemplate,
      list: useCases.listTemplates,
      update: useCases.updateTemplate,
      delete: useCases.deleteTemplate,
      use: useCases.useTemplate,
      transferOwnership: useCases.transferTemplateOwnership,
    },
    requireAuth,
  ),
);
app.use(
  "/api/drive",
  createDriveRoutes(
    {
      getDriveStatus: useCases.getDriveStatus,
      toggleDriveBackup: useCases.toggleDriveBackup,
      disconnectDrive: useCases.disconnectDrive,
      exportToDrive: useCases.exportToDrive,
      listDriveFiles: useCases.listDriveFiles,
      importFromDrive: useCases.importFromDrive,
    },
    services.tokenRefresher,
    requireAuth,
  ),
);
app.use(
  "/api/api-keys",
  createApiKeyRoutes(
    { create: useCases.createApiKey, list: useCases.listApiKeys, revoke: useCases.revokeApiKey },
    requireAuth,
  ),
);

// --- Public API /v1/ ---
app.use("/v1/health", healthLimiter, createV1HealthRoutes());
app.use("/v1/docs", express.static(path.resolve(__dirname, "../../docs/api")));

const requireApiKey = createRequireApiKey(useCases.validateApiKey);
const logApiRequest = createLogApiRequest(repos.apiKeyRepo);
app.use(
  "/v1",
  apiIpRateLimiter,
  maintenanceGate,
  requireSdkHeader,
  requireApiKey,
  apiKeyRateLimiter,
  logApiRequest,
  refuseReadOnlyKey,
);
app.use(
  "/v1/workspace",
  createV1WorkspaceRoutes({ overview: useCases.getWorkspaceOverview }, config.frontendUrl),
);
app.use(
  "/v1/diagrams",
  createV1DiagramRoutes(
    {
      create: useCases.createDiagram,
      get: useCases.getDiagram,
      image: useCases.getDiagramImage,
      list: useCases.listDiagrams,
      search: useCases.searchDiagrams,
      tags: useCases.listDiagramTags,
      update: useCases.updateDiagram,
      move: useCases.moveDiagram,
      waiting: useCases.countWaitingComments,
      delete: useCases.deleteDiagram,
    },
    config.frontendUrl,
  ),
);

app.use("/v1/draw", createV1DrawRoutes({ draw: useCases.drawDiagram }, config.frontendUrl));

// --- MCP ---
// Outside /v1, because MCP clients do not send X-Drawhaus-Client.
app.use(
  "/mcp",
  createMcpRoutes(
    {
      draw: useCases.drawDiagram,
      edit: useCases.editDiagram,
      get: useCases.getDiagram,
      image: useCases.getDiagramImage,
      list: useCases.listDiagrams,
      search: useCases.searchDiagrams,
      tags: useCases.listDiagramTags,
      folders: useCases.listFolders,
      overview: useCases.getWorkspaceOverview,
      waiting: useCases.countWaitingComments,
      openComments: useCases.listOpenComments,
      reply: useCases.replyComment,
    },
    {
      frontendUrl: config.frontendUrl,
      version: config.appVersion,
      notifier: services.realtimeNotifier,
    },
    [apiIpRateLimiter, maintenanceGate, requireApiKey, apiKeyRateLimiter, logApiRequest],
  ),
);

// --- Sentry error handler (must be after all routes) ---
if (config.sentryDsn) {
  // expressIntegration only auto-captures when Sentry.init runs before `import express`; here it does not.
  // eslint-disable-next-line sonarjs/deprecation
  Sentry.setupExpressErrorHandler(app);
}

app.use(errorHandler);

// ============================================================
// Start
// ============================================================

async function startServer(): Promise<void> {
  await runMigrations();

  // Connect shared Redis client and upgrade rate limiters
  const { getRedisClient, disconnectRedis } = await import("./infrastructure/redis-client");
  const redisClient = await getRedisClient();
  if (redisClient) {
    const { upgradeRateLimiters } = await import("./infrastructure/http/middleware/rate-limit");
    const { upgradeApiRateLimiter } =
      await import("./infrastructure/http/public-api/middleware/api-rate-limit");
    upgradeRateLimiters(redisClient);
    upgradeApiRateLimiter(redisClient);
  }

  for (const key of ["GOOGLE_REDIRECT_URI", "GH_REDIRECT_URI"] as const) {
    const value = await services.configProvider.get(key);
    // It keeps working: an older instance may not have API_HOST yet.
    if (value && redirectUriProblem(key, value)) {
      logger.warn(
        { key },
        "This redirect URI is not on a known host of this server. If you do not recognize it, clear it in the admin panel; if you do, set API_HOST",
      );
    }
  }

  const httpServer = createServer(app);
  const { startMaintenanceWatch, stopMaintenanceWatch } =
    await import("./infrastructure/services/maintenance-watch");
  await startMaintenanceWatch(services.maintenanceMode);
  const io = await setupSocketServer(httpServer, {
    authenticateSocket: useCases.authenticateSocket,
    maintenance: services.maintenanceMode,
    joinRoom: useCases.joinRoom,
    joinRoomGuest: useCases.joinRoomGuest,
    saveScene: useCases.saveScene,
    syncToDrive: useCases.syncToDrive,
    createComment: useCases.createComment,
    replyComment: useCases.replyComment,
    resolveComment: useCases.resolveComment,
    deleteComment: useCases.deleteComment,
    createSnapshot: useCases.createSnapshot,
  });
  services.realtimeNotifier.attach(io);

  // Start backup scheduler (cron-based, reads config from DB, no-op if disabled)
  const { startBackupScheduler, stopBackupScheduler } =
    await import("./infrastructure/services/backup-scheduler");
  await startBackupScheduler();

  const { startWebhookScheduler, stopWebhookScheduler } =
    await import("./infrastructure/services/webhook-scheduler");
  if (services.webhookDelivery) startWebhookScheduler(services.webhookDelivery);

  const { startTrashScheduler, stopTrashScheduler } =
    await import("./infrastructure/services/trash-scheduler");
  startTrashScheduler(useCases.purgeTrash);

  httpServer.listen(config.port, () => {
    logger.info({ port: config.port }, `Backend running on http://localhost:${config.port}`);
  });

  // Kamal stops the old container with Docker's default 10s before SIGKILL (proxy roles pass no -t).
  const SHUTDOWN_TIMEOUT_MS = 8_000;
  const { createShutdown, onShutdownSignals } = await import("./infrastructure/shutdown");
  const { finishBackgroundWork } = await import("./infrastructure/background-work");
  const { disconnectRedisAdapter } = await import("./infrastructure/socket/redis-adapter");
  onShutdownSignals(
    createShutdown({
      timeoutMs: SHUTDOWN_TIMEOUT_MS,
      logger,
      exit: (code) => process.exit(code),
      steps: [
        // io.close() also closes the HTTP server, waiting for in-flight requests.
        { name: "socket.io + http", run: () => io.close() },
        { name: "backup scheduler", run: stopBackupScheduler },
        { name: "maintenance watch", run: stopMaintenanceWatch },
        { name: "webhook scheduler", run: stopWebhookScheduler },
        { name: "trash scheduler", run: stopTrashScheduler },
        { name: "background work", run: finishBackgroundWork },
        { name: "postgres", run: () => pool.end() },
        { name: "redis", run: () => Promise.all([disconnectRedis(), disconnectRedisAdapter()]) },
      ],
    }),
  );
}

startServer().catch((error: unknown) => {
  logger.fatal({ err: error }, "Failed to start backend");
  process.exit(1);
});
