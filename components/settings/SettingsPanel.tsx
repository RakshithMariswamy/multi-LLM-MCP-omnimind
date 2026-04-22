"use client";

import { useState } from "react";
import { X, Settings, Cpu, Plug, Brain, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { ModelSettings } from "./ModelSettings";
import { MCPSettings } from "./MCPSettings";
import { useSettingsStore } from "@/store/settingsStore";
import { cn } from "@/lib/utils";

type Tab = "models" | "mcp" | "memory" | "general";

const TABS: { id: Tab; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "models", label: "Models", Icon: Cpu },
  { id: "mcp", label: "MCP Servers", Icon: Plug },
  { id: "memory", label: "Memory", Icon: Brain },
  { id: "general", label: "General", Icon: Settings },
];

interface SettingsPanelProps {
  onClose: () => void;
}

export function SettingsPanel({ onClose }: SettingsPanelProps) {
  const [activeTab, setActiveTab] = useState<Tab>("models");
  const { settings, updateSettings } = useSettingsStore();

  return (
    // Backdrop
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Panel */}
      <div className="relative flex h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-700/60 bg-zinc-900 shadow-2xl animate-slide-in">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-zinc-400" />
            <h2 className="text-sm font-semibold text-zinc-100">Settings</h2>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* Sidebar nav */}
          <nav className="w-44 flex-shrink-0 border-r border-zinc-800 p-2 space-y-0.5">
            {TABS.map(({ id, label, Icon }) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={cn(
                  "w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
                  activeTab === id
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800/50"
                )}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </nav>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-5">
            {activeTab === "models" && <ModelSettings />}
            {activeTab === "mcp" && <MCPSettings />}
            {activeTab === "memory" && <MemorySettingsTab />}
            {activeTab === "general" && (
              <GeneralSettingsTab
                settings={settings}
                onChange={updateSettings}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Memory Settings Tab ───────────────────────────────────────────────────────

function MemorySettingsTab() {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-zinc-200 mb-3">
          Memory Architecture
        </h3>
        <div className="space-y-3">
          {[
            {
              tier: "Tier 1 — In-Context",
              color: "bg-blue-500",
              description:
                "The active session's message history. Automatically trimmed via sliding-window when approaching the model's context limit.",
            },
            {
              tier: "Tier 2 — External",
              color: "bg-emerald-500",
              description:
                "Facts saved to IndexedDB. Persists across browser refreshes. Use the Brain button in the chat input to save. Relevant memories are injected automatically.",
            },
            {
              tier: "Tier 3 — In-Weights",
              color: "bg-amber-500",
              description:
                "Knowledge baked into the model's weights during training. The system prompt instructs the model to leverage its internal knowledge.",
            },
            {
              tier: "Tier 4 — In-Cache",
              color: "bg-purple-500",
              description:
                "Prompt KV-cache on the provider side. Enabled per model via the 'Prompt Caching' toggle. Reduces latency for long system prompts. (Anthropic-compatible endpoints only.)",
            },
          ].map((item) => (
            <div
              key={item.tier}
              className="flex gap-3 rounded-xl border border-zinc-700/60 bg-zinc-800/30 p-3"
            >
              <div className={`mt-0.5 h-2.5 w-2.5 flex-shrink-0 rounded-full ${item.color}`} />
              <div>
                <p className="text-xs font-semibold text-zinc-200">
                  {item.tier}
                </p>
                <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">
                  {item.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── General Settings Tab ──────────────────────────────────────────────────────

function GeneralSettingsTab({
  settings,
  onChange,
}: {
  settings: import("@/types").AppSettings;
  onChange: (patch: Partial<import("@/types").AppSettings>) => void;
}) {
  return (
    <div className="space-y-5">
      <Textarea
        label="System Prompt"
        rows={6}
        value={settings.systemPrompt}
        onChange={(e) => onChange({ systemPrompt: e.target.value })}
        placeholder="You are a helpful assistant…"
      />

      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-zinc-400">
          Context Window (messages)
        </label>
        <div className="flex items-center gap-3">
          <input
            type="range"
            min={4}
            max={100}
            value={settings.contextWindowMessages}
            onChange={(e) =>
              onChange({ contextWindowMessages: Number(e.target.value) })
            }
            className="flex-1 accent-emerald-500"
          />
          <span className="text-sm text-zinc-300 w-8 text-right">
            {settings.contextWindowMessages}
          </span>
        </div>
        <p className="text-xs text-zinc-600">
          Maximum number of messages kept in the sliding context window.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-zinc-400">Theme</label>
        <div className="flex gap-2">
          {(["dark", "light", "system"] as const).map((t) => (
            <button
              key={t}
              onClick={() => onChange({ theme: t })}
              className={cn(
                "flex-1 rounded-lg border py-1.5 text-xs capitalize transition-colors",
                settings.theme === t
                  ? "border-emerald-500 bg-emerald-900/20 text-emerald-400"
                  : "border-zinc-700 text-zinc-500 hover:text-zinc-300"
              )}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
