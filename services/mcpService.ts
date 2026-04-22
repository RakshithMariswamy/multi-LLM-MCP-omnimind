/**
 * mcpService.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * MCP (Model Context Protocol) client implementation.
 *
 * Supports the JSON-RPC 2.0 transport over HTTP POST as specified in the
 * official MCP specification.  For servers that use SSE transport, an SSE
 * discovery endpoint is attempted first.
 *
 * Key operations:
 *  1. `discoverTools`    — Calls tools/list on an MCP server
 *  2. `callTool`         — Calls tools/call with a name + arguments payload
 *  3. `connectServer`    — Orchestrates discovery and updates store
 * ─────────────────────────────────────────────────────────────────────────────
 */

import type { MCPServer, MCPTool, MCPToolCallPayload, MCPToolCallResult } from "@/types";

const MCP_TIMEOUT_MS = 10_000;

interface JSONRPCRequest {
  jsonrpc: "2.0";
  id: string | number;
  method: string;
  params?: unknown;
}

interface JSONRPCResponse<T = unknown> {
  jsonrpc: "2.0";
  id: string | number;
  result?: T;
  error?: { code: number; message: string; data?: unknown };
}

let _rpcId = 1;
function nextId() { return _rpcId++; }

/**
 * Send a JSON-RPC request to an MCP server URL.
 *
 * All requests are routed through /api/mcp (the Next.js server-side proxy)
 * to avoid browser CORS restrictions when the MCP server is on a different
 * origin (e.g. a local network IP like 192.168.x.x or a different port).
 *
 * Throws on network failure, non-2xx HTTP, or JSON-RPC error.
 */
async function rpc<T>(url: string, method: string, params?: unknown): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MCP_TIMEOUT_MS);

  const payload: JSONRPCRequest = {
    jsonrpc: "2.0",
    id: nextId(),
    method,
    ...(params !== undefined ? { params } : {}),
  };

  let res: Response;
  try {
    // Always go through the server-side proxy to bypass CORS
    res = await fetch("/api/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ serverUrl: url, payload }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`MCP HTTP ${res.status} from ${url}: ${text.slice(0, 200)}`);
  }

  const json: JSONRPCResponse<T> = await res.json();

  if (json.error) {
    throw new Error(`MCP RPC error ${json.error.code}: ${json.error.message}`);
  }

  return json.result as T;
}

// ── MCP Initialization ────────────────────────────────────────────────────────

interface InitializeResult {
  protocolVersion?: string;
  capabilities?: Record<string, unknown>;
  serverInfo?: { name?: string; version?: string };
}

/**
 * Perform the MCP protocol handshake.
 * The spec requires client→server `initialize` before any other method.
 * Some servers (non-strict implementations) may return an error for `initialize`
 * but still serve `tools/list` — so we treat initialize errors as non-fatal
 * warnings and proceed to tools/list regardless.
 */
async function initializeSession(serverUrl: string): Promise<void> {
  try {
    await rpc<InitializeResult>(serverUrl, "initialize", {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      clientInfo: { name: "omnimind", version: "1.0.0" },
    });
  } catch (err) {
    // Non-fatal: log but continue — some servers skip the handshake requirement
    console.warn("[MCPService] initialize handshake failed (non-fatal):", err);
  }
}

// ── Tool Discovery ────────────────────────────────────────────────────────────

interface ToolsListResult {
  tools: Array<{
    name: string;
    description?: string;
    inputSchema: Record<string, unknown>;
  }>;
}

/**
 * Fetch the list of tools available from an MCP server.
 * Performs the MCP initialize handshake first (protocol requirement).
 * Throws with a descriptive message on any failure so the caller can surface it.
 */
export async function discoverTools(serverUrl: string): Promise<MCPTool[]> {
  // Step 1: MCP handshake — attempt it, but don't fail if the server skips it
  await initializeSession(serverUrl);

  // Step 2: List tools — this is the real test of connectivity
  const result = await rpc<ToolsListResult>(serverUrl, "tools/list");
  const tools = result.tools ?? [];
  return tools.map((t) => ({
    name: t.name,
    description: t.description ?? "",
    inputSchema: t.inputSchema ?? {},
  }));
}

// ── Tool Execution ────────────────────────────────────────────────────────────

/**
 * Call a specific tool on an MCP server.
 * Concurrent calls are handled independently — each is a separate HTTP request.
 */
export async function callTool(
  serverUrl: string,
  payload: MCPToolCallPayload
): Promise<MCPToolCallResult> {
  try {
    const result = await rpc<MCPToolCallResult>(
      serverUrl,
      payload.method,
      payload.params
    );
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Return a structured error so the AI can reason about the failure
    return {
      content: [{ type: "text", text: `Tool call failed: ${message}` }],
      isError: true,
    };
  }
}

// ── Server Connection ─────────────────────────────────────────────────────────

/**
 * Connect to an MCP server: perform the MCP handshake, discover tools, and
 * return an updated MCPServer object.
 * The caller is responsible for persisting this to the store.
 */
export async function connectMCPServer(
  server: Pick<MCPServer, "id" | "url" | "name">
): Promise<MCPServer> {
  try {
    const tools = await discoverTools(server.url);
    return {
      ...server,
      tools,
      status: "connected",
      errorMessage: undefined,
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);

    // Produce a human-readable diagnosis
    let errorMessage = raw;
    if (raw.includes("handshake failed")) {
      errorMessage = `Handshake failed — check the server implements the MCP protocol. Detail: ${raw.replace("MCP handshake failed: ", "")}`;
    } else if (raw.includes("HTTP 404") || raw.includes("404")) {
      errorMessage = `404 Not Found — verify the endpoint path (e.g. /mcp). Got: ${server.url}`;
    } else if (raw.includes("HTTP 405") || raw.includes("405")) {
      errorMessage = `405 Method Not Allowed — server must accept HTTP POST at this URL.`;
    } else if (raw.includes("NetworkError") || raw.includes("Failed to fetch") || raw.includes("ECONNREFUSED")) {
      errorMessage = `Cannot reach server at ${server.url} — check it is running and reachable.`;
    } else if (raw.includes("tools/list")) {
      errorMessage = `Server connected but tools/list failed. The server may not have any tools registered. Detail: ${raw}`;
    }

    return {
      ...server,
      tools: [],
      status: "error",
      errorMessage,
    };
  }
}


// ── Tool → OpenAI function conversion ────────────────────────────────────────

import type { OpenAITool } from "@/types";

/** Convert MCP tool definitions to the OpenAI function-calling format */
export function mcpToolsToOpenAITools(mcpTools: MCPTool[]): OpenAITool[] {
  return mcpTools.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description,
      parameters: t.inputSchema,
    },
  }));
}

/** Find which MCP server owns a given tool name */
export function findServerForTool(
  servers: MCPServer[],
  toolName: string
): MCPServer | undefined {
  return servers.find((s) =>
    s.status === "connected" && s.tools.some((t) => t.name === toolName)
  );
}
