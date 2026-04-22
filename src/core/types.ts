/**
 * OmniMind Core — Orchestrator Types
 * Central TypeScript interfaces for the OmniMind orchestration state machine.
 */

// ---------------------------------------------------------------------------
// Enums & Primitives
// ---------------------------------------------------------------------------

export type TaskComplexity = 'low' | 'medium' | 'high' | 'critical';

export type StateMachineState =
  | 'idle'
  | 'memory_retrieval'
  | 'context_assembly'
  | 'provider_selection'
  | 'llm_request'
  | 'tool_execution'
  | 'memory_sync'
  | 'response_finalization'
  | 'error_recovery';

export type ContextDepth = 'low' | 'medium' | 'high';

// ---------------------------------------------------------------------------
// Request / Response
// ---------------------------------------------------------------------------

export interface OrchestratorRequest {
  readonly query: string;
  readonly sessionId: string;
  readonly contextDepth: ContextDepth;
  readonly llmTarget?: string;
  readonly userId?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface OrchestratorResponse {
  readonly content: string;
  readonly toolsUsed: readonly string[];
  readonly memoriesInjected: number;
  readonly memoryUpdated: boolean;
  readonly providersUsed: readonly string[];
  readonly latencyMs: number;
  readonly tokenUsage: TokenUsage;
  readonly traceId: string;
}

export interface TokenUsage {
  readonly prompt: number;
  readonly completion: number;
  readonly cached?: number;
}

// ---------------------------------------------------------------------------
// Context Fragments
// ---------------------------------------------------------------------------

export type FragmentSource = 'stm' | 'ltm' | 'in_weights' | 'cache';

export interface ContextFragment {
  readonly id: string;
  readonly content: string;
  readonly source: FragmentSource;
  readonly relevanceScore: number;
  readonly timestamp: number;
  readonly tags: readonly string[];
  readonly tokenCount: number;
}

// ---------------------------------------------------------------------------
// State Machine
// ---------------------------------------------------------------------------

export interface StateMachineTransition {
  readonly from: StateMachineState;
  readonly to: StateMachineState;
  readonly trigger: string;
  readonly guard?: (ctx: OrchestratorContext) => boolean;
}

export interface OrchestratorContext {
  request: OrchestratorRequest;
  state: StateMachineState;
  fragments: ContextFragment[];
  toolResults: ToolExecutionResult[];
  selectedProvider: string | null;
  tokenBudget: number;
  tokenUsed: number;
  errors: Error[];
  metrics: RequestMetrics;
  traceId: string;
}

// ---------------------------------------------------------------------------
// Metrics & Observability
// ---------------------------------------------------------------------------

export interface RequestMetrics {
  startTime: number;
  memoryRetrievalMs?: number;
  contextAssemblyMs?: number;
  providerSelectionMs?: number;
  llmRequestMs?: number;
  toolExecutionMs?: number;
  memorySyncMs?: number;
  totalMs?: number;
}

export interface ToolExecutionResult {
  readonly toolName: string;
  readonly serverId: string;
  readonly result: unknown;
  readonly success: boolean;
  readonly latencyMs: number;
  readonly error?: string;
}

// ---------------------------------------------------------------------------
// Telemetry (OpenTelemetry span attributes)
// ---------------------------------------------------------------------------

export interface OmniMindSpanAttributes {
  'omnimind.session_id': string;
  'omnimind.model': string;
  'omnimind.provider': string;
  'omnimind.memory.fragments_retrieved': number;
  'omnimind.memory.tokens_injected': number;
  'omnimind.tools.count': number;
  'omnimind.tokens.prompt': number;
  'omnimind.tokens.completion': number;
  'omnimind.tokens.cached'?: number;
  'omnimind.latency.total_ms': number;
}
