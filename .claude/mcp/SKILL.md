---
name: mcp
description: Model Context Protocol (MCP) integration in OmniMind — dynamic runtime server registration, JSON-RPC 2.0 handshake, CORS-bypass edge proxy, and agentic tool-call loop.
user-invocable: true
metadata:
  updated: 2026-04-16
  project: omnimind
  triggers: [hooks/useMCP.ts, services/mcpService.ts, app/api/mcp/route.ts, MCPSettings, JSON-RPC, connectServer, executeTool]
---

# MCP Server — Configuration & Protocol

OmniMind implements Model Context Protocol as a **dynamic runtime integration** —
there is no static config file. Servers are registered through the Settings UI
and connected on demand. Protocol: **JSON-RPC 2.0 over HTTP POST** with SSE fallback.

---

## Architecture Overview

```
User (MCPSettings UI)
  │  enters server URL
  ▼
hooks/useMCP.ts → connectServer(url)
  │
  ▼
services/mcpService.ts → connectMCPServer(url)
  │  ①  JSON-RPC  initialize   handshake
  │  ②  JSON-RPC  tools/list   discovery
  │
  ▼
store/memoryStore.ts
  │  mcpServers: MCPServer[]
  │  each entry: { id, url, name, status, tools[] }
  │
  ▼
services/aiService.ts → buildChatRequest()
       convertMCPToolToOpenAI(tool)
       tools[] injected into /chat/completions payload
```

---

## Flow Diagrams

### MCP Server Connection Flow

```mermaid
flowchart TD
    A([User opens Settings → MCP Servers]) --> B[Enter server URL]
    B --> C[Click Connect]
    C --> D["useMCP.connectServer(url)\nhooks/useMCP.ts"]
    D --> E["mcpService.connectMCPServer(url)\nservices/mcpService.ts"]

    E --> F["POST serverUrl\nJSON-RPC initialize\nprotocolVersion: 2024-11-05"]
    F --> G{MCP Server\nresponds?}

    G -- "200 OK\n{ serverInfo, capabilities }" --> H["POST serverUrl\nJSON-RPC tools/list"]
    G -- "Error / timeout" --> ERR["status = 'error'\nstore error message"]

    H --> I["Receive tools[]\n{ name, description, inputSchema }"]
    I --> J["convertMCPToolToOpenAI(tool)\nservices/mcpService.ts"]
    J --> K["Store in mcpServers[]\nstore/memoryStore.ts\nstatus = 'connected'"]
    K --> L([Tools available in next chat request])

    ERR --> M([Show error in MCPSettings UI])
```

### Agentic Tool-Call Loop

```mermaid
flowchart TD
    A([User sends message]) --> B["buildChatRequest()\nservices/aiService.ts"]
    B --> C["Inject tools[] from\nall connected MCP servers"]
    C --> D["POST /api/llm\nstreamChatCompletion()"]
    D --> E{LLM response\nhas tool_calls?}

    E -- No --> F([Stream response to user])

    E -- Yes --> G{"rounds < 5?"}
    G -- No\nmax rounds hit --> F

    G -- Yes --> H["pipelineStore.setStage('tools')\nhooks/useChat.ts"]
    H --> I["Promise.all — executeTool()\nhooks/useMCP.ts"]

    I --> J["Find MCP server\nthat owns the tool"]
    J --> K["POST /api/mcp\nCORS-bypass edge proxy\napp/api/mcp/route.ts"]
    K --> L["Forward JSON-RPC\ntools/call to MCP server\n10s timeout"]
    L --> M["Receive result\n{ content: [{ type, text }] }"]
    M --> N["Append tool message\nto conversation history"]
    N --> O["rounds++"]
    O --> D
```

### MCP Proxy Request Flow

```mermaid
flowchart LR
    Browser["Browser\nhooks/useMCP.ts"] -->|"POST /api/mcp\n{ serverUrl, payload }"| Proxy

    subgraph Proxy["Edge Proxy — app/api/mcp/route.ts"]
        P1[Parse serverUrl + payload] --> P2[Forward to MCP server\nAbortController 10s]
        P2 --> P3{Response\ncontent-type?}
        P3 -->|application/json| P4[Parse JSON directly]
        P3 -->|text/event-stream| P5[Collect SSE events\nreturn as JSON]
    end

    Proxy -->|JSON-RPC result| Browser
    Proxy -->|structured error + diagnostics| Browser

    P2 -->|ECONNREFUSED / 404 / 405 / timeout| Proxy
```

---

## Connection Lifecycle

### Step 1 — Initialize handshake

```typescript
POST <serverUrl>
Content-Type: application/json

{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "initialize",
  "params": {
    "protocolVersion": "2024-11-05",
    "capabilities": { "tools": {} },
    "clientInfo": { "name": "omnimind", "version": "1.0.0" }
  }
}
// Response: { serverInfo, capabilities, protocolVersion }
```

### Step 2 — Tool discovery

```typescript
POST <serverUrl>
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/list",
  "params": {}
}
// Response: { tools: [{ name, description, inputSchema }] }
```

### Step 3 — Tool conversion & storage

```typescript
// services/mcpService.ts → convertMCPToolToOpenAI(tool)
{
  type: "function",
  function: {
    name: tool.name,
    description: tool.description,
    parameters: tool.inputSchema   // JSON Schema — passed through as-is
  }
}
// Injected into every subsequent /chat/completions request as tools[]
```

---

## Tool Execution (Agentic Loop)

Called from `hooks/useMCP.ts → executeTool(toolName, args)` during the
tool-call loop in `hooks/useChat.ts` — maximum **5 rounds** per message.

