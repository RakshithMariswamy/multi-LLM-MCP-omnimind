---
name: errors
description: All failure modes in OmniMind — LLM network/HTTP/stream errors, MCP proxy errors, abort vs error distinction, pipeline fail states, and fix patterns. Single reference for diagnosing broken requests.
user-invocable: true
metadata:
  updated: 2026-04-16
  project: omnimind
  triggers: [AbortError, pipelineStore.fail, 401 Unauthorized, ECONNREFUSED, stream error, network error, fetch failed, timeout]
---

# Error Handling — Full Failure Surface

OmniMind has three error surfaces: **LLM streaming** (`services/aiService.ts`),
**MCP proxy** (`app/api/mcp/route.ts`), and **pipeline state** (`store/pipelineStore.ts`).
Each has a distinct code path. This document maps all of them.

---

## LLM Streaming Errors (`services/aiService.ts`)

### Complete error surface map

```
streamChatCompletion()
│
├─ fetch() throws
│    ├─ AbortError          → yield { type: "done" }
│    │                         ← user-initiated stop — treated as clean finish, NOT error
│    └─ Other network err   → yield { type: "error", message: "Network error: {err.message}" }
│
├─ response.ok === false
│    ├─ status 401          → yield { type: "error",
│    │                                message: "401 Unauthorized — please update your API key in Settings." }
│    └─ other status        → yield { type: "error",
│                                     message: "API error {status}: {body.slice(0,200)}" }
│
├─ response.body === null   → yield { type: "error", message: "No response body received." }
│
├─ SSE reader.read() throws
│    ├─ AbortError          → yield { type: "done" }     ← clean stop
│    └─ Other               → yield { type: "error", message: "Stream error: {err.message}" }
│
└─ Malformed SSE JSON chunk → silently ignored (JSON.parse in try/catch — stream continues)
```

### How errors reach the UI

All `{ type: "error" }` events are caught in `hooks/useChat.ts → sendMessage()`:

```typescript
} else if (event.type === "error") {
  usePipelineStore.getState().fail("streaming", event.message);
  finalizeMessage(sessionId, assistantId, {
    content: `**Error:** ${event.message}`,
    isStreaming: false,
  });
  setIsGenerating(false);
  return;  // exits sendMessage early — finally block still runs for cleanup
}
```

The assistant bubble shows `**Error:** {message}` in bold.
The pipeline panel shows a red error indicator with `errorMessage`.

---

## Abort vs Error — Critical Distinction

| Condition | Handled as | Result in UI |
|-----------|-----------|-------------|
| User clicks Stop | `AbortError` → `{ type: "done" }` | Stream stops cleanly, no error bubble |
| Network drop mid-stream | `AbortError` if signal fired, else `{ type: "error" }` | Depends on timing |
| Server returns 4xx/5xx | HTTP error event | `**Error:**` bubble |
| Server returns garbage SSE | Silently skipped | Stream continues without crashing |
| fetch() never resolves | AbortController timeout (manual) | No built-in timeout — hangs until abort |

> `AbortError` is **always** converted to `{ type: "done" }` — never shown as an error.
> A user clicking Stop sees the partial response rendered cleanly, not an error message.

---

## MCP Proxy Errors (`app/api/mcp/route.ts`)

| Condition | Detection | Message returned |
|-----------|-----------|-----------------|
| Browser CORS blocked | `TypeError: fetch failed` | "CORS error — use /api/mcp proxy" |
| Server not found | HTTP 404 | "MCP server returned 404" |
| Wrong HTTP method | HTTP 405 | "MCP server doesn't accept POST" |
| Server offline | `ECONNREFUSED` in error.message | "Connection refused — is server running?" |
| Timeout (10 s) | AbortController signal fires | "Request timed out after 10s" |

MCP errors are **not** thrown as exceptions — they are returned as string values to
`hooks/useMCP.ts → executeTool()`. They are then appended as `role: "tool"` messages
in the conversation history, so the LLM sees the failure and can decide how to respond.

---

## Pipeline Fail State (`store/pipelineStore.ts`)

```typescript
// Enter error state:
pipelineStore.fail(stage: PipelineStage, message: string)
  // Sets: this.stage = "error"
  //       this.errorMessage = message

// Triggered from hooks/useChat.ts on event.type === "error":
usePipelineStore.getState().fail("streaming", event.message)

// finally block prevents stuck intermediate stages:
const ps = usePipelineStore.getState();
if (ps.stage !== "done" && ps.stage !== "error") {
  ps.finish();  // forces stage = "done" if error wasn't already set
}
```

