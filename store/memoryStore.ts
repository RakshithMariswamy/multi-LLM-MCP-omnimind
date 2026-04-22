/**
 * memoryStore.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Zustand store for MCP servers and External Memory entries.
 *
 * MEMORY TIER — EXTERNAL MEMORY:
 *   MemoryEntry objects are stored in IndexedDB (via the memoryService) AND
 *   kept in this store for fast in-session access.  On app startup the store
 *   is hydrated from IndexedDB so memories persist across browser refreshes.
 *
 * MEMORY TIER — IN-CACHE:
 *   Cache-control metadata (headers to send) is stored here and applied by
 *   the AI service when building the API request.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { create } from "zustand";
import type { MemoryEntry, MCPServer } from "@/types";
import { uid } from "@/lib/utils";

interface MemoryState {
  /** External long-term memories hydrated from IndexedDB */
  memories: MemoryEntry[];
  /** MCP servers registered by the user */
  mcpServers: MCPServer[];

  // External memory actions
  addMemory: (content: string, tags?: string[]) => MemoryEntry;
  removeMemory: (id: string) => void;
  setMemories: (entries: MemoryEntry[]) => void;
  searchMemories: (query: string) => MemoryEntry[];

  // MCP server actions
  addMCPServer: (url: string, name: string) => MCPServer;
  removeMCPServer: (id: string) => void;
  updateMCPServer: (id: string, patch: Partial<MCPServer>) => void;
  getMCPTools: () => MCPServer["tools"];
}

export const useMemoryStore = create<MemoryState>()((set, get) => ({
  memories: [],
  mcpServers: [],

  // ── External Memory ──────────────────────────────────────────────────────

  addMemory: (content, tags) => {
    const entry: MemoryEntry = {
      id: `mem_${uid()}`,
      content,
      metadata: {
        timestamp: new Date().toISOString(),
        type: "external",
        tags: tags ?? [],
      },
    };
    set((state) => ({ memories: [entry, ...state.memories] }));
    return entry;
  },

  removeMemory: (id) =>
    set((state) => ({ memories: state.memories.filter((m) => m.id !== id) })),

  setMemories: (entries) => set({ memories: entries }),

  /**
   * Simple keyword search across memory content (case-insensitive).
   * For production you would swap this with a vector similarity search.
   */
  searchMemories: (query) => {
    const q = query.toLowerCase();
    return get().memories.filter((m) =>
      m.content.toLowerCase().includes(q)
    );
  },

  // ── MCP Servers ──────────────────────────────────────────────────────────

  addMCPServer: (url, name) => {
    const server: MCPServer = {
      id: uid(),
      url,
      name,
      status: "disconnected",
      tools: [],
    };
    set((state) => ({ mcpServers: [...state.mcpServers, server] }));
    return server;
  },

  removeMCPServer: (id) =>
    set((state) => ({
      mcpServers: state.mcpServers.filter((s) => s.id !== id),
    })),

  updateMCPServer: (id, patch) =>
    set((state) => ({
      mcpServers: state.mcpServers.map((s) =>
        s.id === id ? { ...s, ...patch } : s
      ),
    })),

  /** Flatten all tools from all connected MCP servers into a single list */
  getMCPTools: () =>
    get()
      .mcpServers.filter((s) => s.status === "connected")
      .flatMap((s) => s.tools),
}));
