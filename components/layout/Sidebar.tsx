"use client";

import { Plus, MessageSquare, Trash2, PenLine, Check, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useChatStore } from "@/store/chatStore";
import { useSettingsStore } from "@/store/settingsStore";
import { cn, formatTime } from "@/lib/utils";

interface SidebarProps {
  isOpen: boolean;
}

export function Sidebar({ isOpen }: SidebarProps) {
  const {
    sessions,
    activeSessionId,
    createSession,
    deleteSession,
    setActiveSession,
    renameSession,
  } = useChatStore();
  const { activeModel } = useSettingsStore();

  const handleNewChat = () => {
    const model = activeModel();
    if (model) createSession(model.id);
  };

  return (
    <aside
      className={cn(
        "flex h-full flex-col border-r border-zinc-800 bg-zinc-950 transition-all duration-300",
        isOpen ? "w-64" : "w-0 overflow-hidden"
      )}
    >
      {/* Logo + New Chat */}
      <div className="flex items-center justify-between px-3 py-3 border-b border-zinc-800">
        <div className="flex items-center gap-2">
          <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center">
            <span className="text-xs font-bold text-white">O</span>
          </div>
          <span className="text-sm font-semibold text-zinc-100">OmniMind</span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={handleNewChat}
          title="New Chat"
          className="h-7 w-7"
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>

      {/* Session list */}
      <nav className="flex-1 overflow-y-auto py-2 space-y-0.5 px-2">
        {sessions.length === 0 && (
          <p className="py-6 text-center text-xs text-zinc-600">
            No conversations yet
          </p>
        )}
        {sessions.map((session) => (
          <SessionItem
            key={session.id}
            session={session}
            isActive={session.id === activeSessionId}
            onSelect={() => setActiveSession(session.id)}
            onDelete={() => deleteSession(session.id)}
            onRename={(t) => renameSession(session.id, t)}
          />
        ))}
      </nav>

      {/* Bottom hint */}
      <div className="border-t border-zinc-800 px-3 py-2">
        <p className="text-[10px] text-zinc-600">
          Conversations saved locally
        </p>
      </div>
    </aside>
  );
}

interface SessionItemProps {
  session: { id: string; title: string; updatedAt: number };
  isActive: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onRename: (title: string) => void;
}

function SessionItem({
  session,
  isActive,
  onSelect,
  onDelete,
  onRename,
}: SessionItemProps) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(session.title);

  const commitRename = () => {
    if (title.trim()) onRename(title.trim());
    else setTitle(session.title);
    setEditing(false);
  };

  return (
    <div
      className={cn(
        "group flex items-center gap-2 rounded-lg px-2 py-1.5 cursor-pointer transition-colors",
        isActive
          ? "bg-zinc-800 text-zinc-100"
          : "text-zinc-500 hover:bg-zinc-800/50 hover:text-zinc-300"
      )}
      onClick={() => !editing && onSelect()}
    >
      <MessageSquare className="h-3.5 w-3.5 flex-shrink-0" />

      {editing ? (
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitRename();
            if (e.key === "Escape") {
              setTitle(session.title);
              setEditing(false);
            }
          }}
          onBlur={commitRename}
          onClick={(e) => e.stopPropagation()}
          className="flex-1 bg-transparent text-xs focus:outline-none text-zinc-100"
        />
      ) : (
        <span className="flex-1 truncate text-xs">{session.title}</span>
      )}

      {/* Actions (visible on hover / active) */}
      <div
        className={cn(
          "flex items-center gap-0.5 flex-shrink-0",
          editing ? "flex" : "hidden group-hover:flex"
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {editing ? (
          <>
            <button
              onClick={commitRename}
              className="p-0.5 text-emerald-400 hover:text-emerald-300"
            >
              <Check className="h-3 w-3" />
            </button>
            <button
              onClick={() => {
                setTitle(session.title);
                setEditing(false);
              }}
              className="p-0.5 text-zinc-500 hover:text-zinc-300"
            >
              <X className="h-3 w-3" />
            </button>
          </>
        ) : (
          <>
            <button
              onClick={() => setEditing(true)}
              className="p-0.5 text-zinc-600 hover:text-zinc-400"
            >
              <PenLine className="h-3 w-3" />
            </button>
            <button
              onClick={onDelete}
              className="p-0.5 text-zinc-600 hover:text-red-400"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
