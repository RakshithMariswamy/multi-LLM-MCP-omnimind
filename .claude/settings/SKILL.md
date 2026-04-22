---
name: settings
description: App settings and model configuration in OmniMind — ModelConfig schema, AppSettings fields, DEFAULT_MODELS registry, localStorage persistence (schema v2), migration pattern, and active model selection logic.
user-invocable: true
metadata:
  updated: 2026-04-16
  project: omnimind
  triggers: [store/settingsStore.ts, ModelConfig, AppSettings, DEFAULT_MODELS, omnimind-settings, addModel, updateSettings, schema migration]
---

# Settings — Models & App Configuration

All model configs and application settings live in `store/settingsStore.ts`.
Persisted to `localStorage` under key `omnimind-settings`, schema version **2**.

---

## ModelConfig Schema

```typescript
// types/index.ts
interface ModelConfig {
  id: string;                       // Internal UUID — stable, used as migration key
  name: string;                     // Display name shown in Header model selector
  provider: string;                 // "openai" | "anthropic" | "google" | "custom"
  modelId: string;                  // API model identifier sent in the request body
  endpoint: string;                 // Base URL — "/chat/completions" appended automatically
  apiKey: string;                   // User-entered; stored in localStorage (never env var)
  contextWindow: number;            // Max tokens — used by applyContextWindow() in aiService
  isActive: boolean;                // Exactly ONE model is active at a time
  supportsPromptCaching?: boolean;  // Anthropic only: injects cache_control header
}
```

---

## AppSettings Schema

```typescript
// types/index.ts
interface AppSettings {
  theme: "dark" | "light";          // UI colour theme
  systemPrompt: string;             // Tier 3 memory — injected as first system message
  contextWindowMessages: number;    // Max messages before sliding window trim (default: 20)
  showMemoryPanel: boolean;         // Memory panel open/closed state
}
```

### Defaults (`DEFAULT_SETTINGS` in `store/settingsStore.ts`)

```typescript
{
  theme: "dark",
  systemPrompt: "You are OmniMind, a highly capable AI assistant. Answer concisely and accurately. When using tools, explain what you are doing. Rely on your in-weights knowledge when appropriate.",
  contextWindowMessages: 20,
  showMemoryPanel: false,
}
```

---

## Default Model Registry

All entries in `DEFAULT_MODELS` (defined in `store/settingsStore.ts`):

| Provider | Name | `id` (stable key) | `modelId` (API) | Context | Caching | Default Active |
|----------|------|-------------------|-----------------|---------|---------|----------------|
| Google | Gemini 3 Pro | `google_gemini_3_pro` | `gemini-2.5-pro` | 1M | No | No |
| Google | Gemini 3 Deep Think | `google_gemini_3_deep_think` | `gemini-2.5-pro-exp-03-25` | 1M | No | No |
| Google | Gemini 2.5 Pro | `google_gemini_25_pro` | `gemini-2.5-pro` | 1,048,576 | No | No |
| Google | Gemini 3 Flash-Lite | `google_gemini_3_flash_lite` | `gemini-2.0-flash-lite` | 1M | No | No |
| Anthropic | Claude 4 Opus | `anthropic_claude_opus_4` | `claude-opus-4-6` | 200k | **Yes** | No |
| Anthropic | Claude Sonnet 4.6 | `anthropic_claude_sonnet_46` | `claude-sonnet-4-6` | 200k | **Yes** | No |
| Anthropic | Claude Haiku 4.5 | `anthropic_claude_haiku_45` | `claude-haiku-4-5-20251001` | 200k | **Yes** | No |
| OpenAI | GPT-5.2 | `openai_gpt52` | `gpt-5.2` | 128k | No | No |
| OpenAI | o3 | `openai_o3` | `o3` | 200k | No | No |
| OpenAI | GPT-4o | `default_openai` | `gpt-4o` | 128k | No | **Yes** |
| OpenAI | GPT-5 mini | `openai_gpt5_mini` | `gpt-5-mini` | 128k | No | No |

> `id` is the migration key — it must stay stable when adding new models or bumping schema version.
> `default_openai` / GPT-4o is the out-of-box active model.

---

## Store Actions