`RequestFlowPanel` shows a red dot and `errorMessage` whenever `stage === "error"`.
On the next `sendMessage()` call, `beginRequest()` resets everything.

---

## Diagnosis Table

| Symptom | Likely Cause | Fix |
|---------|-------------|-----|
| `**Error:** 401 Unauthorized` | API key missing or wrong | Settings → model card → update API key |
| `**Error:** Network error: fetch failed` | No internet / direct CORS call | Check network; if MCP: confirm `/api/mcp` proxy is used |
| `**Error:** API error 429: ...` | Rate limit hit | Reduce request rate; no built-in retry |
| `**Error:** API error 500/502/503` | Provider outage | Check provider status page |
| `**Error:** Stream error: ...` | Connection dropped mid-stream | Retry the message; no auto-retry exists |
| `**Error:** No response body received.` | Unusual provider response shape | Verify endpoint config in Settings |
| MCP tool returns error string | Tool execution failed on the server | Check MCP server logs; see [mcp/SKILL.md](../mcp/SKILL.md) |
| Pipeline stuck at `requesting` | fetch() blocked / no response | Check network; click Stop |
| Pipeline stuck at `streaming` | SSE stream open but no `[DONE]` | Provider hung; click Stop to abort |
| Partial response rendered, no error | User clicked Stop | Expected behaviour — AbortError = done |

---

## Common Tasks

### Add auto-retry for transient errors

Currently no retry logic exists. Pattern to add it in `hooks/useChat.ts → sendMessage()`:

```typescript
const RETRYABLE_STATUSES = [429, 500, 502, 503];
// Don't retry: 401 (auth), AbortError (intentional stop)

let attempt = 0;
const MAX_RETRIES = 2;

while (attempt <= MAX_RETRIES) {
  let shouldRetry = false;

  for await (const event of streamChatCompletion(...)) {
    if (event.type === "error" && isRetryable(event.message) && attempt < MAX_RETRIES) {
      shouldRetry = true;
      break;
    }
    // ... normal handling
  }

  if (!shouldRetry) break;
  attempt++;
}
```

### Distinguish user-abort from network-abort

Both currently resolve to `{ type: "done" }`. To tell them apart:

```typescript
// In useChat, before the loop:
let userAborted = false;

// Override stopGeneration:
const stopGeneration = () => {
  userAborted = true;
  abortRef.current?.abort();
  setIsGenerating(false);
};

// In finally block:
if (userAborted) {
  // show "Generation stopped" UI cue
}
```

### Surface MCP tool errors visually in the UI

Currently tool errors appear only in the LLM's tool-result message, not highlighted:

1. In `hooks/useChat.ts`, after the `Promise.all → toolResults`:
   detect error strings (e.g., `result.content.startsWith("Error:")`)
2. Call `pipelineStore.recordToolError(name, message)` — add this action to `pipelineStore.ts`
3. Display a warning icon on the tool row in `components/flow/RequestFlowPanel.tsx`

### Add a new error type to the pipeline

The `fail(stage, message)` action handles all pipeline errors uniformly — no changes
to `RequestFlowPanel` needed for new error types. Just call:

```typescript
usePipelineStore.getState().fail("your_stage", "Descriptive message");
```

---

## Key Files

| File | Role |
|------|------|
| `services/aiService.ts` | All LLM error yields — fetch, HTTP status, stream read |
| `hooks/useChat.ts` | Error event handler inside `sendMessage()` |
| `store/pipelineStore.ts` | `fail(stage, message)` — sets stage = "error" |
| `app/api/mcp/route.ts` | MCP proxy error detection and structured responses |
| `hooks/useMCP.ts` | Receives MCP errors as tool result strings |
| `components/flow/RequestFlowPanel.tsx` | Error display in pipeline panel |

---

## See Also

- [chat/SKILL.md](../chat/SKILL.md) — where error events are caught inside `sendMessage()`
- [mcp/SKILL.md](../mcp/SKILL.md) — full MCP proxy error table and connection diagnostics
- [request-flow/SKILL.md](../request-flow/SKILL.md) — pipeline error stage visualization
- [llm/SKILL.md](../llm/SKILL.md) — provider-specific error responses and endpoint config
