/**
 * memoryService.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * MEMORY TIER — EXTERNAL MEMORY (persistence layer)
 *
 * Uses IndexedDB (via the `idb` library) as the durable backing store for
 * MemoryEntry objects.  This ensures memories survive page refreshes and even
 * browser restarts — unlike plain in-memory state.
 *
 * On first load, `hydrateMemoryStore()` should be called to sync IndexedDB
 * → Zustand store so the UI can access them reactively.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { openDB, type IDBPDatabase } from "idb";
import type { MemoryEntry } from "@/types";

const DB_NAME = "omnimind_memory";
const DB_VERSION = 1;
const STORE_NAME = "memories";

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDB(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex("timestamp", "metadata.timestamp");
        }
      },
    });
  }
  return dbPromise;
}

/** Persist a new memory entry to IndexedDB */
export async function saveMemoryToDB(entry: MemoryEntry): Promise<void> {
  const db = await getDB();
  await db.put(STORE_NAME, entry);
}

/** Remove a memory entry from IndexedDB */
export async function deleteMemoryFromDB(id: string): Promise<void> {
  const db = await getDB();
  await db.delete(STORE_NAME, id);
}

/** Load all memories from IndexedDB (called on app startup) */
export async function loadAllMemories(): Promise<MemoryEntry[]> {
  const db = await getDB();
  return db.getAll(STORE_NAME);
}

/** Clear all memories from IndexedDB */
export async function clearAllMemories(): Promise<void> {
  const db = await getDB();
  await db.clear(STORE_NAME);
}

/**
 * Hydrate the Zustand memory store from IndexedDB.
 * Call this once at app startup (e.g., in a useEffect in the root layout).
 */
export async function hydrateMemoryStore(
  setMemories: (entries: MemoryEntry[]) => void
): Promise<void> {
  try {
    const entries = await loadAllMemories();
    // Sort newest first
    entries.sort(
      (a, b) =>
        new Date(b.metadata.timestamp).getTime() -
        new Date(a.metadata.timestamp).getTime()
    );
    setMemories(entries);
  } catch (err) {
    console.error("[MemoryService] Failed to hydrate memory store:", err);
  }
}
