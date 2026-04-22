"use client";

import { useState } from "react";
import { Plus, Trash2, RefreshCw, Plug, PlugZap, AlertCircle, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useMCP } from "@/hooks/useMCP";
import type { MCPServer } from "@/types";
import { cn } from "@/lib/utils";

const statusColors: Record<MCPServer["status"], string> = {
  connected: "bg-emerald-500",
  connecting: "bg-amber-500 animate-pulse",
  error: "bg-red-500",
  disconnected: "bg-zinc-600",
};

const statusLabels: Record<MCPServer["status"], string> = {
  connected: "Connected",
  connecting: "Connecting…",
  error: "Error",
  disconnected: "Disconnected",
};

export function MCPSettings() {
  const { mcpServers, connectServer, reconnectServer, removeServer } = useMCP();
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const handleConnect = async () => {
    if (!url.trim()) return;
    setConnecting(true);
    await connectServer(url.trim(), name.trim() || url.trim());
    setUrl("");
    setName("");
    setShowForm(false);
    setConnecting(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-zinc-200">MCP Servers</h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowForm((v) => !v)}
        >
          <Plus className="h-3.5 w-3.5" />
          Add Server
        </Button>
      </div>

      {/* Add server form */}
      {showForm && (
        <div className="rounded-xl border border-zinc-700/60 bg-zinc-800/50 p-4 space-y-3 animate-fade-in">
          <Input
            label="Server Name (optional)"
            placeholder="My MCP Server"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Input
            label="Server URL"
            placeholder="http://localhost:3001/mcp"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <p className="text-xs text-zinc-500">
            The server must implement the MCP JSON-RPC protocol (POST endpoint).
          </p>
          <div className="flex gap-2">
            <Button onClick={handleConnect} loading={connecting} disabled={!url.trim()}>
              <Plug className="h-3.5 w-3.5" />
              Connect
            </Button>
            <Button variant="ghost" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Server list */}
      {mcpServers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-700/50 p-6 text-center">
          <PlugZap className="h-8 w-8 text-zinc-600 mx-auto mb-2" />
          <p className="text-sm text-zinc-500">No MCP servers connected</p>
          <p className="text-xs text-zinc-600 mt-1">
            Connect a server to enable tool calling
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {mcpServers.map((server) => (
            <MCPServerCard
              key={server.id}
              server={server}
              expanded={expandedId === server.id}
              onToggle={() =>
                setExpandedId(expandedId === server.id ? null : server.id)
              }
              onReconnect={() => reconnectServer(server.id)}
              onRemove={() => removeServer(server.id)}
            />
          ))}
        </div>
      )}

      {/* Total tool count */}
      {mcpServers.some((s) => s.status === "connected") && (
        <p className="text-xs text-zinc-500 text-center">
          {mcpServers
            .filter((s) => s.status === "connected")
            .reduce((n, s) => n + s.tools.length, 0)}{" "}
          tools available from{" "}
          {mcpServers.filter((s) => s.status === "connected").length} server(s)
        </p>
      )}
    </div>
  );
}

function MCPServerCard({
  server,
  expanded,
  onToggle,
  onReconnect,
  onRemove,
}: {
  server: MCPServer;
  expanded: boolean;
  onToggle: () => void;
  onReconnect: () => void;
  onRemove: () => void;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border transition-colors",
        server.status === "connected"
          ? "border-zinc-700/60 bg-zinc-800/30"
          : server.status === "error"
          ? "border-red-500/20 bg-red-900/5"
          : "border-zinc-700/40 bg-zinc-800/20"
      )}
    >
      <div className="flex items-center gap-3 p-3">
        {/* Status dot */}
        <div
          className={cn(
            "h-2 w-2 flex-shrink-0 rounded-full",
            statusColors[server.status]
          )}
        />

        {/* Info */}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-zinc-200 truncate">
            {server.name}
          </p>
          <p className="text-xs text-zinc-500 truncate">{server.url}</p>
        </div>

        {/* Status label */}
        <span
          className={cn(
            "text-xs flex-shrink-0",
            server.status === "connected"
              ? "text-emerald-400"
              : server.status === "error"
              ? "text-red-400"
              : "text-zinc-500"
          )}
        >
          {statusLabels[server.status]}
          {server.status === "connected" &&
            ` (${server.tools.length} tools)`}
        </span>

        {/* Actions */}
        <div className="flex items-center gap-1">
          {server.tools.length > 0 && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggle}
              className="h-7 w-7"
            >
              {expanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={onReconnect}
            disabled={server.status === "connecting"}
            className="h-7 w-7"
            title="Reconnect"
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5",
                server.status === "connecting" && "animate-spin"
              )}
            />
          </Button>
          <Button
            variant="danger"
            size="icon"
            onClick={onRemove}
            className="h-7 w-7"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Error message */}
      {server.status === "error" && server.errorMessage && (
        <div className="flex items-start gap-2 border-t border-red-500/20 px-3 py-2">
          <AlertCircle className="h-3.5 w-3.5 text-red-400 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-red-400">{server.errorMessage}</p>
        </div>
      )}

      {/* Tools list */}
      {expanded && server.tools.length > 0 && (
        <div className="border-t border-zinc-700/40 px-3 py-2 space-y-1">
          <p className="text-[10px] text-zinc-500 uppercase tracking-wide mb-1.5">
            Available Tools
          </p>
          {server.tools.map((tool) => (
            <div key={tool.name} className="rounded-lg bg-zinc-800/60 px-2.5 py-1.5">
              <p className="text-xs font-mono text-emerald-400">{tool.name}</p>
              {tool.description && (
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  {tool.description}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
