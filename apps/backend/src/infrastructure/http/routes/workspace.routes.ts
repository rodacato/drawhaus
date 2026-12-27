import { Router } from "express";
import { z } from "zod";
import { uuid } from "../../uuid";
import type { CreateWorkspaceUseCase } from "../../../application/use-cases/workspaces/create-workspace";
import type { ListWorkspacesUseCase } from "../../../application/use-cases/workspaces/list-workspaces";
import type { GetWorkspaceUseCase } from "../../../application/use-cases/workspaces/get-workspace";
import type { UpdateWorkspaceUseCase } from "../../../application/use-cases/workspaces/update-workspace";
import type { DeleteWorkspaceUseCase } from "../../../application/use-cases/workspaces/delete-workspace";
import type {
  AddWorkspaceMemberUseCase,
  UpdateWorkspaceMemberRoleUseCase,
  RemoveWorkspaceMemberUseCase,
} from "../../../application/use-cases/workspaces/manage-members";
import type { InviteToWorkspaceUseCase } from "../../../application/use-cases/workspaces/invite-to-workspace";
import type { AcceptWorkspaceInviteUseCase } from "../../../application/use-cases/workspaces/accept-workspace-invite";
import type { ResolveWorkspaceInviteUseCase } from "../../../application/use-cases/workspaces/resolve-workspace-invite";
import type { EnsurePersonalWorkspaceUseCase } from "../../../application/use-cases/workspaces/ensure-personal-workspace";
import type { TransferWorkspaceOwnershipUseCase } from "../../../application/use-cases/workspaces/transfer-ownership";
import { asyncRoute } from "../middleware/async-handler";
import { validate, validateParams } from "../middleware/validate";

const uuidParams = z.object({ id: uuid() });
const memberParams = z.object({ id: uuid(), userId: uuid() });

const graphemes = new Intl.Segmenter();

// One emoji can take many characters, so what counts is what a person sees.
const iconSchema = z
  .string()
  .trim()
  .max(200)
  .refine((icon) => [...graphemes.segment(icon)].length <= 10, "Use at most 10 characters");

const createSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional(),
  color: z.string().trim().max(20).optional(),
  icon: iconSchema.optional(),
});

const updateSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().max(500).optional(),
    color: z.string().trim().max(20).optional(),
    icon: iconSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field is required" });

const inviteSchema = z.object({
  email: z.string().trim().pipe(z.email()),
  role: z.enum(["admin", "editor", "viewer"]).optional().default("editor"),
});

const roleSchema = z.object({
  role: z.enum(["admin", "editor", "viewer"]),
});

