"use client";

import { useRef, useCallback, type KeyboardEvent, useState } from "react";
import { Send, Square, RotateCcw, Brain } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { useMemory } from "@/hooks/useMemory";

interface ChatInputProps {
  onSend: (message: string) => void;
  onStop: () => void;
  onRegenerate: () => void;
  isGenerating: boolean;
  disabled?: boolean;
}

export function ChatInput({
  onSend,
  onStop,
  onRegenerate,
  isGenerating,
  disabled,
}: ChatInputProps) {
  const [value, setValue] = useState("");
  const [savePrompt, setSavePrompt] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { saveMemory } = useMemory();

  // Auto-resize textarea
  const resize = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  };

  const handleSend = useCallback(() => {
    const trimmed = value.trim();
    if (!trimmed || isGenerating) return;
    onSend(trimmed);
    setValue("");
    // Reset height
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  }, [value, isGenerating, onSend]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // "Save to Memory" shortcut — saves the current input as an external memory entry
  const handleSaveToMemory = async () => {
    const trimmed = value.trim();
    if (!trimmed) return;
    await saveMemory(trimmed, ["manual"]);
    setSavePrompt(true);
    setTimeout(() => setSavePrompt(false), 2000);
  };

  return (
    <div className="border-t border-zinc-800 bg-zinc-950 px-4 py-3">
      {/* Save to memory toast */}
      {savePrompt && (
        <div className="mb-2 flex items-center gap-2 rounded-lg bg-emerald-900/30 border border-emerald-700/40 px-3 py-1.5 text-xs text-emerald-400 animate-fade-in">
          <Brain className="h-3.5 w-3.5" />
          Saved to long-term memory
        </div>
      )}

      <div className="flex items-end gap-2 rounded-2xl border border-zinc-700/60 bg-zinc-900 px-3 py-2 focus-within:border-zinc-600 transition-colors">
        {/* Textarea */}
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            resize();
          }}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder="Message OmniMind… (Shift+Enter for newline)"
          rows={1}
          className={cn(
            "flex-1 resize-none bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500",
            "focus:outline-none leading-relaxed max-h-[200px] min-h-[24px] py-1",
            "disabled:opacity-50 disabled:cursor-not-allowed"
          )}
        />

        {/* Action buttons */}
        <div className="flex items-center gap-1 mb-0.5">
          {/* Save to memory */}
          <Button
            variant="ghost"
            size="icon"
            onClick={handleSaveToMemory}
            disabled={!value.trim() || isGenerating}
            title="Save to long-term memory (External Memory)"
            className="h-7 w-7"
          >
            <Brain className="h-4 w-4" />
          </Button>

          {/* Regenerate */}
          {!isGenerating && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onRegenerate}
              title="Regenerate last response"
              className="h-7 w-7"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          )}

          {/* Send / Stop */}
          {isGenerating ? (
            <Button
              variant="danger"
              size="icon"
              onClick={onStop}
              className="h-7 w-7"
              title="Stop generating"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </Button>
          ) : (
            <Button
              size="icon"
              onClick={handleSend}
              disabled={!value.trim() || disabled}
              className="h-7 w-7"
              title="Send message (Enter)"
            >
              <Send className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      <p className="mt-1.5 text-center text-[10px] text-zinc-600">
        OmniMind may make mistakes. Verify important information.
      </p>
    </div>
  );
}
