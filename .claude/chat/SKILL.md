---
name: chat
description: Central chat orchestration in OmniMind — sendMessage() pipeline, memory tier injection, agentic tool-call loop (MAX_TOOL_ROUNDS=5), session lifecycle, message state machine, and abort/stop generation.
user-invocable: true
metadata:
  updated: 2026-04-16
  project: omnimind
  triggers: [hooks/useChat.ts, store/chatStore.ts, buildContextMessages, sendMessage, isGenerating, finalizeMessage, tool-call loop, session, abort]
---

# Chat Orchestration — useChat & chatStore

`hooks/useChat.ts` is the central nervous system of OmniMind — it wires together
all four memory tiers, the MCP tool-call loop, SSE streaming, and pipeline observability.
`store/chatStore.ts` persists all sessions and messages to localStorage.

---

## sendMessage() — Full Execution Path

```
useChat.sendMessage(content)
│
├─ 1. Guard: content.trim() && !isGenerating && activeModel exists
│
├─ 2. pipelineStore.beginRequest({ modelName, modelId, provider, ... })
│         → resets all metrics, stage = "memory"
│
├─ 3. createSession(model.id)  ← only if no activeSessionId
│
├─ 4. appendMessage(sessionId, { role: "user", content })
│
├─ 5. appendMessage(sessionId, { role: "assistant", content: "", isStreaming: true })
│         ← streaming placeholder; rendered as typing indicator in the UI
│
├─ 6. new AbortController() → stored in abortRef (useRef) + chatStore
│         setIsGenerating(true)
│
└─ 7. Agentic loop  (while toolRound ≤ MAX_TOOL_ROUNDS = 5)
       │
       ├─ buildContextMessages(currentMessages, userQuery)
       │       └─ [see Memory Injection section below]
       │
       ├─ getOpenAITools()  ← MCP tools from all connected servers
       │
       ├─ pipelineStore.setStage("requesting")
       │
       ├─ for await (event of streamChatCompletion(..., signal))
       │       └─ [see Streaming Events section below]
       │
       ├─ finalizeMessage(sessionId, assistantId, { content, tool_calls? })
       │
       ├─ if NO tool_calls → pipelineStore.finish() → break
       │
       └─ if tool_calls present:
               toolRound++
               if toolRound > MAX_TOOL_ROUNDS → append cap message → break
               recordTool(name, round) for each call
               Promise.all → executeTool(name, args)    ← concurrent fan-out
               appendMessage for each tool result       ← role: "tool"
               appendMessage new assistant placeholder
               currentMessages = chatStore.getState().activeMessages()  ← snapshot
               loop back ↑

finally (always):
  if stage !== "done" && stage !== "error" → pipelineStore.finish()
  setIsGenerating(false)
  abortRef.current = null
  setAbortController(null)
```

---

## Memory Injection — buildContextMessages()

Called at the start of **every loop iteration**, including tool-call follow-ups.

```typescript
buildContextMessages(sessionMessages, userQuery):

  // ── TIER 2: External memory search ────────────────────────────────────
  pipeline.setStage("memory")
  const relevant = memories
    .filter(m => m.content.toLowerCase().includes(query.split(" ")[0]))
    .slice(0, 5)
  pipeline.recordMemory(memories.length, relevant.length)

  // ── TIER 1: Convert messages + apply sliding window ────────────────────
  pipeline.setStage("context")
  const apiMessages = sessionMessages
    .filter(m => !m.isStreaming || m.content)   // skip empty placeholders
    .map(m => ({ role, content, tool_calls?, tool_call_id? }))

  const trimmed = applyContextWindow(apiMessages, maxMessages, contextTokens)
  // maxMessages = settings.contextWindowMessages (default: 20)
  // contextTokens = activeModel().contextWindow

  pipeline.recordContext(original.length, trimmed.length, tokenEstimate, contextTokens)

  // ── TIER 2 injection: append memory block to last user message ─────────
  if (relevant.length > 0 && last message is role "user"):
    trimmed[last].content += "\n\n[Recalled Long-Term Memories]\n• ...\n[End Memories]"

  return trimmed
```

> Memory is injected by appending to the last user message — not as a separate message.
> This keeps the API structure clean and avoids role-sequencing issues.

---

## Streaming Events

All `StreamEvent` objects yielded by `streamChatCompletion()` are handled inline:

| Event type | Action in sendMessage() |
|------------|------------------------|
| `delta` | `streamedText += text` → `updateLastAssistantMessage()` / first delta also sets stage "streaming" + records TTFT |
| `tool_call` | `streamedToolCalls.push(toolCall)` — accumulated until stream ends |
| `error` | `pipelineStore.fail("streaming", message)` → `finalizeMessage("**Error:** …")` → `return` |
| `done` | `break` out of the for-await loop |