```typescript
addModel(model: Omit<ModelConfig, "id" | "isActive">)
  // Appends to models[]; id = uid(), isActive = false always

updateModel(id, patch: Partial<ModelConfig>)
  // Shallow-merges patch into the matching model

removeModel(id)
  // Removes model; if it was active → activates models[0] automatically

setActiveModel(id)
  // Sets isActive = true on target, false on ALL others
  // Enforces the exactly-one-active-model invariant

activeModel() → ModelConfig | undefined
  // Computed getter — models.find(m => m.isActive)
  // Returns undefined only if models[] is empty

updateSettings(patch: Partial<AppSettings>)
  // Shallow-merges patch into settings
  // e.g. updateSettings({ contextWindowMessages: 30 })
```

---

## localStorage Persistence

| Property | Value |
|----------|-------|
| Key | `omnimind-settings` |
| Schema version | `2` |
| Persisted fields | `models[]`, `settings` |
| Excluded (not serializable) | All store action functions |
| Library | Zustand `persist` middleware with `partialize` |

### Migration Strategy (v1 → v2)

```typescript
migrate: (persistedState, version) => {
  const old = persistedState as { models: ModelConfig[]; settings: AppSettings };
  if (version < 2) {
    // Build a map of model id → API key from the user's saved state
    const savedKeys = new Map(old.models.map(m => [m.id, m.apiKey]));
    return {
      ...old,
      // Replace entire model list with new DEFAULT_MODELS, but restore user's keys
      models: DEFAULT_MODELS.map(m => ({
        ...m,
        apiKey: savedKeys.get(m.id) ?? m.apiKey,
      })),
    };
  }
  return old;
}
```

**Rule:** Every time `DEFAULT_MODELS` changes shape (new models added, IDs changed),
bump `version` by 1 and add a migration branch that preserves user API keys.

---

## Key Files

| File | Role |
|------|------|
| `store/settingsStore.ts` | Full settings + model store, migration logic |
| `types/index.ts` | `ModelConfig`, `AppSettings` interface definitions |
| `components/settings/ModelSettings.tsx` | Add / edit / delete model UI |
| `components/settings/SettingsPanel.tsx` | System prompt + app settings editor |
| `components/layout/Header.tsx` | Active model switcher dropdown |

---

## Common Tasks

### Add a new built-in model

Add an entry to `DEFAULT_MODELS` in `store/settingsStore.ts`:

```typescript
{
  id: "provider_model_display_name",   // unique, stable, snake_case
  name: "Display Name",
  modelId: "api-model-id",             // what the provider's API expects
  provider: "openai",                  // "openai" | "anthropic" | "google" | "custom"
  endpoint: "https://api.openai.com/v1",
  apiKey: "",
  contextWindow: 128000,
  supportsPromptCaching: false,
  isActive: false,
}
```

Then bump `version` and add a migration to preserve API keys:

```typescript
// persist({ version: 3, migrate: (state, v) => {
if (v < 3) {
  const savedKeys = new Map(old.models.map(m => [m.id, m.apiKey]));
  return { ...old, models: DEFAULT_MODELS.map(m => ({ ...m, apiKey: savedKeys.get(m.id) ?? "" })) };
}
```

### Add a new AppSettings field

1. Add the field to `AppSettings` in `types/index.ts`
2. Add a default value to `DEFAULT_SETTINGS` in `store/settingsStore.ts`
3. No migration needed unless an existing field is being renamed/removed

### Change the default active model

In `DEFAULT_MODELS`: set `isActive: true` on the target, set `isActive: false` on `default_openai`.

### Enable prompt caching for a new Anthropic-compatible model

Set `supportsPromptCaching: true` in the model's entry.
`buildChatRequest()` in `services/aiService.ts` reads this flag to inject
`anthropic-beta: prompt-caching-2024-07-31` and `cache_control` on the system message.

### Programmatically switch active model

```typescript
useSettingsStore.getState().setActiveModel("anthropic_claude_sonnet_46");
```

### Update a user's API key programmatically

```typescript
useSettingsStore.getState().updateModel("default_openai", { apiKey: "sk-..." });
```

---

## See Also

- [llm/SKILL.md](../llm/SKILL.md) — how ModelConfig fields drive request construction and streaming
- [memory/SKILL.md](../memory/SKILL.md) — `supportsPromptCaching` activates Tier 4; `contextWindowMessages` drives Tier 1
- [errors/SKILL.md](../errors/SKILL.md) — 401 Unauthorized errors = wrong/missing `apiKey` in ModelConfig
