---
name: memory
description: Four-tier memory architecture used in every OmniMind LLM request — in-context sliding window, IndexedDB long-term memory, system prompt, and Anthropic prompt caching.
user-invocable: true
metadata:
  updated: 2026-04-16
  project: omnimind
  triggers: [hooks/useChat.ts, services/memoryService.ts, store/memoryStore.ts, hooks/useMemory.ts, IndexedDB, sliding window, contextWindowMessages, supportsPromptCaching]
---

# Memory System — All Four Tiers

OmniMind composes four distinct memory tiers inside `hooks/useChat.ts → buildContextMessages()`
before every LLM call. Each tier has a separate persistence layer, scope, and injection point.

---

## Tier Overview

| Tier | Name | Store | Lifetime | Injection Point |
|------|------|-------|----------|----------------|
| 1 | In-Context (Sliding Window) | RAM / Zustand | Session only | `applyContextWindow()` |
| 2 | External Long-Term Memory | IndexedDB | Permanent | `buildContextMessages()` |
| 3 | In-Weights (System Prompt) | localStorage | Permanent | `buildChatRequest()` — system message |
| 4 | In-Cache (Anthropic Caching) | Anthropic KV | 5-min TTL | `buildChatRequest()` — cache header |

---

## Tier 1 — In-Context Memory (Sliding Window)

### Properties

| Property | Value |
|----------|-------|
| File | `services/aiService.ts` → `applyContextWindow()` |
| Scope | Active conversation session only |
| Persistence | None — ephemeral, RAM only |
| Eviction policy | Oldest messages dropped first |
| Pipeline stage | `context` |

### How it works

```typescript
applyContextWindow(messages, maxMessages = 20, contextWindowTokens):
  // 1. Slice to N most recent messages (default: 20)
  // 2. Token budget = contextWindowTokens × 0.85   (15% headroom for response)
  // 3. Token estimate = charCount / 4              (4-chars-per-token heuristic)
  // 4. Drop oldest messages until total tokens fit within budget
  // 5. System prompt injected separately — never counted against this budget
```

### Configuration

```typescript
// store/settingsStore.ts
settings.contextWindowMessages     // default: 20 — user-configurable in Settings
activeModel.contextWindow          // e.g. 128_000 (GPT-4o), 1_048_576 (Gemini)
```

### Key files

| File | Role |
|------|------|
| `services/aiService.ts` | `applyContextWindow()` implementation |
| `store/settingsStore.ts` | `contextWindowMessages` setting |
| `store/pipelineStore.ts` | Records `tokenEstimate` after trimming |

---

## Tier 2 — External Long-Term Memory (IndexedDB)

### Properties

| Property | Value |
|----------|-------|
| Files | `services/memoryService.ts`, `store/memoryStore.ts`, `hooks/useMemory.ts` |
| Scope | Cross-session, user-curated facts |
| Persistence | IndexedDB — database `omnimind_memory` v1, object store `memories` |
| Search strategy | Keyword substring match — top 5 results returned |
| Pipeline stage | `memory` |

### Database schema

```typescript
interface MemoryEntry {
  id: string;           // UUID
  content: string;      // The remembered fact (plain text)
  metadata: {
    timestamp: number;  // Unix ms — indexed for sorting
    source?: string;    // "user" | "assistant"
    tags?: string[];
  };
}
```

### Retrieval & injection during chat

```typescript
// hooks/useChat.ts → buildContextMessages()

const recalled = searchMemories(lastUserMessage);
// Search: m.content.toLowerCase().includes(query.toLowerCase()) — top 5

if (recalled.length > 0) {
  const injectedBlock =
    "[Recalled Long-Term Memories]\n" +
    recalled.map(m => `• ${m.content}`).join("\n") +
    "\n[End Memories]";
  // Appended directly to the content of the last user message
}
```

### Hydration lifecycle

```
App boot
  └─ hooks/useMemory.ts → hydrateMemoryStore()
       └─ services/memoryService.ts → getAllMemories()
            └─ IndexedDB getAll("memories")
                 └─ store/memoryStore.ts → setMemories(entries)
```

### CRUD operations

```typescript
// services/memoryService.ts  (wraps the idb library)
saveMemory(entry: MemoryEntry)  →  IndexedDB put()
deleteMemory(id: string)        →  IndexedDB delete()
getAllMemories()                 →  IndexedDB getAll()
clearAllMemories()              →  IndexedDB clear()
```

### User-facing UI

| Property | Value |
|----------|-------|
| Component | `components/memory/MemoryPanel.tsx` |
| Actions | Search, add, delete memories |
| Toggle | `components/layout/Header.tsx` — memory panel button |
| Store binding | `store/memoryStore.ts` → `memories[]`, `addMemory()`, `removeMemory()` |

### Key files

| File | Role |
|------|------|
| `services/memoryService.ts` | IndexedDB CRUD wrapper |
| `store/memoryStore.ts` | Zustand state: `memories[]` and `mcpServers[]` |
| `hooks/useMemory.ts` | Boot-time hydration hook |
| `hooks/useChat.ts` | `searchMemories()` call + injected block assembly |
| `components/memory/MemoryPanel.tsx` | Manual add / search / delete UI |

---

## Tier 3 — In-Weights Memory (System Prompt)

### Properties

