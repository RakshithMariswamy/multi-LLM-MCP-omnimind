"use client";

import { Settings, Brain, Menu, Cpu, Zap, Activity } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useSettingsStore } from "@/store/settingsStore";
import { useChatStore } from "@/store/chatStore";
import { cn } from "@/lib/utils";

interface HeaderProps {
  onToggleSidebar: () => void;
  onOpenSettings: () => void;
  onToggleMemory: () => void;
  memoryOpen: boolean;
  onToggleFlow: () => void;
  flowOpen: boolean;
}

export function Header({
  onToggleSidebar,
  onOpenSettings,
  onToggleMemory,
  memoryOpen,
  onToggleFlow,
  flowOpen,
}: HeaderProps) {
  const { activeModel } = useSettingsStore();
  const { isGenerating } = useChatStore();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const model = mounted ? activeModel() : undefined;

  return (
    <header className="flex h-12 flex-shrink-0 items-center justify-between border-b border-zinc-800 bg-zinc-950/90 px-3 backdrop-blur-sm">
      {/* Left: sidebar toggle */}
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleSidebar}
          className="h-7 w-7"
          title="Toggle sidebar"
        >
          <Menu className="h-4 w-4" />
        </Button>
      </div>

      {/* Center: active model indicator */}
      <div className="flex items-center gap-2">
        {model ? (
          <div className="flex items-center gap-1.5 rounded-full border border-zinc-700/60 bg-zinc-800/60 px-3 py-1">
            <div
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                isGenerating
                  ? "bg-amber-400 animate-pulse"
                  : "bg-emerald-400"
              )}
            />
            <span className="text-xs font-medium text-zinc-300">
              {model.name}
            </span>
            {model.supportsPromptCaching && (
              <Zap
                className="h-3 w-3 text-purple-400"
                aria-label="Prompt caching enabled (In-Cache Memory)"
              />
            )}
            {isGenerating && (
              <span className="text-[10px] text-amber-400">thinking…</span>
            )}
          </div>
        ) : (
          <button
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 rounded-full border border-dashed border-zinc-700 px-3 py-1 text-xs text-zinc-500 hover:text-zinc-300 hover:border-zinc-600 transition-colors"
          >
            <Cpu className="h-3 w-3" />
            Configure model
          </button>
        )}
      </div>

      {/* Right: flow + memory + settings */}
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleFlow}
          className={cn(
            "h-7 w-7",
            flowOpen && "bg-zinc-800 text-amber-400"
          )}
          title="Request flow"
        >
          <Activity className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleMemory}
          className={cn(
            "h-7 w-7",
            memoryOpen && "bg-zinc-800 text-emerald-400"
          )}
          title="Long-term memory"
        >
          <Brain className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={onOpenSettings}
          className="h-7 w-7"
          title="Settings"
        >
          <Settings className="h-4 w-4" />
        </Button>
      </div>
    </header>
  );
}
