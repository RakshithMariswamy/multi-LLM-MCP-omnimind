---
name: omnimind
description: Master index for all OmniMind Claude Code skill references. Navigate to the relevant section for memory, MCP, LLM connections, or request flow.
user-invocable: false
metadata:
  updated: 2026-04-16
  project: omnimind
---

# OmniMind — Claude Code Skill Index

Production-grade reference for Claude Code agents working in this repository.
Each domain lives in its own folder with a dedicated `SKILL.md`.

---

## Sections

| # | Domain | Folder | Invoke | What it covers |
|---|--------|--------|--------|----------------|
| 1 | Chat Orchestration | [chat/SKILL.md](chat/SKILL.md) | `/chat` | `sendMessage()` pipeline, memory injection, tool loop, sessions, abort |
| 2 | Memory System | [memory/SKILL.md](memory/SKILL.md) | `/memory` | Four-tier memory: in-context, IndexedDB LTM, system prompt, Anthropic caching |
| 3 | MCP Server | [mcp/SKILL.md](mcp/SKILL.md) | `/mcp` | JSON-RPC 2.0 protocol, dynamic server registration, CORS proxy, tool-call loop |
| 4 | LLM Connections | [llm/SKILL.md](llm/SKILL.md) | `/llm` | OpenAI, Anthropic, Gemini, custom endpoints, streaming, API key security |
| 5 | Request Flow Panel | [request-flow/SKILL.md](request-flow/SKILL.md) | `/request-flow` | Pipeline stages, pipelineStore actions, real-time UI visualization |
| 6 | Settings & Models | [settings/SKILL.md](settings/SKILL.md) | `/settings` | ModelConfig schema, DEFAULT_MODELS, AppSettings, localStorage migrations |
| 7 | Error Handling | [errors/SKILL.md](errors/SKILL.md) | `/errors` | All failure modes: network, HTTP, stream, MCP, abort vs error distinction |

---

## Task → Skill Routing

Before starting any task, invoke the matching skill to load the right context.

| Task | Invoke |
|------|--------|
| Modify chat flow, memory injection, or message handling | `/chat` |
| Change memory tiers, IndexedDB, or context window behaviour | `/memory` |
| Connect, debug, or extend MCP servers and tool calls | `/mcp` |
| Add a new LLM provider or change streaming logic | `/llm` |
| Read or add pipeline stages and metrics | `/request-flow` |
| Add a model, change settings schema, or handle migrations | `/settings` |
| Debug a broken request or add error handling | `/errors` |
| Multi-domain task (e.g. broken tool call) | `/chat` + `/mcp` + `/errors` |

---

## Architecture at a Glance

```
User Input
    │
    ▼
hooks/useChat.ts → sendMessage()
    │
    ├─ [memory/]      Tier 2 LTM search  →  inject recalled memories
    ├─ [memory/]      Tier 1 context trim →  fit within model token budget
    ├─ [request-flow/] pipelineStore      →  stage: requesting
    ├─ [llm/]         buildChatRequest()  →  Tier 3 system prompt + Tier 4 cache header
    ├─ [llm/]         streamChatCompletion() → SSE token stream
    └─ [mcp/]         tool-call loop      →  execute MCP tools (max 5 rounds)
```

---

## Quick File Map

| Domain | File | Purpose |
|--------|------|---------|
| Chat | `hooks/useChat.ts` | `sendMessage()`, tool loop, abort — central orchestration |
| Chat | `store/chatStore.ts` | Sessions + messages, localStorage `omnimind-chats` |
| Memory — LTM | `services/memoryService.ts` | IndexedDB CRUD |
| Memory — LTM | `store/memoryStore.ts` | Zustand memory + MCP server state |
| Memory — LTM | `hooks/useMemory.ts` | Boot-time hydration |
| Memory — Context | `services/aiService.ts` | `applyContextWindow()` |
| Memory — Cache | `services/aiService.ts` | Anthropic `cache_control` header |
| MCP — Client | `services/mcpService.ts` | JSON-RPC handshake + tool discovery |
| MCP — Hook | `hooks/useMCP.ts` | Connect / disconnect / execute |
| MCP — Proxy | `app/api/mcp/route.ts` | Edge CORS proxy |
| MCP — UI | `components/settings/MCPSettings.tsx` | Server registration |
| LLM — Service | `services/aiService.ts` | Request build + SSE streaming |
| LLM — Registry | `store/settingsStore.ts` | Model configs + API keys, schema v2 |
| LLM — Proxy | `app/api/chat/route.ts` | Server-side key injection |
| Flow — Store | `store/pipelineStore.ts` | Stage transitions + metrics |
| Flow — UI | `components/flow/RequestFlowPanel.tsx` | Panel visualization |
| Flow — Types | `src/core/types.ts` | StateMachine + Orchestrator types |
| Errors | `services/aiService.ts` | All LLM error yields |
| Errors | `hooks/useChat.ts` | Error event handler inside `sendMessage()` |

---

## Environment Variables

```bash
# Server-side key injection — app/api/chat/route.ts
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...

# If unset → client must enter key via Settings UI
# If set   → server injects key; client field can be left blank
```