export function createWorkspaceRoutes(
  useCases: {
    create: CreateWorkspaceUseCase;
    list: ListWorkspacesUseCase;
    get: GetWorkspaceUseCase;
    update: UpdateWorkspaceUseCase;
    delete: DeleteWorkspaceUseCase;
    addMember: AddWorkspaceMemberUseCase;
    updateMemberRole: UpdateWorkspaceMemberRoleUseCase;
    removeMember: RemoveWorkspaceMemberUseCase;
    invite: InviteToWorkspaceUseCase;
    acceptInvite: AcceptWorkspaceInviteUseCase;
    resolveInvite: ResolveWorkspaceInviteUseCase;
    ensurePersonal: EnsurePersonalWorkspaceUseCase;
    transferOwnership: TransferWorkspaceOwnershipUseCase;
  },
  requireAuth: ReturnType<typeof import("../middleware/require-auth").createRequireAuth>,
) {
  const router = Router();

  const acceptInviteSchema = z.object({ token: z.string().min(1) });

  // Public: accept workspace invite (needs auth but separate flow)
  router.post(
    "/accept-invite",
    requireAuth,
    validate(acceptInviteSchema),
    asyncRoute(async (req, res) => {
      const result = await useCases.acceptInvite.execute(req.body.token, req.authUser.id);
      return res.json({ workspace: result.workspace, role: result.role });
    }),
  );

  // Public: resolve invite token (check validity without accepting)
  router.get(
    "/invite/:token",
    asyncRoute(async (req, res) => {
      const result = await useCases.resolveInvite.execute(String(req.params.token));
      return res.json(result);
    }),
  );

  // All remaining routes require auth
  router.use(requireAuth);

  router.get(
    "/",
    asyncRoute(async (req, res) => {
      // Ensure personal workspace exists
      await useCases.ensurePersonal.execute(req.authUser.id);
      const workspaces = await useCases.list.execute(req.authUser.id);
      return res.json({ workspaces });
    }),
  );

  router.post(
    "/",
    validate(createSchema),
    asyncRoute(async (req, res) => {
      const workspace = await useCases.create.execute({
        userId: req.authUser.id,
        ...req.body,
      });
      return res.status(201).json({ workspace });
    }),
  );

  // Must be before /:id to avoid "owned-shared" being parsed as UUID
  router.get(
    "/owned-shared",
    asyncRoute(async (req, res) => {
      const { pool } = await import("../../db");
      const { rows } = await pool.query(
        `SELECT w.id, w.name FROM workspaces w
       WHERE w.owner_id = $1 AND w.is_personal = false
       AND (SELECT COUNT(*) FROM workspace_members wm WHERE wm.workspace_id = w.id) > 1`,
        [req.authUser.id],
      );
      return res.json({ workspaces: rows });
    }),
  );

  router.get(
    "/:id",
    validateParams(uuidParams),
    asyncRoute(async (req, res) => {
      const result = await useCases.get.execute(String(req.params.id), req.authUser.id);
      return res.json(result);
    }),
  );

  router.patch(
    "/:id",
    validateParams(uuidParams),
    validate(updateSchema),
    asyncRoute(async (req, res) => {
      const workspace = await useCases.update.execute(
        String(req.params.id),
        req.authUser.id,
        req.body,
      );
      return res.json({ workspace });
    }),
  );

  router.delete(
    "/:id",
    validateParams(uuidParams),
    asyncRoute(async (req, res) => {
      await useCases.delete.execute(String(req.params.id), req.authUser.id);
      return res.json({ success: true });
    }),
  );

  // Members
  router.post(
    "/:id/invite",
    validateParams(uuidParams),
    validate(inviteSchema),
    asyncRoute(async (req, res) => {
      const invitation = await useCases.invite.execute({
        workspaceId: String(req.params.id),
        actorId: req.authUser.id,
        actorName: req.authUser.name,
        email: req.body.email,
        role: req.body.role,
      });
      return res.status(201).json({ invitation });
    }),
  );

  router.patch(
    "/:id/members/:userId",
    validateParams(memberParams),
    validate(roleSchema),
    asyncRoute(async (req, res) => {
      await useCases.updateMemberRole.execute(
        String(req.params.id),
        req.authUser.id,
        String(req.params.userId),
        req.body.role,
      );
      return res.json({ success: true });
    }),
  );

  router.delete(
    "/:id/members/:userId",
    validateParams(memberParams),
    asyncRoute(async (req, res) => {
      await useCases.removeMember.execute(
        String(req.params.id),
        req.authUser.id,
        String(req.params.userId),
      );
      return res.json({ success: true });
    }),
  );

  // Transfer ownership
  const transferSchema = z.object({
    newOwnerId: uuid(),
    transferResources: z.boolean().optional(),
  });

  router.post(
    "/:id/transfer-ownership",
    validateParams(uuidParams),
    validate(transferSchema),
    asyncRoute(async (req, res) => {
      const result = await useCases.transferOwnership.execute(
        String(req.params.id),
        req.authUser.id,
        req.body.newOwnerId,
        req.body.transferResources,
      );
      return res.json({ success: true, ...result });
    }),
  );

  return router;
}
