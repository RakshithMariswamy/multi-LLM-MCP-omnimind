"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";
import { Copy, Check, Wrench } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { TypingIndicator } from "./TypingIndicator";
import type { Message } from "@/types";

interface ChatBubbleProps {
  message: Message;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      onClick={copy}
      className="absolute right-2 top-2 p-1.5 rounded-md bg-zinc-700/80 hover:bg-zinc-600 transition-colors opacity-0 group-hover:opacity-100"
      aria-label="Copy code"
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-emerald-400" />
      ) : (
        <Copy className="h-3.5 w-3.5 text-zinc-400" />
      )}
    </button>
  );
}

export function ChatBubble({ message }: ChatBubbleProps) {
  const isUser = message.role === "user";
  const isTool = message.role === "tool";
  const isAssistant = message.role === "assistant";

  // ── Tool result message ──────────────────────────────────────────────────
  if (isTool) {
    return (
      <div className="flex items-start gap-3 animate-fade-in px-4 py-2">
        <div className="mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-amber-500/20 border border-amber-500/30">
          <Wrench className="h-3.5 w-3.5 text-amber-400" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs text-amber-400 font-medium mb-1">Tool Result</p>
          <pre className="text-xs text-zinc-400 font-mono bg-zinc-800/60 rounded-lg p-2.5 overflow-x-auto whitespace-pre-wrap break-words">
            {message.content}
          </pre>
        </div>
      </div>
    );
  }

  // ── User message ─────────────────────────────────────────────────────────
  if (isUser) {
    return (
      <div className="flex justify-end px-4 py-2 animate-fade-in">
        <div className="max-w-[80%] rounded-2xl rounded-tr-sm bg-emerald-600 px-4 py-2.5 text-sm text-white leading-relaxed shadow-sm">
          {message.content}
        </div>
      </div>
    );
  }

  // ── Assistant message ────────────────────────────────────────────────────
  return (
    <div className="flex items-start gap-3 px-4 py-3 animate-fade-in group">
      {/* Avatar */}
      <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 shadow-sm">
        <span className="text-xs font-bold text-white">AI</span>
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0 prose prose-invert prose-sm max-w-none">
        {isAssistant && message.isStreaming && !message.content ? (
          <TypingIndicator />
        ) : (
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              // Syntax-highlighted code blocks
              code({ className, children, ...props }) {
                const match = /language-(\w+)/.exec(className ?? "");
                const isBlock = match !== null;
                if (isBlock) {
                  return (
                    <div className="group relative my-3 rounded-xl overflow-hidden border border-zinc-700/60">
                      <div className="flex items-center justify-between bg-zinc-800 px-4 py-1.5 text-xs text-zinc-400">
                        <span>{match[1]}</span>
                        <CopyButton text={String(children).replace(/\n$/, "")} />
                      </div>
                      <SyntaxHighlighter
                        style={oneDark}
                        language={match[1]}
                        PreTag="div"
                        customStyle={{
                          margin: 0,
                          borderRadius: 0,
                          background: "rgba(24,24,27,0.8)",
                          fontSize: "0.8rem",
                        }}
                      >
                        {String(children).replace(/\n$/, "")}
                      </SyntaxHighlighter>
                    </div>
                  );
                }
                return (
                  <code
                    className={cn(
                      "rounded px-1.5 py-0.5 font-mono text-xs bg-zinc-700/60 text-emerald-300",
                      className
                    )}
                    {...props}
                  >
                    {children}
                  </code>
                );
              },
              // Tool call display
              p: ({ children }) => (
                <p className="leading-relaxed mb-3 last:mb-0 text-zinc-100">
                  {children}
                </p>
              ),
              ul: ({ children }) => (
                <ul className="my-2 ml-4 space-y-1 list-disc marker:text-zinc-500">
                  {children}
                </ul>
              ),
              ol: ({ children }) => (
                <ol className="my-2 ml-4 space-y-1 list-decimal marker:text-zinc-500">
                  {children}
                </ol>
              ),
              li: ({ children }) => (
                <li className="text-zinc-200 leading-relaxed">{children}</li>
              ),
              blockquote: ({ children }) => (
                <blockquote className="border-l-2 border-emerald-500 pl-3 my-3 text-zinc-400 italic">
                  {children}
                </blockquote>
              ),
              h1: ({ children }) => (
                <h1 className="text-lg font-semibold text-zinc-100 mt-4 mb-2">
                  {children}
                </h1>
              ),
              h2: ({ children }) => (
                <h2 className="text-base font-semibold text-zinc-100 mt-3 mb-1.5">
                  {children}
                </h2>
              ),
              h3: ({ children }) => (
                <h3 className="text-sm font-semibold text-zinc-200 mt-2 mb-1">
                  {children}
                </h3>
              ),
              table: ({ children }) => (
                <div className="overflow-x-auto my-3">
                  <table className="w-full text-xs border-collapse border border-zinc-700/60 rounded-lg overflow-hidden">
                    {children}
                  </table>
                </div>
              ),
              th: ({ children }) => (
                <th className="bg-zinc-800 border border-zinc-700/60 px-3 py-1.5 text-left text-zinc-300 font-medium">
                  {children}
                </th>
              ),
              td: ({ children }) => (
                <td className="border border-zinc-700/40 px-3 py-1.5 text-zinc-400">
                  {children}
                </td>
              ),
            }}
          >
            {message.content}
          </ReactMarkdown>
        )}

        {/* Tool call badges */}
        {message.tool_calls && message.tool_calls.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {message.tool_calls.map((tc) => (
              <span
                key={tc.id}
                className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-500/25 px-2.5 py-0.5 text-xs text-amber-400"
              >
                <Wrench className="h-3 w-3" />
                {tc.function.name}
              </span>
            ))}
          </div>
        )}

        {/* Streaming cursor */}
        {message.isStreaming && message.content && (
          <span className="inline-block h-4 w-0.5 bg-zinc-400 animate-blink ml-0.5 align-text-bottom" />
        )}
      </div>
    </div>
  );
}
