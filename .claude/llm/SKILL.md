---
name: llm
description: Multi-provider LLM integration in OmniMind — OpenAI, Anthropic Claude, Google Gemini, and custom OpenAI-compatible endpoints via a unified chat completions interface.
user-invocable: true
metadata:
  updated: 2026-04-16
  project: omnimind
  triggers: [services/aiService.ts, app/api/chat/route.ts, streamChatCompletion, buildChatRequest, ModelConfig, OpenAI, Anthropic, Gemini, custom endpoint]
---

# LLM Connections — Multi-Provider Architecture

OmniMind uses a **unified OpenAI-compatible interface** for every provider —
all models are accessed via the `/chat/completions` endpoint shape regardless of origin.
API keys and endpoints are **user-configured at runtime** — nothing is hardcoded.

---

## Provider Registry

All built-in providers are defined in `store/settingsStore.ts` → `DEFAULT_MODELS`.

---

### OpenAI

| Model | Model ID | Context Window |
|-------|----------|---------------|
| GPT-4o *(default active)* | `gpt-4o` | 128k |
| GPT-5 | `gpt-5.2` | 128k |
| GPT-5 mini | `gpt-5-mini` | 128k |
| o3 | `o3` | 200k |

```typescript
endpoint:  "https://api.openai.com/v1"
auth:      Authorization: Bearer <OPENAI_API_KEY>
path:      POST /v1/chat/completions
```

---

### Anthropic Claude

| Model | Model ID | Context | Prompt Caching |
|-------|----------|---------|---------------|
| Claude 4 Opus | `claude-opus-4-6` | 200k | Yes |
| Claude Sonnet 4.6 | `claude-sonnet-4-6` | 200k | Yes |
| Claude Haiku 4.5 | `claude-haiku-4-5-20251001` | 200k | Yes |

```typescript
endpoint:  "https://api.anthropic.com/v1"
auth:      Authorization: Bearer <ANTHROPIC_API_KEY>
extra:     anthropic-beta: prompt-caching-2024-07-31   // injected when caching enabled
path:      POST /v1/chat/completions                   // Anthropic OpenAI-compat layer
```

> Prompt caching reduces TTFT by up to 90%. See [memory/SKILL.md](../memory/SKILL.md) — Tier 4.

---

### Google Gemini

| Model | Model ID | Context Window |
|-------|----------|---------------|
| Gemini 2.5 Pro | `gemini-2.5-pro` | 1,048,576 |
| Gemini 3 Pro | `gemini-2.5-pro` | — |
| Gemini 3 Deep Think | `gemini-2.5-pro-exp-03-25` | — |
| Gemini 3 Flash-Lite | `gemini-2.0-flash-lite` | — |

```typescript
endpoint:  "https://generativelanguage.googleapis.com/v1beta/openai"
auth:      Authorization: Bearer <GEMINI_API_KEY>
// Uses Google's OpenAI-compatibility layer — identical request/response shape
```

---

### Custom / Self-Hosted

Any OpenAI-compatible endpoint: Ollama, Together AI, LM Studio, vLLM, Mistral, etc.

```typescript
// Added via Settings → Add Model → Custom Endpoint
{
  provider:      "custom",
  endpoint:      "http://localhost:11434/v1",   // Ollama example
  modelId:       "llama3.2",
  apiKey:        "ollama",                      // placeholder for keyless servers
  contextWindow: 32768
}
```

---

## ModelConfig Schema

```typescript
// store/settingsStore.ts
interface ModelConfig {
  id: string;                       // Internal UUID
  name: string;                     // Display name shown in Header model selector
  provider: string;                 // "openai" | "anthropic" | "google" | "custom"
  modelId: string;                  // API identifier sent in request body
  endpoint: string;                 // Base URL — /chat/completions appended automatically
  apiKey: string;                   // Stored in localStorage (user-entered)
  contextWindow: number;            // Max tokens for this model
  isActive: boolean;                // Only one model active at a time
  supportsPromptCaching?: boolean;  // Anthropic models only
}
```

| Property | Notes |
|----------|-------|
| Active model selection | `store/settingsStore.ts` → `setActiveModel(id)` |
| Persistence | `localStorage` key `omnimind-settings` — Zustand persist, schema v2 |
| Schema migration | v2 migration preserves API keys across schema updates |

---

## Request Construction

**File:** `services/aiService.ts` → `buildChatRequest()`

```typescript
buildChatRequest(messages, model, tools?, stream = true) → ChatRequest

// Assembled payload:
{
  model:        model.modelId,
  messages: [
    { role: "system", content: systemPrompt },  // Tier 3 memory
    ...contextMessages                           // Tier 1 sliding window
  ],
  stream:       true,
  tools:        tools?.length ? tools : undefined,       // MCP tools if any connected
  tool_choice:  tools?.length ? "auto" : undefined,

  // Anthropic only — Tier 4 prompt caching:
  ...(model.supportsPromptCaching && {
    system: [{
      type: "text",
      text: systemPrompt,
      cache_control: { type: "ephemeral" }
    }]
  })
}
```

