/**
 * useMemory.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Hook that bridges the memory store ↔ IndexedDB (memoryService).
 * Handles hydration on mount and provides save / delete helpers that keep
 * both the in-memory Zustand store and the persistent IndexedDB in sync.
 * ─────────────────────────────────────────────────────────────────────────────
 */

"use client";

import { useEffect, useCallback } from "react";
import { useMemoryStore } from "@/store/memoryStore";
import {
  saveMemoryToDB,
  deleteMemoryFromDB,
  hydrateMemoryStore,
} from "@/services/memoryService";
import type { MemoryEntry } from "@/types";

export function useMemory() {
  const { memories, addMemory, removeMemory, setMemories, searchMemories } =
    useMemoryStore();

  // ── Hydrate from IndexedDB on first mount ──────────────────────────────
  useEffect(() => {
    hydrateMemoryStore(setMemories);
  }, [setMemories]);

  // ── Save: write to store + IndexedDB ──────────────────────────────────
  const saveMemory = useCallback(
    async (content: string, tags?: string[]): Promise<MemoryEntry> => {
      const entry = addMemory(content, tags);
      await saveMemoryToDB(entry);
      return entry;
    },
    [addMemory]
  );

  // ── Delete: remove from store + IndexedDB ─────────────────────────────
  const deleteMemory = useCallback(
    async (id: string): Promise<void> => {
      removeMemory(id);
      await deleteMemoryFromDB(id);
    },
    [removeMemory]
  );

  return {
    memories,
    saveMemory,
    deleteMemory,
    searchMemories,
  };
}
