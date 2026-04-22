/**
 * settingsStore.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Zustand store for ModelConfig list and AppSettings.
 * Persisted to localStorage so settings survive page refreshes.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ModelConfig, AppSettings } from "@/types";
import { uid } from "@/lib/utils";

interface SettingsState {
  models: ModelConfig[];
  settings: AppSettings;

  // Model CRUD
  addModel: (model: Omit<ModelConfig, "id" | "isActive">) => void;
  updateModel: (id: string, patch: Partial<ModelConfig>) => void;
  removeModel: (id: string) => void;
  setActiveModel: (id: string) => void;
  activeModel: () => ModelConfig | undefined;

  // App settings
  updateSettings: (patch: Partial<AppSettings>) => void;
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  systemPrompt:
    "You are OmniMind, a highly capable AI assistant. Answer concisely and accurately. " +
    "When using tools, explain what you are doing. Rely on your in-weights knowledge when appropriate.",
  contextWindowMessages: 20,
  showMemoryPanel: false,
};

const DEFAULT_MODELS: ModelConfig[] = [
  // ── Google ────────────────────────────────────────────────────────────────
  // To discover exact model IDs for your account, run:
  //   curl https://generativelanguage.googleapis.com/v1beta/openai/models \
  //        -H "Authorization: Bearer YOUR_GEMINI_API_KEY"
  // Then update the `modelId` fields below to match.
  {
    id: "google_gemini_3_pro",
    name: "Gemini 3 Pro",
    modelId: "gemini-2.5-pro",        // TODO: replace with actual Gemini 3 Pro model ID
    provider: "google",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
    apiKey: "",
    contextWindow: 1000000,
    supportsPromptCaching: false,
    isActive: false,
  },
  {
    id: "google_gemini_3_deep_think",
    name: "Gemini 3 Deep Think",
    modelId: "gemini-2.5-pro-exp-03-25", // TODO: replace with actual Deep Think model ID
    provider: "google",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
    apiKey: "",
    contextWindow: 1000000,
    supportsPromptCaching: false,
    isActive: false,
  },
  {
    id: "google_gemini_25_pro",
    name: "Gemini 2.5 Pro",
    modelId: "gemini-2.5-pro",
    provider: "google",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
    apiKey: "",
    contextWindow: 1048576,
    supportsPromptCaching: false,
    isActive: false,
  },
  {
    id: "google_gemini_3_flash_lite",
    name: "Gemini 3 Flash-Lite",
    modelId: "gemini-2.0-flash-lite",  // TODO: replace with actual Gemini 3 Flash-Lite model ID
    provider: "google",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
    apiKey: "",
    contextWindow: 1000000,
    supportsPromptCaching: false,
    isActive: false,
  },

  // ── Anthropic ─────────────────────────────────────────────────────────────
  {
    id: "anthropic_claude_opus_4",
    name: "Claude 4 Opus",
    modelId: "claude-opus-4-6",
    provider: "anthropic",
    endpoint: "https://api.anthropic.com/v1",
    apiKey: "",
    contextWindow: 200000,
    supportsPromptCaching: true,
    isActive: false,
  },
  {
    id: "anthropic_claude_sonnet_46",
    name: "Claude Sonnet 4.6",
    modelId: "claude-sonnet-4-6",
    provider: "anthropic",
    endpoint: "https://api.anthropic.com/v1",
    apiKey: "",
    contextWindow: 200000,
    supportsPromptCaching: true,
    isActive: false,
  },
  {
    id: "anthropic_claude_haiku_45",
    name: "Claude Haiku 4.5",
    modelId: "claude-haiku-4-5-20251001",
    provider: "anthropic",
    endpoint: "https://api.anthropic.com/v1",
    apiKey: "",
    contextWindow: 200000,
    supportsPromptCaching: true,
    isActive: false,
  },

  // ── OpenAI ────────────────────────────────────────────────────────────────
  {
    id: "openai_gpt52",
    name: "GPT-5.2",
    modelId: "gpt-5.2",
    provider: "openai",
    endpoint: "https://api.openai.com/v1",
    apiKey: "",
    contextWindow: 128000,
    supportsPromptCaching: false,
    isActive: false,
  },
  {
    id: "openai_o3",
    name: "o3",
    modelId: "o3",
    provider: "openai",
    endpoint: "https://api.openai.com/v1",
    apiKey: "",
    contextWindow: 200000,
    supportsPromptCaching: false,
    isActive: false,
  },
  {
    id: "default_openai",
    name: "GPT-4o",
    modelId: "gpt-4o",
    provider: "openai",
    endpoint: "https://api.openai.com/v1",
    apiKey: "",
    contextWindow: 128000,
    supportsPromptCaching: false,
    isActive: true, // default active model
  },
  {
    id: "openai_gpt5_mini",
    name: "GPT-5 mini",
    modelId: "gpt-5-mini",
    provider: "openai",
    endpoint: "https://api.openai.com/v1",
    apiKey: "",
    contextWindow: 128000,
    supportsPromptCaching: false,
    isActive: false,
  },
];

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      models: DEFAULT_MODELS,
      settings: DEFAULT_SETTINGS,

      addModel: (model) =>
        set((state) => ({
          models: [
            ...state.models,
            { ...model, id: uid(), isActive: false },
          ],
        })),

      updateModel: (id, patch) =>
        set((state) => ({
          models: state.models.map((m) =>
            m.id === id ? { ...m, ...patch } : m
          ),
        })),

      removeModel: (id) =>
        set((state) => {
          const hadActive = state.models.find((m) => m.id === id)?.isActive;
          const remaining = state.models.filter((m) => m.id !== id);
          // If we just removed the active model, activate the first remaining
          if (hadActive && remaining.length > 0) {
            remaining[0] = { ...remaining[0], isActive: true };
          }
          return { models: remaining };
        }),

      setActiveModel: (id) =>
        set((state) => ({
          models: state.models.map((m) => ({ ...m, isActive: m.id === id })),
        })),

      activeModel: () => get().models.find((m) => m.isActive),

      updateSettings: (patch) =>
        set((state) => ({ settings: { ...state.settings, ...patch } })),
    }),
    {
      name: "omnimind-settings",
      version: 2,
      // When the schema version changes, merge DEFAULT_MODELS in while
      // preserving any API keys the user already entered for existing models.
      migrate: (persistedState, version) => {
        const old = persistedState as {
          models: ModelConfig[];
          settings: AppSettings;
        };
        if (version < 2) {
          const savedKeys = new Map(old.models.map((m) => [m.id, m.apiKey]));
          return {
            ...old,
            models: DEFAULT_MODELS.map((m) => ({
              ...m,
              apiKey: savedKeys.get(m.id) ?? m.apiKey,
            })),
          };
        }
        return old;
      },
      // Only persist models and settings; derive activeModel on the fly
      partialize: (state) => ({
        models: state.models,
        settings: state.settings,
      }),
    }
  )
);
