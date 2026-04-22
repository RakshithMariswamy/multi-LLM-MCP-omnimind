---
name: request-flow
description: Real-time request pipeline observability in OmniMind — stage progression, pipelineStore actions, per-request metrics (TTFT, token estimate, tool durations), and the RequestFlowPanel UI.
user-invocable: true
metadata:
  updated: 2026-04-16
  project: omnimind
  triggers: [store/pipelineStore.ts, components/flow/RequestFlowPanel.tsx, pipeline, stage, TTFT, beginRequest, recordFirstToken]
---

# Request Flow Panel — Pipeline Visualization

The Request Flow Panel provides **real-time, per-request observability** into every stage
of the OmniMind inference pipeline. It is purely read-only — it visualizes
`store/pipelineStore.ts` state without affecting the request path.

---

## Pipeline Stage Diagram

```
User sends message
        │
        ▼  beginRequest()
     [memory]  ──────────────  search IndexedDB LTM
        │
        ▼
     [context]  ─────────────  trim sliding window
        │
        ▼
  [requesting]  ─────────────  HTTP POST to LLM endpoint
        │
        ▼
   [streaming]  ─────────────  SSE token stream received
        │
        ▼
      [tools]  ──────────────  MCP tool calls executed (0–5 rounds)
        │
    ┌───┴───┐
    ▼       ▼
  [done]  [error]
```

---

## Stage Reference

| Stage | Trigger | Description | Metrics Captured |
|-------|---------|-------------|-----------------|
| `idle` | App load / pipeline reset | No active request | — |
| `memory` | `beginRequest()` called | Searching IndexedDB for relevant memories | `memoriesInjected` count |
| `context` | After memory search | Trimming history to fit model context window | `tokenEstimate`, messages dropped |
| `requesting` | After context trim | HTTP POST sent to LLM endpoint | `startTime` |
| `streaming` | First SSE chunk received | Receiving token stream from LLM | `firstTokenMs` (TTFT) |
| `tools` | LLM returns `tool_calls` | Executing MCP tools concurrently | `toolsExecuted[]` + durations |
| `done` | Stream complete, no tools | Full response received and rendered | `durationMs` |
| `error` | Any failure in pipeline | Request, stream, or tool error | `errorMessage` |

---

## Pipeline Store

**File:** `store/pipelineStore.ts`

### State interface

```typescript
interface PipelineState {
  stage: PipelineStage;

  // Timing
  startTime: number | null;        // Date.now() captured at beginRequest()
  firstTokenMs: number | null;     // Time-to-first-token in milliseconds
  durationMs: number | null;       // Total wall-clock duration

  // Memory
  memoriesInjected: number;        // Count of LTM entries injected into context

  // Context
  tokenEstimate: number;           // Estimated input tokens after context trimming

  // Tools
  toolsExecuted: ToolExecution[];  // [{ name, args, durationMs, result }]

  // Error
  errorMessage: string | null;
}

type PipelineStage =
  | "idle"
  | "memory"
  | "context"
  | "requesting"
  | "streaming"
  | "tools"
  | "done"
  | "error";
```

### Store actions

```typescript
// All called from hooks/useChat.ts → sendMessage()

beginRequest(modelName: string, provider: string)
  // Resets all metrics, records startTime, sets stage = "memory"

setStage(stage: PipelineStage)
  // Advances the stage indicator

recordMemoriesInjected(count: number)
  // memoriesInjected = count

recordTokenEstimate(tokens: number)
  // tokenEstimate = tokens

recordFirstToken()
  // firstTokenMs = Date.now() - startTime

recordToolExecution(name: string, durationMs: number)
  // toolsExecuted.push({ name, durationMs })

completeRequest()
  // stage = "done", durationMs = Date.now() - startTime

failRequest(message: string)
  // stage = "error", errorMessage = message

resetPipeline()
  // stage = "idle", all metrics cleared
```

---

## Full Integration Map

Every `pipelineStore` call originates from `hooks/useChat.ts → sendMessage()`:

```
hooks/useChat.ts → sendMessage()
│
├─ pipelineStore.beginRequest(modelName, provider)
│        stage = "memory"
│
├─ buildContextMessages()
│    ├─ searchMemories(userMessage)                  ← Tier 2 LTM
│    │       pipelineStore.recordMemoriesInjected(n)
│    │
│    └─ pipelineStore.setStage("context")
│           applyContextWindow(messages)             ← Tier 1 sliding window
│                 pipelineStore.recordTokenEstimate(tokens)
│
├─ pipelineStore.setStage("requesting")
│
├─ streamChatCompletion(request, model)
│    │
│    ├─ [first SSE chunk arrives]
│    │       pipelineStore.recordFirstToken()        ← TTFT captured
│    │       pipelineStore.setStage("streaming")
│    │
│    └─ [stream ends]
│
├─ [if tool_calls present in response]
│    └─ pipelineStore.setStage("tools")
│         for each tool_call (concurrent via Promise.all):
│           useMCP.executeTool(name, args)
│           pipelineStore.recordToolExecution(name, durationMs)
│         rebuild messages with tool results
│         back to streamChatCompletion()  (max 5 rounds)
│
└─ pipelineStore.completeRequest()
         stage = "done"
         durationMs = total wall clock time
```

