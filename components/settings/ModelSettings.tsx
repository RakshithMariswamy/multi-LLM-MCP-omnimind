"use client";

import { useState } from "react";
import { Plus, Trash2, Check, Server, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useSettingsStore } from "@/store/settingsStore";
import type { ModelConfig } from "@/types";
import { cn } from "@/lib/utils";

export function ModelSettings() {
  const { models, addModel, updateModel, removeModel, setActiveModel } =
    useSettingsStore();

  const [showForm, setShowForm] = useState(false);
  const EMPTY_FORM: Omit<ModelConfig, "id" | "isActive"> = {
    name: "",
    modelId: "",
    endpoint: "https://api.openai.com/v1",
    apiKey: "",
    contextWindow: 128000,
    supportsPromptCaching: false,
  };

  const [form, setForm] = useState<Omit<ModelConfig, "id" | "isActive">>(EMPTY_FORM);

  const handleAdd = () => {
    if (!form.name.trim() || !form.endpoint.trim()) return;
    // Strip empty modelId so the service falls back to name
    const { modelId, ...rest } = form;
    addModel(modelId?.trim() ? form : rest);
    setForm(EMPTY_FORM);
    setShowForm(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-zinc-200">Models</h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowForm((v) => !v)}
        >
          <Plus className="h-3.5 w-3.5" />
          Add Model
        </Button>
      </div>

      {/* Add model form */}
      {showForm && (
        <div className="rounded-xl border border-zinc-700/60 bg-zinc-800/50 p-4 space-y-3 animate-fade-in">
          <Input
            label="Display Name"
            placeholder="e.g. GPT-4o, Claude Sonnet"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
          <Input
            label="Model ID (optional)"
            placeholder="e.g. gpt-4o, claude-sonnet-4-6 — defaults to Display Name"
            value={form.modelId ?? ""}
            onChange={(e) =>
              setForm((f) => ({ ...f, modelId: e.target.value }))
            }
          />
          <Input
            label="API Endpoint"
            placeholder="https://api.openai.com/v1"
            value={form.endpoint}
            onChange={(e) =>
              setForm((f) => ({ ...f, endpoint: e.target.value }))
            }
          />
          <Input
            label="API Key"
            type="password"
            placeholder="sk-…"
            value={form.apiKey}
            onChange={(e) =>
              setForm((f) => ({ ...f, apiKey: e.target.value }))
            }
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Context Window (tokens)"
              type="number"
              value={form.contextWindow}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  contextWindow: Number(e.target.value),
                }))
              }
            />
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-zinc-400">
                Prompt Caching
              </label>
              <button
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    supportsPromptCaching: !f.supportsPromptCaching,
                  }))
                }
                className={cn(
                  "h-9 rounded-lg border px-3 text-sm transition-colors text-left",
                  form.supportsPromptCaching
                    ? "border-emerald-500 bg-emerald-900/20 text-emerald-400"
                    : "border-zinc-700 bg-zinc-800/80 text-zinc-500"
                )}
              >
                {form.supportsPromptCaching ? "Enabled" : "Disabled"}
              </button>
            </div>
          </div>
          <div className="flex gap-2 pt-1">
            <Button onClick={handleAdd} disabled={!form.name.trim()}>
              Save Model
            </Button>
            <Button variant="ghost" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Model list */}
      <div className="space-y-2">
        {models.map((model) => (
          <ModelCard
            key={model.id}
            model={model}
            onActivate={() => setActiveModel(model.id)}
            onRemove={() => removeModel(model.id)}
            onUpdate={(patch) => updateModel(model.id, patch)}
          />
        ))}
      </div>
    </div>
  );
}

