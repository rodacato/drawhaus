import { Router, type RequestHandler } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { asyncRoute } from "../middleware/async-handler";
import type { ApiKeyAuthedRequest } from "../public-api/middleware/require-api-key";
import { createMcpServer, type McpContext, type McpUseCases } from "./mcp-server";

function rpcError(message: string) {
  return { jsonrpc: "2.0", error: { code: -32600, message }, id: null };
}

/** MCP over HTTP without sessions: each request has its key, and nothing stays in memory. */
export function createMcpRoutes(
  useCases: McpUseCases,
  options: Pick<McpContext, "frontendUrl" | "version" | "notifier">,
  guards: RequestHandler[],
): Router {
  const router = Router();

  router.post(
    "/",
    ...guards,
    asyncRoute(async (req, res) => {
      // A batch would run many tools and count as one request for the rate limit. Without a parsed
      // body the SDK would read the request by itself, and accept one.
      if (typeof req.body !== "object" || req.body === null || Array.isArray(req.body)) {
        return res.status(400).json(rpcError("Send one JSON-RPC message as application/json"));
      }
      const { authUser, apiKeyWorkspaceId, apiKeyName, apiKeyReadOnly } =
        req as ApiKeyAuthedRequest;
      const server = createMcpServer(useCases, {
        ...options,
        userId: authUser.id,
        workspaceId: apiKeyWorkspaceId,
        agentName: apiKeyName,
        readOnly: apiKeyReadOnly,
      });
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      res.on("close", () => void server.close());
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    }),
  );

  router.all("/", (_req, res) => {
    res.set("Allow", "POST").status(405).json(rpcError("Method not allowed"));
  });

  return router;
}
