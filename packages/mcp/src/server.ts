import express, { type Request, type Response } from "express";
import cors from "cors";
import crypto from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import type { UserProfile } from "@twiggy/shared";
import { TwiggyApiClient } from "./api-client.js";
import { createTwiggyMcpServer } from "./tools.js";

const API_URL = process.env.TWIGGY_API_URL ?? "http://localhost:3001";
const PORT = Number(process.env.MCP_PORT ?? 3002);

const app = express();
app.use(
  cors({
    origin: "*",
    exposedHeaders: ["Mcp-Session-Id"],
    allowedHeaders: ["Content-Type", "Authorization", "Mcp-Session-Id", "Last-Event-ID"],
  })
);
app.use(express.json());

interface SessionEntry {
  transport: StreamableHTTPServerTransport;
  userId: string;
  userEmail: string;
  createdAt: string;
}

const sessions = new Map<string, SessionEntry>();

function extractBearer(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  const q = req.query.token;
  if (typeof q === "string" && q.length > 0) return q;
  return null;
}

async function authenticate(req: Request, res: Response): Promise<{ api: TwiggyApiClient; user: UserProfile; token: string } | null> {
  const token = extractBearer(req);
  if (!token) {
    res
      .status(401)
      .setHeader("WWW-Authenticate", 'Bearer realm="twiggy-mcp"')
      .json({
        jsonrpc: "2.0",
        error: {
          code: -32001,
          message: "Unauthorized: Provide Authorization: Bearer <twiggy-token> header.",
        },
        id: null,
      });
    return null;
  }

  const api = new TwiggyApiClient(API_URL, token);
  try {
    const data = await api.get<{ user: UserProfile }>("/api/me");
    return { api, user: data.user, token };
  } catch {
    res
      .status(401)
      .setHeader("WWW-Authenticate", 'Bearer realm="twiggy-mcp", error="invalid_token"')
      .json({
        jsonrpc: "2.0",
        error: {
          code: -32001,
          message: "Invalid or expired Twiggy Bearer token.",
        },
        id: null,
      });
    return null;
  }
}

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    service: "twiggy-mcp-server",
    transport: "streamable-http",
    endpoint: "/mcp",
    activeSessions: sessions.size,
    apiUrl: API_URL,
  });
});

// OAuth Protected Resource discovery metadata (RFC 9728 style for MCP clients)
app.get("/.well-known/oauth-protected-resource", (_req, res) => {
  res.json({
    resource: `http://localhost:${PORT}/mcp`,
    bearer_methods_supported: ["header"],
    resource_documentation: `${API_URL}/api/auth/demo-accounts`,
  });
});

// Streamable HTTP MCP Endpoint (POST)
app.post("/mcp", async (req: Request, res: Response) => {
  const auth = await authenticate(req, res);
  if (!auth) return;

  const sessionId = req.headers["mcp-session-id"] as string | undefined;

  if (sessionId && sessions.has(sessionId)) {
    const existing = sessions.get(sessionId)!;
    // Per-user isolation: block cross-user session hijacking!
    if (existing.userId !== auth.user.id) {
      res.status(403).json({
        jsonrpc: "2.0",
        error: { code: -32003, message: "Forbidden: MCP session belongs to another user." },
        id: null,
      });
      return;
    }
    await existing.transport.handleRequest(req, res, req.body);
    return;
  }

  if (!sessionId && isInitializeRequest(req.body)) {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => crypto.randomUUID(),
      onsessioninitialized: (sid) => {
        sessions.set(sid, {
          transport,
          userId: auth.user.id,
          userEmail: auth.user.email,
          createdAt: new Date().toISOString(),
        });
        console.log(`[Twiggy MCP] Session initialized: ${sid} (user: ${auth.user.email})`);
      },
    });

    transport.onclose = () => {
      if (transport.sessionId) {
        sessions.delete(transport.sessionId);
        console.log(`[Twiggy MCP] Session closed: ${transport.sessionId}`);
      }
    };

    const mcpServer = createTwiggyMcpServer(auth.api, auth.user);
    await mcpServer.connect(transport);
    await transport.handleRequest(req, res, req.body);
    return;
  }

  res.status(400).json({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Bad Request: Missing valid Mcp-Session-Id or initialize request." },
    id: null,
  });
});

// Streamable HTTP SSE channel (GET)
app.get("/mcp", async (req: Request, res: Response) => {
  const auth = await authenticate(req, res);
  if (!auth) return;

  const sessionId = req.headers["mcp-session-id"] as string | undefined;
  if (!sessionId || !sessions.has(sessionId)) {
    res.status(400).json({ error: "Missing or invalid Mcp-Session-Id header." });
    return;
  }
  const existing = sessions.get(sessionId)!;
  if (existing.userId !== auth.user.id) {
    res.status(403).json({ error: "Forbidden: session belongs to another user." });
    return;
  }
  await existing.transport.handleRequest(req, res);
});

// Streamable HTTP Session close (DELETE)
app.delete("/mcp", async (req: Request, res: Response) => {
  const auth = await authenticate(req, res);
  if (!auth) return;

  const sessionId = req.headers["mcp-session-id"] as string | undefined;
  if (!sessionId || !sessions.has(sessionId)) {
    res.status(404).json({ error: "Session not found." });
    return;
  }
  const existing = sessions.get(sessionId)!;
  if (existing.userId !== auth.user.id) {
    res.status(403).json({ error: "Forbidden: session belongs to another user." });
    return;
  }
  await existing.transport.handleRequest(req, res);
});

app.listen(PORT, () => {
  console.log(`[Twiggy MCP Server] Streamable HTTP listening on http://localhost:${PORT}/mcp`);
  console.log(`[Twiggy MCP Server] Proxying to Commerce API: ${API_URL}`);
});
