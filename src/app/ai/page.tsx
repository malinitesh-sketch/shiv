"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bot, Check, RotateCcw, Send, ShieldAlert, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AIStatusWidget } from "@/components/AIStatusWidget";
import { Badge, Button, Card } from "@/components/ui";
import { getOfflineStorage, type QueuedOperation } from "@/lib/offline/db";
import { resolveConflictItem, runInstructionSmart } from "@/lib/offline/syncEngine";

interface AIProviderInfo {
  mode: string;
  providerName: string;
  connected: boolean;
  model: string;
}

interface ActionLog {
  _id: string;
  instruction: string;
  languageDetected: string;
  providerUsed: string;
  layerUsed?: string;
  modelUsed?: string;
  toolName: string;
  riskLevel: string;
  status: string;
  message: string;
  createdAt: string;
}

const EXAMPLES = [
  "LeetCode 203 solved.",
  "Add Linked List tomorrow.",
  "Move Python task to Sunday.",
  "મારે HashMap સમજાતું નથી.",
  "કાલે DAA નું revision રાખજે.",
  "Create a DBMS assignment due Friday.",
  "Reschedule all pending tasks.",
  "Kal ka Java task Friday ko shift karo",
];

export default function AIAgentPage() {
  const [instruction, setInstruction] = useState("");
  const [provider, setProvider] = useState<AIProviderInfo | null>(null);
  const [logs, setLogs] = useState<ActionLog[]>([]);
  const [offlineQueue, setOfflineQueue] = useState<QueuedOperation[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<{
    actionLogId: string;
    message: string;
  } | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadLogs = useCallback(async () => {
    const q = await getOfflineStorage().getQueue();
    setOfflineQueue(q);
    try {
      const res = await fetch("/api/ai/agent", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { provider: AIProviderInfo; logs: ActionLog[] };
        setProvider(json.provider);
        setLogs(json.logs || []);
      }
    } catch {
      // Offline mode: retain cached logs and show offline queue
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const runCommand = async (text: string) => {
    if (!text.trim()) return;
    setBusy(true);
    setStatusBanner(null);
    try {
      const res = await runInstructionSmart(text);
      if (res.serverResult?.requiresConfirmation && res.serverResult.actionLogId) {
        setPendingConfirm({
          actionLogId: res.serverResult.actionLogId,
          message: res.serverResult.message,
        });
      } else {
        const layerTag = res.serverResult?.layerUsed
          ? ` [${res.serverResult.layerUsed}${res.serverResult.modelUsed ? `:${res.serverResult.modelUsed}` : ""}]`
          : "";
        setStatusBanner(`${res.message}${layerTag}`);
      }
      setInstruction("");
      await loadLogs();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Command failed");
    }
    setBusy(false);
  };

  const handleConfirm = async (approve: boolean) => {
    if (!pendingConfirm) return;
    setBusy(true);
    const res = await fetch("/api/ai/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actionLogId: pendingConfirm.actionLogId, approve }),
    });
    const json = (await res.json()) as { result?: { message: string } };
    setStatusBanner(json.result?.message || (approve ? "Confirmed" : "Cancelled"));
    setPendingConfirm(null);
    await loadLogs();
    setBusy(false);
  };

  const handleUndo = async (actionLogId: string) => {
    setBusy(true);
    const res = await fetch("/api/ai/undo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actionLogId }),
    });
    const json = (await res.json()) as { message?: string; error?: string };
    setStatusBanner(json.message || json.error || "Undo completed");
    await loadLogs();
    setBusy(false);
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">AI Manager Console</h1>
            <p className="text-xs text-[var(--text-muted)]">
              Understands English, Gujarati (ગુજરાતી / Romanized), and Hinglish via validated server tools.
            </p>
          </div>
          {provider && (
            <Badge variant={provider.connected ? "success" : "accent"}>
              {provider.connected
                ? `Connected: ${provider.providerName} (${provider.model})`
                : `Fallback Mode: ${provider.providerName}`}
            </Badge>
          )}
        </div>

        <Card className="space-y-4">
          <AIStatusWidget onSyncComplete={loadLogs} />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runCommand(instruction);
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <input
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="Give SHIV an instruction in English, Gujarati, or Hinglish..."
              className="flex-1 rounded-xl border bg-transparent px-4 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
            />
            <Button type="submit" disabled={busy}>
              <Send className="h-4 w-4" /> Execute
            </Button>
          </form>

          <div className="flex flex-wrap gap-1.5">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setInstruction(ex)}
                className="rounded-full border bg-[var(--surface-elevated)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent)]"
              >
                {ex}
              </button>
            ))}
          </div>

          {pendingConfirm && (
            <div className="flex flex-col gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-sm">
                <ShieldAlert className="h-5 w-5 shrink-0 text-amber-500" />
                <span>{pendingConfirm.message}</span>
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => handleConfirm(true)} disabled={busy}>
                  <Check className="h-3.5 w-3.5" /> Confirm
                </Button>
                <Button size="sm" variant="secondary" onClick={() => handleConfirm(false)} disabled={busy}>
                  <X className="h-3.5 w-3.5" /> Cancel
                </Button>
              </div>
            </div>
          )}

          {offlineQueue.length > 0 && (
            <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
              <p className="font-semibold text-amber-500">
                Offline Sync Queue ({offlineQueue.length} pending)
              </p>
              {offlineQueue.map((item) => (
                <div key={item.operationId} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {item.localSummary} ({item.status})
                  </span>
                  {item.status === "conflict" && (
                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          await resolveConflictItem(item.operationId, "keep_server");
                          loadLogs();
                        }}
                      >
                        Keep Server
                      </Button>
                      <Button
                        size="sm"
                        onClick={async () => {
                          await resolveConflictItem(item.operationId, "force_local");
                          loadLogs();
                        }}
                      >
                        Overwrite
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {statusBanner && (
            <div className="rounded-xl bg-[var(--accent-soft)] px-4 py-2.5 text-xs font-medium text-[var(--accent)]">
              {statusBanner}
            </div>
          )}
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="text-base font-semibold">AI Action Audit Log &amp; Undo</h2>
          </div>
          <div className="space-y-2">
            {logs.map((log) => (
              <div
                key={log._id}
                className="flex flex-col gap-2 rounded-xl border p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="accent">{log.toolName}</Badge>
                    <Badge>{log.languageDetected}</Badge>
                    {log.layerUsed && <Badge>{log.layerUsed}</Badge>}
                    <Badge
                      variant={
                        log.status === "executed"
                          ? "success"
                          : log.status === "undone"
                            ? "warning"
                            : log.status === "failed"
                              ? "danger"
                              : "default"
                      }
                    >
                      {log.status}
                    </Badge>
                  </div>
                  <p className="font-medium text-[var(--text-primary)]">{log.message}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">Prompt: {log.instruction}</p>
                </div>

                {log.status === "executed" && (
                  <Button size="sm" variant="secondary" onClick={() => handleUndo(log._id)} disabled={busy}>
                    <RotateCcw className="h-3.5 w-3.5" /> Undo
                  </Button>
                )}
              </div>
            ))}
            {logs.length === 0 && (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                No AI actions recorded yet. Try one of the example instructions above.
              </p>
            )}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
