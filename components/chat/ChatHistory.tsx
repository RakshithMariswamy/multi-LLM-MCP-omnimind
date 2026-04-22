"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { ArrowDown, Sparkles } from "lucide-react";
import { ChatBubble } from "./ChatBubble";
import type { Message } from "@/types";
import { cn } from "@/lib/utils";

interface ChatHistoryProps {
  messages: Message[];
  isGenerating: boolean;
}

export function ChatHistory({ messages, isGenerating }: ChatHistoryProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const [showScrollBtn, setShowScrollBtn] = useState(false);

  // Detect if user manually scrolled up (disable auto-scroll)
  const handleScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    setAutoScroll(atBottom);
    setShowScrollBtn(!atBottom && messages.length > 0);
  }, [messages.length]);

  // Auto-scroll when new content arrives (only if user hasn't scrolled up)
  useEffect(() => {
    if (autoScroll) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, autoScroll]);

  const scrollToBottom = () => {
    setAutoScroll(true);
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Empty state
  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-4 text-center select-none">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg shadow-emerald-900/30">
          <Sparkles className="h-8 w-8 text-white" />
        </div>
        <div>
          <h2 className="text-2xl font-semibold text-zinc-100 mb-2">
            How can I help you?
          </h2>
          <p className="text-sm text-zinc-500 max-w-sm">
            Ask anything — I can reason, use tools, remember facts across
            sessions, and adapt to your preferences.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 w-full max-w-sm">
          {[
            "Explain quantum computing",
            "Write a Python script",
            "Summarize this document",
            "Debug my code",
          ].map((suggestion) => (
            <button
              key={suggestion}
              className="rounded-xl border border-zinc-700/60 bg-zinc-800/50 px-3 py-2.5 text-xs text-zinc-400 hover:text-zinc-100 hover:border-zinc-600 hover:bg-zinc-700/50 transition-all text-left"
            >
              {suggestion}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex-1 min-h-0">
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="h-full overflow-y-auto py-4 space-y-1 scroll-smooth"
      >
        {messages.map((msg) => (
          <ChatBubble key={msg.id} message={msg} />
        ))}

        {/* Loading skeleton when waiting for first token */}
        {isGenerating &&
          messages[messages.length - 1]?.role === "user" && (
            <div className="flex items-start gap-3 px-4 py-3 animate-fade-in">
              <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600">
                <span className="text-xs font-bold text-white">AI</span>
              </div>
              <div className="mt-2 flex gap-1">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className={cn(
                      "h-2 rounded-full bg-zinc-600 animate-pulse",
                      i === 0 ? "w-12" : i === 1 ? "w-8" : "w-16"
                    )}
                    style={{ animationDelay: `${i * 150}ms` }}
                  />
                ))}
              </div>
            </div>
          )}

        <div ref={bottomRef} className="h-4" />
      </div>

      {/* Scroll-to-bottom button */}
      {showScrollBtn && (
        <button
          onClick={scrollToBottom}
          className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-1.5 rounded-full bg-zinc-800 border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-700 shadow-lg transition-all animate-fade-in"
        >
          <ArrowDown className="h-3.5 w-3.5" />
          Scroll to bottom
        </button>
      )}
    </div>
  );
}
