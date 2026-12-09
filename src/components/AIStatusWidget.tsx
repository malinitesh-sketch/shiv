"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Cloud, Cpu, RefreshCw, WifiOff, AlertTriangle } from "lucide-react";
import type { AIProviderPreference, AIStatusState, ProviderHealthSnapshot } from "@/lib/ai/types";
import { getOfflineStorage, type QueuedOperation } from "@/lib/offline/db";
import { flushSyncQueue } from "@/lib/offline/syncEngine";
import { Badge, Button } from "./ui";

export function AIStatusWidget({
  compact = false,
  onSyncComplete,
}: {
  compact?: boolean;
  onSyncComplete?: () => void;
}) {
  const [health, setHealth] = useState<ProviderHealthSnapshot | null>(null);
  const [dbStatus, setDbStatus] = useState<"DATABASE CONNECTED" | "OFFLINE MODE">("OFFLINE MODE");
  const [queue, setQueue] = useState<QueuedOperation[]>([]);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const refreshAll = useCallback(async (liveGemini = false) => {
    const isNowOnline = typeof navigator !== "undefined" ? navigator.onLine : true;
    setOnline(isNowOnline);

    const q = await getOfflineStorage().getQueue();
    setQueue(q);

    if (isNowOnline) {
      try {
        const res = await fetch(`/api/ai/status${liveGemini ? "?live=1" : ""}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const json = (await res.json()) as {
            health: ProviderHealthSnapshot;
            dbStatus?: "DATABASE CONNECTED" | "OFFLINE MODE";
          };
          setHealth(json.health);
          if (json.dbStatus) setDbStatus(json.dbStatus);
        }
      } catch {
        setDbStatus("OFFLINE MODE");
      }
    } else {
      setDbStatus("OFFLINE MODE");
    }
  }, []);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    const res = await flushSyncQueue();
    await refreshAll();
    setSyncing(false);
    if (res.syncedCount > 0 || res.duplicateCount > 0) {
      onSyncComplete?.();
    }
  }, [onSyncComplete, refreshAll]);

  useEffect(() => {
    refreshAll();
    const onOnline = () => {
      setOnline(true);
      handleSync();
    };
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [handleSync, refreshAll]);

  const changePreference = async (pref: AIProviderPreference) => {
    localStorage.setItem("shiv_ai_pref", pref);
    setHealth((prev) => (prev ? { ...prev, activePreference: pref } : prev));
    try {
      const res = await fetch("/api/ai/status", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferredAiProvider: pref }),
      });
      if (res.ok) {
        const json = (await res.json()) as { health: ProviderHealthSnapshot };
        setHealth(json.health);
      }
    } catch {
      // Saved locally in browser storage
    }
  };

  let displayState: AIStatusState = health?.overallState || "OFFLINE ENGINE ACTIVE";
  if (!online) displayState = "OFFLINE ENGINE ACTIVE";
  if (queue.length > 0) displayState = "SYNC PENDING";

  const badgeVariant: "default" | "accent" | "success" | "warning" | "danger" =
    displayState === "OLLAMA CONNECTED" || displayState === "GEMINI AVAILABLE"
      ? "success"
      : displayState === "SYNC PENDING"
        ? "warning"
        : displayState === "PROVIDER ERROR"
          ? "danger"
          : "accent";

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={badgeVariant}>
          {!online ? (
            <WifiOff className="h-3 w-3" />
          ) : displayState === "PROVIDER ERROR" ? (
            <AlertTriangle className="h-3 w-3" />
          ) : displayState === "GEMINI AVAILABLE" ? (
            <Cloud className="h-3 w-3" />
          ) : (
            <Cpu className="h-3 w-3" />
          )}
          {displayState}
        </Badge>
        {queue.length > 0 && (
          <Button size="sm" variant="secondary" onClick={handleSync} disabled={syncing || !online}>
            <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} />
            Sync ({queue.length})
          </Button>
        )}
        <select
          aria-label="Select AI provider mode"
          value={health?.activePreference || "auto"}
          onChange={(e) => changePreference(e.target.value as AIProviderPreference)}
          className="rounded-xl border bg-[var(--surface)] px-2.5 py-1 text-xs"
        >
          <option value="auto">Auto (Hybrid)</option>
          <option value="offline">Offline Only</option>
          <option value="ollama">Local Ollama</option>
          <option value="gemini">Gemini</option>
        </select>
      </div>
    );
  }

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={badgeVariant}>{displayState}</Badge>
          <Badge variant={dbStatus === "DATABASE CONNECTED" ? "success" : "accent"}>
            {dbStatus}
          </Badge>
          {queue.length > 0 && (
            <span className="text-amber-500 font-medium">{queue.length} pending sync</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Manual AI provider selection"
            value={health?.activePreference || "auto"}
            onChange={(e) => changePreference(e.target.value as AIProviderPreference)}
            className="rounded-xl border bg-[var(--surface)] px-3 py-1.5 text-xs"
          >
            <option value="auto">Automatic (Recommended)</option>
            <option value="offline">Offline Only (Layer 1)</option>
            <option value="ollama">Local Ollama (Layer 2)</option>
            <option value="gemini">Gemini Cloud (Layer 3)</option>
          </select>
          <Button size="sm" variant="secondary" onClick={() => refreshAll(true)}>
            Test Providers
          </Button>
          {queue.length > 0 && (
            <Button size="sm" onClick={handleSync} disabled={syncing || !online}>
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} /> Sync Now
            </Button>
          )}
        </div>
      </div>

      {health && (
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="rounded-xl border p-2.5">
            <p className="font-semibold">Layer 1: Offline Rule Engine</p>
            <p className="text-[var(--text-muted)]">Active • EN / ગુજરાતી / Hinglish</p>
          </div>
          <div className="rounded-xl border p-2.5">
            <p className="font-semibold">
              Layer 2: Local Ollama ({health.layer2Ollama.available ? "Online" : "Offline"})
            </p>
            <p className="text-[var(--text-muted)] truncate">
              {health.layer2Ollama.endpoint} • {health.layer2Ollama.model}
            </p>
            {health.layer2Ollama.error && (
              <p className="text-amber-500 truncate">{health.layer2Ollama.error}</p>
            )}
          </div>
          <div className="rounded-xl border p-2.5">
            <p className="font-semibold">
              Layer 3: Gemini ({health.layer3Gemini.available ? "Available" : "Unavailable"})
            </p>
            <p className="text-[var(--text-muted)]">
              {health.layer3Gemini.configured
                ? `${health.layer3Gemini.model} (${health.layer3Gemini.keyCount} key(s))`
                : "No API key configured"}
            </p>
            {health.layer3Gemini.error && (
              <p className="text-rose-500 truncate">{health.layer3Gemini.error}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