function ModelCard({
  model,
  onActivate,
  onRemove,
  onUpdate,
}: {
  model: ModelConfig;
  onActivate: () => void;
  onRemove: () => void;
  onUpdate: (patch: Partial<ModelConfig>) => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<Omit<ModelConfig, "id" | "isActive">>({
    name: model.name,
    modelId: model.modelId ?? "",
    provider: model.provider ?? "",
    endpoint: model.endpoint,
    apiKey: model.apiKey,
    contextWindow: model.contextWindow,
    supportsPromptCaching: model.supportsPromptCaching,
  });

  const openEdit = () => {
    setDraft({
      name: model.name,
      modelId: model.modelId ?? "",
      provider: model.provider ?? "",
      endpoint: model.endpoint,
      apiKey: model.apiKey,
      contextWindow: model.contextWindow,
      supportsPromptCaching: model.supportsPromptCaching,
    });
    setIsEditing(true);
  };

  const saveEdit = () => {
    const { modelId, provider, ...rest } = draft;
    onUpdate({
      ...rest,
      ...(modelId?.trim() ? { modelId: modelId.trim() } : { modelId: undefined }),
      ...(provider?.trim() ? { provider: provider.trim() } : { provider: undefined }),
    });
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <div className="rounded-xl border border-blue-500/40 bg-blue-900/10 p-4 space-y-3 animate-fade-in">
        {/* Edit form header */}
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-blue-400 uppercase tracking-wide">
            Editing — {model.name}
          </p>
          <button
            onClick={() => setIsEditing(false)}
            className="text-zinc-500 hover:text-zinc-300 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <Input
          label="Display Name"
          value={draft.name}
          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
        />
        <Input
          label="Model ID"
          placeholder="e.g. gemini-2.5-pro — defaults to Display Name"
          value={draft.modelId ?? ""}
          onChange={(e) => setDraft((d) => ({ ...d, modelId: e.target.value }))}
        />
        <Input
          label="API Endpoint"
          value={draft.endpoint}
          onChange={(e) => setDraft((d) => ({ ...d, endpoint: e.target.value }))}
        />
        <Input
          label="API Key"
          type="password"
          placeholder="Leave blank to keep existing key"
          value={draft.apiKey}
          onChange={(e) => setDraft((d) => ({ ...d, apiKey: e.target.value }))}
        />
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Context Window (tokens)"
            type="number"
            value={draft.contextWindow}
            onChange={(e) =>
              setDraft((d) => ({ ...d, contextWindow: Number(e.target.value) }))
            }
          />
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-zinc-400">
              Prompt Caching
            </label>
            <button
              onClick={() =>
                setDraft((d) => ({
                  ...d,
                  supportsPromptCaching: !d.supportsPromptCaching,
                }))
              }
              className={cn(
                "h-9 rounded-lg border px-3 text-sm transition-colors text-left",
                draft.supportsPromptCaching
                  ? "border-emerald-500 bg-emerald-900/20 text-emerald-400"
                  : "border-zinc-700 bg-zinc-800/80 text-zinc-500"
              )}
            >
              {draft.supportsPromptCaching ? "Enabled" : "Disabled"}
            </button>
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <Button onClick={saveEdit} disabled={!draft.name.trim() || !draft.endpoint.trim()}>
            Save Changes
          </Button>
          <Button variant="ghost" onClick={() => setIsEditing(false)}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "rounded-xl border p-3 transition-colors",
        model.isActive
          ? "border-emerald-500/40 bg-emerald-900/10"
          : "border-zinc-700/60 bg-zinc-800/30"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={cn(
              "flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg",
              model.isActive
                ? "bg-emerald-500/20 text-emerald-400"
                : "bg-zinc-700/60 text-zinc-500"
            )}
          >
            <Server className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-zinc-100 truncate">
              {model.name}
            </p>
            {model.modelId && model.modelId !== model.name && (
              <p className="text-[10px] text-zinc-500 font-mono truncate">
                {model.modelId}
              </p>
            )}
            <p className="text-xs text-zinc-500 truncate">{model.endpoint}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {model.isActive && (
            <span className="text-xs text-emerald-400 flex items-center gap-1">
              <Check className="h-3 w-3" />
              Active
            </span>
          )}
          {!model.isActive && (
            <Button variant="ghost" size="sm" onClick={onActivate}>
              Set Active
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={openEdit}
            className="h-7 w-7"
            title="Edit model"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="danger"
            size="icon"
            onClick={onRemove}
            className="h-7 w-7"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* API key status */}
      <div className="mt-2.5">
        <button
          onClick={openEdit}
          className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
        >
          {model.apiKey ? "••••••••••• (click to update)" : "Click to set API key"}
        </button>
      </div>

      {/* Metadata badges */}
      <div className="mt-2 flex gap-1.5 flex-wrap">
        <span className="text-[10px] rounded-full bg-zinc-700/60 px-2 py-0.5 text-zinc-400">
          {(model.contextWindow / 1_000_000) >= 1
            ? `${(model.contextWindow / 1_000_000).toFixed(1)}M ctx`
            : `${(model.contextWindow / 1000).toFixed(0)}k ctx`}
        </span>
        {model.provider && (
          <span className="text-[10px] rounded-full bg-zinc-700/60 px-2 py-0.5 text-zinc-400 capitalize">
            {model.provider}
          </span>
        )}
        {model.supportsPromptCaching && (
          <span className="text-[10px] rounded-full bg-purple-900/40 border border-purple-700/30 px-2 py-0.5 text-purple-400">
            In-Cache
          </span>
        )}
      </div>
    </div>
  );
}