---

## Streaming Response Parsing

**File:** `services/aiService.ts` → `streamChatCompletion()`

```typescript
// Async generator — yields typed StreamEvent objects
async function* streamChatCompletion(
  request: ChatRequest,
  model: ModelConfig
): AsyncGenerator<StreamEvent>

type StreamEvent =
  | { type: "delta";     content: string }      // text token chunk
  | { type: "tool_call"; toolCall: ToolCall }   // function call from LLM
  | { type: "error";     message: string }      // provider-level error
  | { type: "done" }                            // stream complete
```

| Detail | Value |
|--------|-------|
| SSE parser | `eventsource-parser` library |
| Stream end | `data: [DONE]` sentinel |
| Text delta | `choices[0].delta.content` |
| Tool call | `choices[0].delta.tool_calls[]` |

---

## Server-Side Proxy

**File:** `app/api/chat/route.ts` — Next.js Edge Function

```
POST /api/chat
Body: ChatRequest (same shape as a direct LLM call)
```

| Behaviour | Detail |
|-----------|--------|
| Key injection | Reads `process.env.OPENAI_API_KEY` / `ANTHROPIC_API_KEY` if Authorization header absent |
| Caching header | Injects `anthropic-beta: prompt-caching-2024-07-31` for Claude models |
| Streaming | Pipes SSE response transparently back to client |
| Use case | Deployments where users should not supply their own keys |

---

## API Key Storage & Security

| Layer | Mechanism |
|-------|-----------|
| Client-side | `localStorage` via Zustand persist (`omnimind-settings`) |
| Server-side | `process.env.OPENAI_API_KEY`, `process.env.ANTHROPIC_API_KEY` |
| In-flight | `Authorization: Bearer <key>` HTTP header |
| Never | Committed to version control, logged, or forwarded to third parties |

---

## Environment Variables

```bash
# app/api/chat/route.ts — server-side key injection
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...

# If unset  → client must enter key via Settings UI
# If set    → server injects key; client API key field can be left blank
```

---

## Common Tasks

### Add a new LLM provider

| Step | Action | File |
|------|--------|------|
| 1 | Add `ModelConfig` entry to `DEFAULT_MODELS` | `store/settingsStore.ts` |
| 2 | Set `endpoint` to provider's `/chat/completions`-compatible base URL | same |
| 3 | If non-Bearer auth needed: update request headers in `buildChatRequest()` | `services/aiService.ts` |
| 4 | If SSE format differs from OpenAI: add parser branch in `streamChatCompletion()` | `services/aiService.ts` |
| 5 | If prompt caching supported: set `supportsPromptCaching: true` | `store/settingsStore.ts` |
| 6 | If server-side key injection needed: add env var check in proxy | `app/api/chat/route.ts` |

See [settings/SKILL.md](../settings/SKILL.md) for the full `ModelConfig` schema and migration pattern.

### Change the SSE streaming parser

`services/aiService.ts → streamChatCompletion()` — the parser callback handles:
- Text deltas: `delta.content` → `pendingEvents.push({ type: "delta", text })`
- Tool call deltas: `delta.tool_calls[]` → accumulated in `partialToolCalls` map
- Finish reason: `"tool_calls"` → flush `partialToolCalls` as `tool_call` events

Add a new branch in the parser callback for non-standard SSE formats.

### Add a new `StreamEvent` type

1. Add to the `StreamEvent` union in `services/aiService.ts`
2. Push the event in the SSE parser callback
3. Handle the new event type in `hooks/useChat.ts → sendMessage()` for-await loop

### Test a custom/self-hosted endpoint

Add via **Settings → Add Model → Custom Endpoint**:
- Endpoint: `http://localhost:11434/v1` (Ollama example)
- Model ID: `llama3.2`
- API Key: `ollama` (placeholder for keyless servers)
- Context Window: match the model's actual limit

---

## Key Files

| File | Role |
|------|------|
| `store/settingsStore.ts` | Model registry, API keys, active model selection |
| `services/aiService.ts` | `buildChatRequest()`, `streamChatCompletion()`, `applyContextWindow()` |
| `hooks/useChat.ts` | Orchestrates model selection → build → stream → tool loop |
| `app/api/chat/route.ts` | Edge proxy — server-side key injection + caching headers |
| `components/settings/ModelSettings.tsx` | Add / edit / delete model configs UI |
| `components/layout/Header.tsx` | Active model switcher dropdown |

---

## See Also

- [settings/SKILL.md](../settings/SKILL.md) — `ModelConfig` schema, `DEFAULT_MODELS` registry, schema migrations
- [memory/SKILL.md](../memory/SKILL.md) — Tier 4 prompt caching (`supportsPromptCaching` flag)
- [errors/SKILL.md](../errors/SKILL.md) — all LLM error paths: network, HTTP 401/4xx/5xx, stream errors