---

## UI Component

### Properties

| Property | Value |
|----------|-------|
| File | `components/flow/RequestFlowPanel.tsx` |
| Toggle | `components/layout/Header.tsx` — flow panel icon button |
| Data source | `store/pipelineStore.ts` (read-only subscription) |
| State persistence | Component local state only (not in global store) |

### Displayed information

```
┌─ Request Flow ────────────────────────────────────────────────────────┐
│                                                                        │
│  Stages   ● memory  ● context  ● requesting  ● streaming  ● done      │
│                                                                        │
│  Model            GPT-4o  (OpenAI)                                     │
│  Total Duration   1,234 ms                                             │
│  First Token      312 ms                                               │
│  Context Tokens   ~4,200                                               │
│  Memories         3 injected                                           │
│  Tools            search_web (88ms)   read_file (120ms)               │
│                                                                        │
└────────────────────────────────────────────────────────────────────────┘
```

### Panel behaviour

| Behaviour | Detail |
|-----------|--------|
| Reset | Clears all metrics at the start of every `sendMessage()` call |
| Persist | Last request metrics remain visible until the next send begins |
| Stage dots | Light up sequentially in real time as each stage transitions |
| Error state | Replaces done dot with red indicator + displays `errorMessage` |
| Visibility | Toggled from Header — does not affect request path |

---

## Orchestration Type Definitions

**File:** `src/core/types.ts` — formal state machine reserved for future orchestrator

```typescript
// Target architecture — defined but not yet wired up to pipelineStore
type StateMachineState =
  | "idle"
  | "memory_retrieval"
  | "context_assembly"
  | "provider_selection"
  | "llm_request"
  | "tool_execution"
  | "memory_sync"
  | "response_finalization"
  | "error_recovery"

interface OrchestratorRequest {
  query: string;
  sessionId: string;
  contextDepth: number;
  targetLLM: ModelConfig;
}

interface OrchestratorResponse {
  content: string;
  toolsUsed: string[];
  memoriesInjected: number;
  tokenUsage: { prompt: number; completion: number; total: number };
  traceId: string;
}

// OpenTelemetry-compatible span attributes
interface OmniMindSpanAttributes {
  "omnimind.model": string;
  "omnimind.provider": string;
  "omnimind.ttft_ms": number;
  "omnimind.memories_injected": number;
  "omnimind.tools_used": string[];
}
```

The live `pipelineStore` stages are the current runtime implementation.
`src/core/types.ts` defines the target observability and orchestration architecture.

---

## Key Files

| File | Role |
|------|------|
| `store/pipelineStore.ts` | Stage state + all metrics — ephemeral, resets per request |
| `hooks/useChat.ts` | All `pipelineStore.*` calls — single source of truth for stage transitions |
| `components/flow/RequestFlowPanel.tsx` | Real-time visualization UI |
| `components/layout/Header.tsx` | Panel toggle button |
| `src/core/types.ts` | Formal `StateMachineState`, `OrchestratorRequest`, span attribute types |

---

## Common Tasks

### Add a new pipeline stage

1. Add the stage name to `PipelineStage` union in `store/pipelineStore.ts`
2. Call `pipelineStore.setStage("your_stage")` at the right point in `hooks/useChat.ts → sendMessage()`
3. Add a display row in `components/flow/RequestFlowPanel.tsx`

### Add a new metric to the pipeline

1. Add the field to `PipelineState` interface in `store/pipelineStore.ts`
2. Add a record action (e.g. `recordYourMetric(value: number)`) to the store
3. Call it from `hooks/useChat.ts` at the appropriate point
4. Display it in `components/flow/RequestFlowPanel.tsx`

### Access pipeline metrics outside of React components

```typescript
import { usePipelineStore } from "@/store/pipelineStore";
const { stage, firstTokenMs, durationMs, toolsExecuted } = usePipelineStore.getState();
```

### Reset the pipeline manually

```typescript
usePipelineStore.getState().resetPipeline();
// Sets stage = "idle", clears all metrics
```

### Debug why a stage isn't advancing

All stage transitions happen exclusively in `hooks/useChat.ts → sendMessage()`.
Check that the relevant `pipelineStore.setStage()` call is being reached — add a
`console.log` before it, or check that the preceding async step isn't throwing.

---

## See Also

- [chat/SKILL.md](../chat/SKILL.md) — every `pipelineStore.*` call with exact trigger conditions
- [mcp/SKILL.md](../mcp/SKILL.md) — `tools` stage and `recordTool()` during MCP execution
- [errors/SKILL.md](../errors/SKILL.md) — `pipelineStore.fail()` and the error stage display
