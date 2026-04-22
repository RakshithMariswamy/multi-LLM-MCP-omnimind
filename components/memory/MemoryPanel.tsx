"use client";

import { useState } from "react";
import { Brain, Trash2, Search, X, Tag } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useMemory } from "@/hooks/useMemory";
import type { MemoryEntry } from "@/types";
import { cn } from "@/lib/utils";

interface MemoryPanelProps {
  onClose: () => void;
}

export function MemoryPanel({ onClose }: MemoryPanelProps) {
  const { memories, deleteMemory, saveMemory } = useMemory();
  const [query, setQuery] = useState("");
  const [newMemory, setNewMemory] = useState("");

  const filtered = query
    ? memories.filter((m) =>
        m.content.toLowerCase().includes(query.toLowerCase())
      )
    : memories;

  return (
    <div className="flex h-full flex-col border-l border-zinc-800 bg-zinc-950 w-72 flex-shrink-0">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <Brain className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-semibold text-zinc-200">Long-term Memory</h3>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} className="h-7 w-7">
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Search */}
      <div className="px-3 py-2 border-b border-zinc-800">
        <div className="flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-800/60 px-2.5 h-8">
          <Search className="h-3.5 w-3.5 text-zinc-500 flex-shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search memories…"
            className="flex-1 bg-transparent text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Quick-add */}
      <div className="px-3 py-2 border-b border-zinc-800">
        <div className="flex gap-2">
          <input
            value={newMemory}
            onChange={(e) => setNewMemory(e.target.value)}
            onKeyDown={async (e) => {
              if (e.key === "Enter" && newMemory.trim()) {
                await saveMemory(newMemory.trim(), ["manual"]);
                setNewMemory("");
              }
            }}
            placeholder="Add a memory… (Enter)"
            className="flex-1 h-8 rounded-lg border border-zinc-700 bg-zinc-800/60 px-2.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      {/* Memory list */}
      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12 px-4 text-center">
            <Brain className="h-8 w-8 text-zinc-700" />
            <p className="text-xs text-zinc-600">
              {query ? "No matching memories" : "No memories saved yet"}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/60">
            {filtered.map((entry) => (
              <MemoryItem
                key={entry.id}
                entry={entry}
                onDelete={() => deleteMemory(entry.id)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="border-t border-zinc-800 px-3 py-2">
        <p className="text-[10px] text-zinc-600 text-center">
          {memories.length} memor{memories.length === 1 ? "y" : "ies"} stored in IndexedDB
        </p>
      </div>
    </div>
  );
}

function MemoryItem({
  entry,
  onDelete,
}: {
  entry: MemoryEntry;
  onDelete: () => void;
}) {
  const date = new Date(entry.metadata.timestamp);
  const dateStr = date.toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });

  return (
    <div className="group px-3 py-2.5 hover:bg-zinc-800/30 transition-colors">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs text-zinc-300 leading-relaxed flex-1">
          {entry.content}
        </p>
        <button
          onClick={onDelete}
          className="opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0 p-0.5 text-zinc-600 hover:text-red-400"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
      <div className="mt-1.5 flex items-center gap-2 flex-wrap">
        <span className="text-[10px] text-zinc-600">{dateStr}</span>
        {entry.metadata.tags?.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-0.5 text-[10px] rounded-full bg-zinc-800 px-1.5 py-0.5 text-zinc-500"
          >
            <Tag className="h-2 w-2" />
            {tag}
          </span>
        ))}
      </div>
    </div>
  );
}