---

## Abort / Stop Generation

```typescript
useChat.stopGeneration()
  → abortRef.current.abort()     // AbortController signal fires
  → setIsGenerating(false)

// AbortSignal propagates to:
fetch() in streamChatCompletion()    → AbortError → yield { type: "done" }
reader.read() in SSE loop            → AbortError → yield { type: "done" }

// finally block always runs after abort — ensures clean state reset
```

> `abortRef` is a `useRef` — stable across re-renders, accessible inside async
> closures without stale capture. The `AbortController` in `chatStore` is used by
> UI components to show a stop button.

---

## Message State Machine

```
appendMessage({ id, isStreaming: true, content: "" })    ← placeholder appended
        │
        │  (SSE delta events arrive)
        ▼
updateLastAssistantMessage({ content: accumulated, isStreaming: true })
        │  scans backward for last assistant message — no ID needed
        │
        │  (stream ends — "done" event)
        ▼
finalizeMessage(messageId, { content: final, isStreaming: false, tool_calls?: [...] })
        │  targets by messageId — precise replacement
        ▼
Message is rendered as a complete bubble
```

`updateLastAssistantMessage` finds the last assistant by iterating backward —
safe because there is always exactly one streaming placeholder at a time.
`finalizeMessage` targets by ID to handle cases where tool rounds add more messages.

---

## Session Lifecycle

```
No session exists → createSession(model.id)
  → ChatSession { id: uid(), title: "New Chat", messages: [], modelId, createdAt, updatedAt }
  → prepended to sessions[] (newest first in list)
  → activeSessionId = new id

First user message → deriveTitle(content) auto-sets title (truncated content)

deleteSession(id):
  → sessions.filter(s => s.id !== id)
  → if deleted was active → activeSessionId = remaining[0]?.id ?? null

setActiveSession(id):
  → just sets activeSessionId — no data loading needed (all sessions in memory)

clearSession(id):
  → messages = [], title = "New Chat"   ← session record kept, messages wiped

renameSession(id, title):
  → replaces title in sessions[]
```

---

## chatStore Persistence

| Property | Value |
|----------|-------|
| localStorage key | `omnimind-chats` |
| Persisted fields | `sessions[]`, `activeSessionId` |
| Excluded (runtime) | `isGenerating`, `abortController` |
| Schema version | Not versioned — no migration logic |
| Library | Zustand `persist` middleware |

> `isGenerating` and `abortController` are excluded from persistence — they are
> always `false` / `null` on page load regardless of what was in localStorage.

---

## Key Files

| File | Role |
|------|------|
| `hooks/useChat.ts` | `sendMessage()`, `buildContextMessages()`, `stopGeneration()`, tool loop |
| `store/chatStore.ts` | Session + message CRUD, localStorage persistence |
| `lib/utils.ts` | `uid()` UUID generator, `deriveTitle()` auto-title from content |
| `types/index.ts` | `Message`, `ChatSession`, `OpenAIChatMessage`, `ToolCall` types |

---

## Common Tasks

### Change the max tool-call rounds

`hooks/useChat.ts` line 47:
```typescript
const MAX_TOOL_ROUNDS = 5;  // ← change this
```

### Change how memory is injected into context

`hooks/useChat.ts → buildContextMessages()`:
- Search logic: `memories.filter(m => m.content.includes(query.split(" ")[0]))`
- To swap in vector/semantic search: replace the `.filter()` call with your search function
- Injection point: last user message content (append the `[Recalled Long-Term Memories]` block)

### Add a new pipeline stage inside the send flow

1. Call `pipelineStore.setStage("your_stage")` at the right point in `sendMessage()` — `hooks/useChat.ts`
2. Add the stage to `PipelineStage` union in `store/pipelineStore.ts`
3. Add a display row in `components/flow/RequestFlowPanel.tsx`

### Programmatically send a message

```typescript
const { sendMessage } = useChat();
await sendMessage("your message here");
```

### Clear a session's messages without deleting it

```typescript
useChatStore.getState().clearSession(sessionId);
```

### Access session data outside of React components

```typescript
const { sessions, activeSessionId } = useChatStore.getState();
const active = sessions.find(s => s.id === activeSessionId);
```

---

## See Also

- [memory/SKILL.md](../memory/SKILL.md) — detailed Tier 1–4 memory reference
- [mcp/SKILL.md](../mcp/SKILL.md) — `executeTool()`, server connection, tool discovery
- [request-flow/SKILL.md](../request-flow/SKILL.md) — every pipelineStore call and what triggers each stage
- [errors/SKILL.md](../errors/SKILL.md) — full error surface: network, HTTP, stream, abort