| Property | Value |
|----------|-------|
| File | `store/settingsStore.ts` → `settings.systemPrompt` |
| Scope | Every request, every session |
| Persistence | `localStorage` key `omnimind-settings` |
| Mutability | User-editable in the Settings panel |

### Default system prompt

```
You are OmniMind, a highly capable AI assistant.
Answer concisely and accurately.
When using tools, explain what you are doing.
Rely on your in-weights knowledge when appropriate.
```

### Injection into request

```typescript
// services/aiService.ts → buildChatRequest()
const systemMessage = {
  role: "system",
  content: settings.systemPrompt,
  // cache_control added here for Anthropic models — see Tier 4
};
// Prepended to messages[] before all user / assistant turns
```

This tier leverages the model's own pre-trained knowledge — no retrieval step required.
Users customise persona, behavioural constraints, or domain-specific instructions here.

### Key files

| File | Role |
|------|------|
| `store/settingsStore.ts` | `settings.systemPrompt` — persisted to localStorage |
| `services/aiService.ts` | System message construction and injection |
| `components/settings/SettingsPanel.tsx` | Edit UI |

---

## Tier 4 — In-Cache Memory (Anthropic Prompt Caching)

### Properties

| Property | Value |
|----------|-------|
| File | `services/aiService.ts` → `buildChatRequest()` |
| Scope | Anthropic Claude models only |
| Persistence | Anthropic server-side KV cache — **5-minute TTL** |
| Benefit | Up to 90% TTFT reduction on long system prompts |
| Cost | Cached tokens billed at ~10% of normal input token rate |

### Activation — model config flag

```typescript
// store/settingsStore.ts → DEFAULT_MODELS
{ modelId: "claude-opus-4-6",           supportsPromptCaching: true }
{ modelId: "claude-sonnet-4-6",         supportsPromptCaching: true }
{ modelId: "claude-haiku-4-5-20251001", supportsPromptCaching: true }
```

### Implementation

```typescript
// services/aiService.ts → buildChatRequest()
if (model.supportsPromptCaching) {
  headers["anthropic-beta"] = "prompt-caching-2024-07-31";
  systemMessage["cache_control"] = { type: "ephemeral" };
}
```

```typescript
// app/api/chat/route.ts — server-side proxy also injects the header
if (body.model?.includes("claude")) {
  headers["anthropic-beta"] = "prompt-caching-2024-07-31";
}
```

### Cache behaviour

```
Request 1  →  cache MISS   — full input token cost, KV state written to Anthropic servers
Request 2+ →  cache HIT    — ~10% cost, TTFT reduced up to 90%
After 5min →  cache EXPIRES — next request becomes a miss again
```

### Key files

| File | Role |
|------|------|
| `services/aiService.ts` | Header injection + `cache_control` on system message |
| `app/api/chat/route.ts` | Server-side proxy header injection |
| `store/settingsStore.ts` | `supportsPromptCaching` flag per model config |

---

## Memory Composition — Full Request Build

```
hooks/useChat.ts → sendMessage()
│
├─ [Tier 2]  searchMemories(userMessage)
│              └─ inject "[Recalled Long-Term Memories]" block into last user message
│
├─ [Tier 1]  applyContextWindow(allMessages)
│              └─ trim to N messages + token budget
│
└─ services/aiService.ts → buildChatRequest()
       ├─ [Tier 3]  system message prepended      ← settingsStore.systemPrompt
       └─ [Tier 4]  cache_control header added    ← if supportsPromptCaching === true
```

---

## Common Tasks

### Change how many messages are kept in context (Tier 1)

Update `settings.contextWindowMessages` via the Settings UI, or programmatically:
```typescript
useSettingsStore.getState().updateSettings({ contextWindowMessages: 30 });
```
The value is read by `hooks/useChat.ts → buildContextMessages()` on every request.

### Swap substring memory search for semantic/vector search (Tier 2)

In `hooks/useChat.ts → buildContextMessages()`, replace:
```typescript
memories.filter(m => m.content.toLowerCase().includes(query.split(" ")[0]))
```
with a vector similarity call. The result shape must remain `MemoryEntry[]` and `.slice(0, 5)` should still cap results.

### Add a new memory entry programmatically

```typescript
import { useMemoryStore } from "@/store/memoryStore";
useMemoryStore.getState().addMemory({
  id: uid(),
  content: "The user prefers concise answers.",
  metadata: { timestamp: Date.now(), source: "user" },
});
// This also persists to IndexedDB via the store action
```

### Clear all long-term memories

```typescript
import { useMemoryStore } from "@/store/memoryStore";
await useMemoryStore.getState().clearAllMemories();
```

### Change the system prompt (Tier 3)

```typescript
useSettingsStore.getState().updateSettings({ systemPrompt: "You are a coding assistant." });
```
Takes effect on the next message send — no restart required.

### Enable prompt caching (Tier 4) for a new Anthropic model

Set `supportsPromptCaching: true` in the model's entry in `store/settingsStore.ts → DEFAULT_MODELS`.
See [settings/SKILL.md](../settings/SKILL.md) for the full model config schema.

---

## See Also

- [chat/SKILL.md](../chat/SKILL.md) — where all 4 memory tiers are assembled in `buildContextMessages()`
- [settings/SKILL.md](../settings/SKILL.md) — `contextWindowMessages` setting and model `supportsPromptCaching` flag
- [request-flow/SKILL.md](../request-flow/SKILL.md) — `memory` and `context` pipeline stages and their metrics
