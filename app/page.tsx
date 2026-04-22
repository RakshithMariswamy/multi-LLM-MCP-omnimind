"use client";

import { useState } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { ChatHistory } from "@/components/chat/ChatHistory";
import { ChatInput } from "@/components/chat/ChatInput";
import { SettingsPanel } from "@/components/settings/SettingsPanel";
import { MemoryPanel } from "@/components/memory/MemoryPanel";
import { RequestFlowPanel } from "@/components/flow/RequestFlowPanel";
import { useChat } from "@/hooks/useChat";
import { useSettingsStore } from "@/store/settingsStore";
import { useChatStore } from "@/store/chatStore";

export default function Home() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [flowOpen, setFlowOpen] = useState(false);

  const { sendMessage, stopGeneration, regenerate, isGenerating, messages } =
    useChat();

  const { activeModel } = useSettingsStore();
  const { activeSessionId, createSession } = useChatStore();

  // Auto-open settings if no model is configured with an API key
  const model = activeModel();
  const needsSetup = !model?.apiKey;

  return (
    <div className="flex h-screen overflow-hidden bg-zinc-950">
      {/* Sidebar */}
      <Sidebar isOpen={sidebarOpen} />

      {/* Main */}
      <div className="flex flex-1 flex-col overflow-hidden min-w-0">
        {/* Header */}
        <Header
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          onOpenSettings={() => setSettingsOpen(true)}
          onToggleMemory={() => setMemoryOpen((v) => !v)}
          memoryOpen={memoryOpen}
          onToggleFlow={() => setFlowOpen((v) => !v)}
          flowOpen={flowOpen}
        />

        {/* Setup banner */}
        {needsSetup && (
          <div className="border-b border-amber-700/30 bg-amber-900/10 px-4 py-2">
            <p className="text-xs text-amber-400 text-center">
              No API key configured.{" "}
              <button
                onClick={() => setSettingsOpen(true)}
                className="underline hover:text-amber-300"
              >
                Open Settings
              </button>{" "}
              to add a model and start chatting.
            </p>
          </div>
        )}

        {/* Chat area + optional memory panel */}
        <div className="flex flex-1 overflow-hidden min-h-0">
          {/* Chat */}
          <div className="flex flex-1 flex-col overflow-hidden min-w-0">
            <ChatHistory messages={messages} isGenerating={isGenerating} />
            <ChatInput
              onSend={(msg) => {
                // Create a session if needed
                if (!activeSessionId) {
                  const m = activeModel();
                  if (m) createSession(m.id);
                }
                sendMessage(msg);
              }}
              onStop={stopGeneration}
              onRegenerate={regenerate}
              isGenerating={isGenerating}
              disabled={needsSetup}
            />
          </div>

          {/* Memory panel */}
          {memoryOpen && (
            <MemoryPanel onClose={() => setMemoryOpen(false)} />
          )}

          {/* Request flow panel */}
          {flowOpen && (
            <RequestFlowPanel onClose={() => setFlowOpen(false)} />
          )}
        </div>
      </div>

      {/* Settings modal */}
      {settingsOpen && (
        <SettingsPanel onClose={() => setSettingsOpen(false)} />
      )}
    </div>
  );
}
