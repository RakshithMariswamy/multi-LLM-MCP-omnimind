/**
 * useMCP.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Hook for managing MCP server connections.
 * Handles connecting, disconnecting, and listing tools from MCP servers.
 * ─────────────────────────────────────────────────────────────────────────────
 */

"use client";

import { useCallback } from "react";
import { useMemoryStore } from "@/store/memoryStore";
import {
  connectMCPServer,
  callTool,
  findServerForTool,
  mcpToolsToOpenAITools,
} from "@/services/mcpService";
import type { MCPToolCallPayload, OpenAITool } from "@/types";

export function useMCP() {
  const { mcpServers, addMCPServer, removeMCPServer, updateMCPServer, getMCPTools } =
    useMemoryStore();

  /** Add a new MCP server and immediately attempt to discover its tools */
  const connectServer = useCallback(
    async (url: string, name: string) => {
      const server = addMCPServer(url, name);
      updateMCPServer(server.id, { status: "connecting" });
      try {
        const updated = await connectMCPServer(server);
        updateMCPServer(updated.id, updated);
      } catch (err) {
        updateMCPServer(server.id, {
          status: "error",
          errorMessage: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [addMCPServer, updateMCPServer]
  );

  /** Re-connect an existing MCP server (re-runs tool discovery) */
  const reconnectServer = useCallback(
    async (id: string) => {
      const server = mcpServers.find((s) => s.id === id);
      if (!server) return;
      updateMCPServer(id, { status: "connecting", tools: [] });
      try {
        const updated = await connectMCPServer(server);
        updateMCPServer(updated.id, updated);
      } catch (err) {
        updateMCPServer(id, {
          status: "error",
          errorMessage: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [mcpServers, updateMCPServer]
  );

  /**
   * Execute an MCP tool call.
   * Automatically routes to the correct server based on tool name.
   * Returns the raw content string for injection into the AI message history.
   */
  const executeTool = useCallback(
    async (toolName: string, args: Record<string, unknown>): Promise<string> => {
      const server = findServerForTool(mcpServers, toolName);
      if (!server) {
        return JSON.stringify({
          error: `No connected MCP server found for tool "${toolName}"`,
        });
      }

      const payload: MCPToolCallPayload = {
        method: "tools/call",
        params: { name: toolName, arguments: args },
      };

      const result = await callTool(server.url, payload);
      return result.content.map((c) => c.text).join("\n");
    },
    [mcpServers]
  );

  /** Get all tools in OpenAI function-calling format (ready to send to the AI) */
  const getOpenAITools = useCallback((): OpenAITool[] => {
    return mcpToolsToOpenAITools(getMCPTools());
  }, [getMCPTools]);

  return {
    mcpServers,
    connectServer,
    reconnectServer,
    removeServer: removeMCPServer,
    executeTool,
    getOpenAITools,
  };
}
