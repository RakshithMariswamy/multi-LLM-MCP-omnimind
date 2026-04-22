"use client";

import { X, MessageSquare, Brain, Layers, Zap, Radio, Wrench, CheckCircle2, AlertCircle, Clock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { usePipelineStore, STAGE_ORDER } from "@/store/pipelineStore";
import { useChatStore } from "@/store/chatStore";
import type { PipelineStage } from "@/store/pipelineStore";
import { cn } from "@/lib/utils";

// ── Step definitions ─────────────────────────────────────────────────────────

interface StepDef {
  id: PipelineStage;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const STEPS: StepDef[] = [
  { id: "memory",     label: "Memory Search",    Icon: Brain         },
  { id: "context",    label: "Context Window",   Icon: Layers        },
  { id: "requesting", label: "API Request",      Icon: Zap           },
  { id: "streaming",  label: "Streaming",        Icon: Radio         },
  { id: "tools",      label: "Tool Calls",       Icon: Wrench        },
  { id: "done",       label: "Response Complete",Icon: CheckCircle2  },
];

// ── Status helpers ───────────────────────────────────────────────────────────

type StepStatus = "pending" | "active" | "done" | "error" | "skipped";

function getStepStatus(
  stepId: PipelineStage,
  currentStage: PipelineStage,
  errorStage: PipelineStage | null,
  hasTools: boolean
): StepStatus {
  if (currentStage === "idle") return "pending";

  // Tools step is skipped if no tools ran and it's not the current stage
  if (stepId === "tools" && !hasTools && currentStage !== "tools") return "skipped";

  if (currentStage === "error" && errorStage === stepId) return "error";

  const currentIdx = STAGE_ORDER.indexOf(currentStage === "error" ? (errorStage ?? "done") : currentStage);
  const stepIdx    = STAGE_ORDER.indexOf(stepId);

  if (stepIdx < currentIdx) return "done";
  if (stepIdx === currentIdx) {
    return currentStage === "error" ? "error" : "active";
  }
  return "pending";
}

const STATUS_DOT: Record<StepStatus, string> = {
  pending: "bg-zinc-600",
  active:  "bg-amber-400 animate-pulse shadow-amber-400/40 shadow-md",
  done:    "bg-emerald-500",
  error:   "bg-red-500",
  skipped: "bg-zinc-700",
};

const STATUS_BORDER: Record<StepStatus, string> = {
  pending: "border-zinc-700/60 bg-zinc-800/20",
  active:  "border-amber-500/40 bg-amber-900/10",
  done:    "border-emerald-500/20 bg-emerald-900/5",
  error:   "border-red-500/30 bg-red-900/10",
  skipped: "border-zinc-800/40 bg-zinc-800/10 opacity-40",
};

const STATUS_ICON: Record<StepStatus, string> = {
  pending: "text-zinc-600",
  active:  "text-amber-400",
  done:    "text-emerald-400",
  error:   "text-red-400",
  skipped: "text-zinc-700",
};

// ── Metric helpers ───────────────────────────────────────────────────────────

function fmtTokens(n: number): string {
  return n >= 1_000_000
    ? `${(n / 1_000_000).toFixed(1)}M`
    : n >= 1000
    ? `${(n / 1000).toFixed(0)}k`
    : `${n}`;
}

function fmtMs(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`;
}

function hostOf(url: string): string {
  try { return new URL(url).hostname; }
  catch { return url; }
}

// ── Per-step detail renderer ─────────────────────────────────────────────────

function StepDetails({ stepId }: { stepId: PipelineStage }) {
  const p = usePipelineStore();
  const messages = useChatStore((s) =>
    s.sessions.find((sess) => sess.id === s.activeSessionId)?.messages ?? []
  );

  // Live streaming token estimate from chat store
  const streamingMsg = messages.findLast?.((m) => m.role === "assistant" && m.isStreaming);
  const liveTokens = streamingMsg
    ? Math.ceil((streamingMsg.content ?? "").length / 4)
    : null;

  switch (stepId) {
    case "memory":
      return p.memoriesTotal > 0 || p.memoriesInjected > 0 ? (
        <div className="space-y-0.5">
          <Row label="Searched" value={`${p.memoriesTotal} stored`} />
          <Row label="Injected" value={p.memoriesInjected > 0 ? `${p.memoriesInjected} match${p.memoriesInjected > 1 ? "es" : ""}` : "none"} highlight={p.memoriesInjected > 0} />
        </div>
      ) : null;

    case "context":
      return p.messagesInSession > 0 ? (
        <div className="space-y-0.5">
          <Row
            label="Messages"
            value={
              p.messagesAfterTrim < p.messagesInSession
                ? `${p.messagesInSession} → ${p.messagesAfterTrim} (trimmed)`
                : `${p.messagesInSession} kept`
            }
            warn={p.messagesAfterTrim < p.messagesInSession}
          />
          <Row
            label="Tokens"
            value={`~${fmtTokens(p.tokenEstimate)} / ${fmtTokens(p.contextBudget)} (${Math.round((p.tokenEstimate / p.contextBudget) * 100)}%)`}
          />
        </div>
      ) : null;

    case "requesting":
      return p.modelName ? (
        <div className="space-y-0.5">
          <Row label="Model" value={p.modelId || p.modelName} mono />
          {p.provider && <Row label="Provider" value={p.provider} />}
          <Row label="Endpoint" value={hostOf(p.endpoint)} mono />
          <Row label="Caching" value={p.promptCaching ? "enabled" : "disabled"} highlight={p.promptCaching} />
        </div>
      ) : null;

    case "streaming":
      return (
        <div className="space-y-0.5">
          {p.firstTokenMs !== null && (
            <Row label="First token" value={fmtMs(p.firstTokenMs)} />
          )}
          {liveTokens !== null ? (
            <Row label="Tokens" value={`~${liveTokens} (live)`} highlight />
          ) : p.stage === "done" || p.stage === "tools" ? (
            <Row label="Tokens" value="complete" />
          ) : null}
        </div>
      );

    case "tools":
      return p.toolsExecuted.length > 0 ? (
        <div className="space-y-0.5">
          <Row label="Rounds" value={`${p.toolRound} / 5`} />
          {p.toolsExecuted.map((name, i) => (
            <div key={i} className="flex items-center gap-1.5 mt-1">
              <span className="h-1 w-1 rounded-full bg-zinc-600 flex-shrink-0" />
              <span className="font-mono text-[10px] text-zinc-400">{name}</span>
            </div>
          ))}
        </div>
      ) : null;

    case "done":
      return p.durationMs !== null ? (
        <div className="space-y-0.5">
          <Row label="Total time" value={fmtMs(p.durationMs)} highlight />
        </div>
      ) : null;

    default:
      return null;
  }
}

function Row({
  label,
  value,
  mono = false,
  highlight = false,
  warn = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
  highlight?: boolean;
  warn?: boolean;
}) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className="text-[10px] text-zinc-600 w-16 flex-shrink-0">{label}</span>
      <span
        className={cn(
          "text-[10px] leading-tight",
          mono && "font-mono",
          highlight && "text-emerald-400",
          warn && "text-amber-400",
          !highlight && !warn && "text-zinc-400"
        )}
      >
        {value}
      </span>
    </div>
  );
}

// ── Main panel ───────────────────────────────────────────────────────────────

export function RequestFlowPanel({ onClose }: { onClose: () => void }) {
  const { stage, errorStage, startedAt, userInput, toolsExecuted, errorMessage } =
    usePipelineStore();

  const hasTools = toolsExecuted.length > 0;
  const isIdle = stage === "idle";

  return (
    <div className="flex w-72 flex-shrink-0 flex-col border-l border-zinc-800 bg-zinc-950 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <div
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              stage === "idle" || stage === "done" ? "bg-zinc-600" :
              stage === "error" ? "bg-red-500" :
              "bg-amber-400 animate-pulse"
            )}
          />
          <span className="text-xs font-semibold text-zinc-200">Request Flow</span>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} className="h-6 w-6">
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        {isIdle ? (
          <div className="flex flex-col items-center justify-center h-full py-12 text-center">
            <Radio className="h-8 w-8 text-zinc-700 mb-3" />
            <p className="text-xs text-zinc-500">Send a message to see</p>
            <p className="text-xs text-zinc-600">the request pipeline</p>
          </div>
        ) : (
          <div className="space-y-1">
            {/* User input card */}
            {userInput && (
              <>
                <div className="rounded-xl border border-blue-500/20 bg-blue-900/10 p-2.5">
                  <div className="flex items-center gap-2 mb-1.5">
                    <MessageSquare className="h-3.5 w-3.5 text-blue-400 flex-shrink-0" />
                    <span className="text-[11px] font-semibold text-blue-300">User Input</span>
                  </div>
                  <p className="text-[10px] text-zinc-400 leading-relaxed line-clamp-2 font-mono">
                    {userInput.length > 120 ? userInput.slice(0, 120) + "…" : userInput}
                  </p>
                  <p className="text-[10px] text-zinc-600 mt-1">
                    {userInput.length} chars
                  </p>
                </div>
                {/* Connector */}
                <Connector />
              </>
            )}

            {/* Pipeline steps */}
            {STEPS.map((step, i) => {
              const status = getStepStatus(step.id, stage, errorStage, hasTools);
              const isLast = i === STEPS.length - 1;

              return (
                <div key={step.id}>
                  <div
                    className={cn(
                      "rounded-xl border p-2.5 transition-all duration-300",
                      STATUS_BORDER[status]
                    )}
                  >
                    {/* Step header */}
                    <div className="flex items-center gap-2 mb-1">
                      <div className={cn("h-2 w-2 rounded-full flex-shrink-0", STATUS_DOT[status])} />
                      <step.Icon className={cn("h-3.5 w-3.5 flex-shrink-0", STATUS_ICON[status])} />
                      <span
                        className={cn(
                          "text-[11px] font-semibold flex-1",
                          status === "active"  && "text-amber-300",
                          status === "done"    && "text-zinc-200",
                          status === "error"   && "text-red-300",
                          status === "pending" && "text-zinc-500",
                          status === "skipped" && "text-zinc-600"
                        )}
                      >
                        {step.label}
                      </span>
                      {status === "done" && (
                        <CheckCircle2 className="h-3 w-3 text-emerald-500 flex-shrink-0" />
                      )}
                      {status === "active" && (
                        <Clock className="h-3 w-3 text-amber-400 flex-shrink-0 animate-spin" style={{ animationDuration: "2s" }} />
                      )}
                      {status === "error" && (
                        <AlertCircle className="h-3 w-3 text-red-400 flex-shrink-0" />
                      )}
                      {status === "skipped" && (
                        <span className="text-[9px] text-zinc-600 flex-shrink-0">skipped</span>
                      )}
                    </div>

                    {/* Step details */}
                    {status !== "pending" && status !== "skipped" && (
                      <div className="pl-4 mt-1">
                        <StepDetails stepId={step.id} />
                        {status === "error" && errorMessage && (
                          <p className="text-[10px] text-red-400 mt-1 leading-relaxed">
                            {errorMessage.slice(0, 100)}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Connector between steps */}
                  {!isLast && <Connector active={status === "active" || status === "done"} />}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer — elapsed time while running */}
      {!isIdle && stage !== "done" && stage !== "error" && startedAt !== null && (
        <ElapsedTimer startedAt={startedAt} />
      )}
    </div>
  );
}

// ── Sub-components ───────────────────────────────────────────────────────────

function Connector({ active = true }: { active?: boolean }) {
  return (
    <div className="flex justify-start pl-[18px] py-0.5">
      <div
        className={cn(
          "w-px h-3 transition-colors",
          active ? "bg-zinc-600" : "bg-zinc-800"
        )}
      />
    </div>
  );
}

function ElapsedTimer({ startedAt }: { startedAt: number }) {
  // Simple elapsed display using CSS animation trick — avoids useEffect interval
  const elapsed = Date.now() - startedAt;
  return (
    <div className="border-t border-zinc-800 px-4 py-2">
      <p className="text-[10px] text-zinc-600 text-center">
        Elapsed: {fmtMs(elapsed)}
      </p>
    </div>
  );
}