```typescript
// Step 1 — resolve which server owns the tool
const server = mcpServers.find(s =>
  s.tools.some(t => t.name === toolName)
);

// Step 2 — route through edge proxy (bypasses browser CORS)
POST /api/mcp
{
  serverUrl: server.url,
  payload: {
    "jsonrpc": "2.0",
    "id": Date.now(),
    "method": "tools/call",
    "params": {
      "name": toolName,
      "arguments": args
    }
  }
}
// Response: { content: [{ type: "text", text: "..." }] }
// Result appended to message history as a tool message
```

### Tool-call loop (in hooks/useChat.ts)

```typescript
let rounds = 0;
while (hasToolCalls(response) && rounds < 5) {
  rounds++;
  pipelineStore.setStage("tools");

  const results = await Promise.all(
    response.tool_calls.map(tc =>
      useMCP.executeTool(tc.function.name, tc.function.arguments)
    )
  );

  appendToolMessages(results);
  response = await streamChatCompletion(updatedMessages, model);
}
```

---

## Server-Side MCP Proxy

### Properties

| Property | Value |
|----------|-------|
| File | `app/api/mcp/route.ts` |
| Runtime | Next.js Edge Function |
| Timeout | 10 seconds (AbortController) |
| Purpose | CORS-bypass — routes browser requests to local / remote MCP servers |

### Request shape

```typescript
POST /api/mcp
Body: {
  serverUrl: string,         // target MCP server URL
  payload:   JSONRPCRequest, // forwarded verbatim
  sessionId?: string         // Mcp-Session-Id header for stateful servers
}
```

### Proxy behaviour

1. Forwards `payload` to `serverUrl` with 10-second timeout
2. Copies `Mcp-Session-Id` header for stateful MCP servers
3. Handles both response types:
   - `application/json` → parsed and returned directly
   - `text/event-stream` → SSE events collected, returned as JSON
4. Returns structured error with diagnostics on failure

### Error detection table

| Condition | Detection | Returned message |
|-----------|-----------|-----------------|
| CORS blocked | `TypeError: fetch failed` | "CORS error — use /api/mcp proxy" |
| Server not found | HTTP 404 | "MCP server returned 404" |
| Wrong HTTP method | HTTP 405 | "MCP server doesn't accept POST" |
| Server offline | `ECONNREFUSED` in error | "Connection refused — is server running?" |
| Timeout | AbortController signal | "Request timed out after 10s" |

---

## State Shape

```typescript
// store/memoryStore.ts

interface MCPServer {
  id: string;
  name: string;
  url: string;
  status: "connected" | "connecting" | "error" | "disconnected";
  tools: MCPTool[];
  error?: string;
}

interface MCPTool {
  name: string;
  description: string;
  inputSchema: JSONSchema;   // JSON Schema object — passed to LLM as-is
}
```

> `mcpServers` in Zustand is **NOT persisted** to localStorage.
> Servers must be re-connected on every page load — intentional, to avoid stale connections.

---

## Adding a New MCP Server

1. Open **Settings → MCP Servers**
2. Enter the server's HTTP URL (e.g. `http://localhost:8080`)
3. Click **Connect** — `useMCP.connectServer()` runs the full handshake automatically
4. Discovered tools appear in the server card immediately
5. Tools are available in the next chat request — no restart needed

For local servers, traffic routes through `/api/mcp` (same origin),
so browser CORS restrictions do not apply.

---

## Key Files

| File | Role |
|------|------|
| `hooks/useMCP.ts` | `connectServer()`, `disconnectServer()`, `executeTool()` |
| `services/mcpService.ts` | JSON-RPC client — handshake + tool discovery |
| `app/api/mcp/route.ts` | Edge proxy — CORS bypass, 10s timeout, SSE handling |
| `store/memoryStore.ts` | `mcpServers[]` runtime state — NOT persisted |
| `components/settings/MCPSettings.tsx` | Server registration + status UI |
| `hooks/useChat.ts` | Tool-call loop orchestration (max 5 rounds) |
| `services/aiService.ts` | `convertMCPToolToOpenAI()` + tools[] injection |

---

## Common Tasks

### Connect a new MCP server at runtime

1. Open **Settings → MCP Servers**
2. Enter the server HTTP URL and click **Connect**
3. `useMCP.connectServer(url)` runs the full initialize + tools/list handshake automatically
4. Discovered tools appear immediately and are available in the next chat request

Or programmatically:
```typescript
const { connectServer } = useMCP();
await connectServer("http://localhost:8080");
```

### Execute a tool manually (outside the chat loop)

```typescript
const { executeTool } = useMCP();
const result = await executeTool("tool_name", { arg1: "value" });
```

### Change the max tool-call rounds

`hooks/useChat.ts` line 47:
```typescript
const MAX_TOOL_ROUNDS = 5;  // ← change this
```

### Debug a failing tool call

1. Check pipeline panel — `tools` stage shows which tools ran and their round number
2. Check browser DevTools → Network → `/api/mcp` — inspect the JSON-RPC request/response
3. Use the error detection table above (CORS, 404, 405, ECONNREFUSED, timeout)
4. Verify the MCP server is running and accepts POST at its root URL

### Add a new tool to an existing MCP server

No code change needed in OmniMind — tools are discovered dynamically via `tools/list`.
Restart the MCP server with the new tool, then disconnect and reconnect in Settings.

---

## See Also

- [chat/SKILL.md](../chat/SKILL.md) — tool-call loop implementation (MAX_TOOL_ROUNDS, Promise.all fan-out)
- [request-flow/SKILL.md](../request-flow/SKILL.md) — `tools` pipeline stage and `recordTool()` metrics
- [errors/SKILL.md](../errors/SKILL.md) — MCP proxy error table and how tool errors surface to the LLM
