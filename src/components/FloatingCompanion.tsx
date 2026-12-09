"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Check,
  CheckCircle2,
  ExternalLink,
  MessageCircle,
  Minimize2,
  RefreshCw,
  StickyNote,
  X,
} from "lucide-react";
import { ShivMonkey, type MonkeyState } from "@/components/ShivMonkey";
import { getOfflineStorage } from "@/lib/offline/db";
import { updateTaskSmart } from "@/lib/offline/syncEngine";
import { cn, getISTDateString, getISTHourMinute } from "@/lib/utils";

interface StickyTaskItem {
  _id: string;
  title: string;
  category: string;
  priority: string;
  status: "pending" | "in_progress" | "completed" | "missed";
  scheduledDate: string;
  estimatedMinutes: number;
}

const FLOATING_OPEN_KEY = "shiv_floating_sticky_open_v1";
const FLOATING_HIDDEN_KEY = "shiv_floating_sticky_hidden_v1";

interface DocumentPiPWindow {
  document: Document;
  addEventListener: (type: string, listener: () => void) => void;
  close: () => void;
}

declare global {
  interface Window {
    documentPictureInPicture?: {
      requestWindow: (opts?: { width?: number; height?: number }) => Promise<DocumentPiPWindow>;
    };
  }
}

export function FloatingCompanion({ visible = true }: { visible?: boolean }) {
  const [todayDate, setTodayDate] = useState<string>(() => getISTDateString(0));
  const [tasks, setTasks] = useState<StickyTaskItem[]>([]);
  const [expanded, setExpanded] = useState<boolean>(false);
  const [hidden, setHidden] = useState<boolean>(false);
  const [justCompleted, setJustCompleted] = useState(false);
  const [pipOpen, setPipOpen] = useState(false);
  const [statusNote, setStatusNote] = useState<string>("");
  const pipWinRef = useRef<DocumentPiPWindow | null>(null);

  useEffect(() => {
    try {
      setExpanded(localStorage.getItem(FLOATING_OPEN_KEY) === "1");
      setHidden(localStorage.getItem(FLOATING_HIDDEN_KEY) === "1");
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const onShowSticky = () => {
      setHidden(false);
      setExpanded(true);
      try {
        localStorage.setItem(FLOATING_HIDDEN_KEY, "0");
        localStorage.setItem(FLOATING_OPEN_KEY, "1");
      } catch {}
    };
    window.addEventListener("shiv:open-sticky", onShowSticky);
    return () => window.removeEventListener("shiv:open-sticky", onShowSticky);
  }, []);

  const loadTodayTasks = useCallback(async (dateOverride?: string) => {
    const activeDate = dateOverride || getISTDateString(0);
    const storage = getOfflineStorage();
    const localAll = await storage.getLocalTasks().catch(() => []);
    const activeLocal = localAll.filter((t) => !t.deletedOffline && t.scheduledDate === activeDate);

    let merged: StickyTaskItem[] = activeLocal.map((t) => ({
      _id: t._id,
      title: t.title,
      category: t.category,
      priority: t.priority,
      status: t.status,
      scheduledDate: t.scheduledDate,
      estimatedMinutes: t.estimatedMinutes || 30,
    }));

    try {
      const res = await fetch(`/api/tasks?date=${encodeURIComponent(activeDate)}`, { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { offlineMode?: boolean; tasks?: StickyTaskItem[] };
        if (!json.offlineMode && Array.isArray(json.tasks)) {
          const localMap = new Map(activeLocal.map((t) => [t._id, t]));
          const deletedIds = new Set(localAll.filter((t) => t.deletedOffline).map((t) => t._id));
          const serverItems = json.tasks
            .filter((t) => !deletedIds.has(t._id))
            .map((t) => localMap.get(t._id) || t);
          const pendingNew = activeLocal.filter(
            (t) => t.syncStatus === "pending_sync" && t._id.startsWith("local_")
          );
          merged = [...pendingNew, ...serverItems];
        }
      }
    } catch {
      // keep local IndexedDB tasks for offline continuity
    }

    setTasks(merged);
  }, []);

  // Load tasks on mount + refresh on task queue updates + automatic midnight IST rollover reset
  useEffect(() => {
    loadTodayTasks(todayDate);

    const checkDayRolloverAndRefresh = () => {
      const currentIst = getISTDateString(0);
      if (currentIst !== todayDate) {
        // Day ended -> hide yesterday's widget tasks cleanly and load new day's tasks without deleting history!
        setTodayDate(currentIst);
        setTasks([]);
        setStatusNote(`New day (${currentIst})! Yesterday archived cleanly.`);
        loadTodayTasks(currentIst);
      }
    };

    const interval = setInterval(checkDayRolloverAndRefresh, 60_000);
    const onQueueChanged = () => loadTodayTasks(getISTDateString(0));
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        checkDayRolloverAndRefresh();
        loadTodayTasks(getISTDateString(0));
      }
    };

    window.addEventListener("shiv:queue-changed", onQueueChanged);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(interval);
      window.removeEventListener("shiv:queue-changed", onQueueChanged);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [loadTodayTasks, todayDate]);

  const handleToggleComplete = async (task: StickyTaskItem) => {
    const nextStatus = task.status === "completed" ? "pending" : "completed";
    setTasks((prev) => prev.map((t) => (t._id === task._id ? { ...t, status: nextStatus } : t)));
    if (nextStatus === "completed") {
      setJustCompleted(true);
      setTimeout(() => setJustCompleted(false), 2800);
    }
    await updateTaskSmart(task._id, { status: nextStatus });
    loadTodayTasks(todayDate);
  };

  // Update desktop always-on-top Document PiP contents whenever tasks change
  useEffect(() => {
    const win = pipWinRef.current;
    if (!win || !pipOpen) return;
    try {
      const doc = win.document;
      const pendingList = tasks.filter((t) => t.status !== "completed");
      const completedCount = tasks.filter((t) => t.status === "completed").length;
      const rootEl = doc.getElementById("shiv-pip-root");
      if (!rootEl) return;

      rootEl.innerHTML = "";
      const listHtml = pendingList
        .slice(0, 6)
        .map(
          (t) =>
            `<div style="display:flex;align-items:center;gap:8px;padding:7px 9px;margin-bottom:6px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);font-size:12px;">
              <button data-task-id="${t._id}" style="width:20px;height:20px;border-radius:6px;border:1.5px solid #818cf8;background:transparent;color:#fff;cursor:pointer;flex-shrink:0;">✓</button>
              <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${t.title.replace(/</g, "&lt;")}</span>
              <span style="font-size:10px;opacity:0.7;">${t.estimatedMinutes}m</span>
            </div>`
        )
        .join("");

      rootEl.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
          <img src="${window.location.origin}/monkey/${pendingList.length === 0 ? "happy" : "working"}.png" style="width:42px;height:42px;object-fit:contain;border-radius:999px;background:rgba(99,102,241,0.2);padding:2px;" />
          <div>
            <div style="font-weight:700;font-size:13px;">SHIV Sticky • Nitesh</div>
            <div style="font-size:11px;opacity:0.75;">${todayDate} • ${completedCount}/${tasks.length} done</div>
          </div>
        </div>
        ${listHtml || '<div style="padding:14px;text-align:center;font-size:12px;opacity:0.8;">All done for today! 🎉</div>'}
      `;

      rootEl.querySelectorAll("button[data-task-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.getAttribute("data-task-id");
          const match = tasks.find((t) => t._id === id);
          if (match) handleToggleComplete(match);
        });
      });
    } catch {
      // ignore PiP cross-frame errors
    }
  });

  const openDesktopFloatWindow = async () => {
    if (!window.documentPictureInPicture) {
      setStatusNote(
        "Browser always-on-top Picture-in-Picture requires Chrome/Edge desktop. In-app sticky note remains active!"
      );
      return;
    }
    try {
      const pipWin = await window.documentPictureInPicture.requestWindow({
        width: 320,
        height: 390,
      });
      pipWin.document.body.style.margin = "0";
      pipWin.document.body.style.padding = "12px";
      pipWin.document.body.style.fontFamily = "system-ui, sans-serif";
      pipWin.document.body.style.background = "#0f172a";
      pipWin.document.body.style.color = "#f8fafc";
      const container = pipWin.document.createElement("div");
      container.id = "shiv-pip-root";
      pipWin.document.body.appendChild(container);
      pipWin.addEventListener("pagehide", () => {
        pipWinRef.current = null;
        setPipOpen(false);
      });
      pipWinRef.current = pipWin;
      setPipOpen(true);
      setStatusNote("Pinned Always-On-Top desktop sticky window!");
    } catch {
      setStatusNote("Could not open Always-On-Top window (check popup/PiP permission).");
    }
  };

  const pinAndroidNotificationSummary = async () => {
    if (typeof Notification === "undefined") {
      setStatusNote("Notifications unavailable in this view.");
      return;
    }
    const perm =
      Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission().catch(() => "denied");
    if (perm !== "granted") {
      setStatusNote("Enable notification permission to pin daily summary to phone shade.");
      return;
    }
    const pending = tasks.filter((t) => t.status !== "completed");
    const completed = tasks.length - pending.length;
    const summaryBody =
      pending.length > 0
        ? `Next: ${pending.slice(0, 2).map((t) => t.title).join(" • ")}`
        : "All of today's missions finished!";

    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
      if (reg) {
        await reg.showNotification(`SHIV (${completed}/${tasks.length} done • ${pending.length} left)`, {
          body: summaryBody,
          icon: "/monkey/happy.png",
          tag: `shiv-daily-sticky-${todayDate}`,
          requireInteraction: true,
        });
        setStatusNote("Pinned today's tasks to your notification shade!");
        return;
      }
    }
    new Notification(`SHIV (${pending.length} pending)`, { body: summaryBody });
    setStatusNote("Sent today's task summary notification!");
  };

  if (!visible) return null;

  const pendingTasks = tasks.filter((t) => t.status !== "completed");
  const completedCount = tasks.length - pendingTasks.length;
  const percent = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;
  const nextTask = pendingTasks[0];
  const { hour } = getISTHourMinute();

  let monkeyState: MonkeyState = "idle";
  if (justCompleted || (tasks.length > 0 && pendingTasks.length === 0)) {
    monkeyState = "completed";
  } else if (hour >= 22 || hour < 4) {
    monkeyState = "sleeping";
  } else if (pendingTasks.length > 0) {
    monkeyState = "working";
  }

  if (hidden) {
    return null;
  }

  const toggleExpand = (next: boolean) => {
    setExpanded(next);
    try {
      localStorage.setItem(FLOATING_OPEN_KEY, next ? "1" : "0");
    } catch {}
  };

  const hideWidget = () => {
    setHidden(true);
    try {
      localStorage.setItem(FLOATING_HIDDEN_KEY, "1");
    } catch {}
  };

  if (!expanded) {
    return (
      <div className="fixed bottom-[4.75rem] right-3 z-40 flex items-center gap-2 md:bottom-5 md:right-5">
        <button
          type="button"
          onClick={() => toggleExpand(true)}
          aria-label="Open sticky companion"
          className="group flex items-center gap-2 rounded-full border border-amber-400/40 bg-[var(--surface)]/95 py-1 pl-1 pr-3 shadow-lg backdrop-blur transition hover:scale-105 active:scale-95"
        >
          <ShivMonkey state={monkeyState} size="xs" />
          <div className="text-left">
            <p className="text-[11px] font-bold leading-tight text-[var(--text-primary)]">
              {pendingTasks.length > 0 ? `${pendingTasks.length} left` : "All done ✨"}
            </p>
            <p className="text-[9px] text-[var(--text-muted)]">Sticky Note</p>
          </div>
        </button>
      </div>
    );
  }

  return (
    <div className="shiv-fade-up fixed bottom-[4.75rem] right-3 z-40 w-[min(92vw,320px)] rounded-2xl border border-amber-400/40 bg-[var(--surface)]/95 shadow-2xl backdrop-blur md:bottom-5 md:right-5">
      {/* Top Bar with Monkey */}
      <div className="flex items-center justify-between gap-2 border-b bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-indigo-500/10 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <ShivMonkey state={monkeyState} size="sm" />
          <div className="min-w-0">
            <p className="flex items-center gap-1 text-xs font-bold text-[var(--text-primary)]">
              <StickyNote className="h-3.5 w-3.5 text-amber-500" />
              Today&apos;s Sticky
            </p>
            <p className="text-[10px] text-[var(--text-muted)]">
              {todayDate} • {completedCount}/{tasks.length} done ({percent}%)
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => loadTodayTasks(todayDate)}
            aria-label="Refresh sticky tasks"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-elevated)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => toggleExpand(false)}
            aria-label="Minimize sticky note"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-elevated)]"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={hideWidget}
            aria-label="Hide sticky companion"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-elevated)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Progress Strip */}
      <div className="h-1.5 w-full bg-[var(--surface-elevated)]">
        <div
          className="h-full bg-gradient-to-r from-amber-500 to-emerald-500 transition-all duration-300"
          style={{ width: `${percent}%` }}
        />
      </div>

      {/* Task List Body */}
      <div className="touch-scroll-y max-h-52 space-y-1.5 p-2.5">
        {nextTask && (
          <div className="rounded-xl bg-[var(--accent-soft)]/50 px-2.5 py-1.5 text-[11px]">
            <span className="font-semibold text-[var(--accent)]">Next up: </span>
            <span className="text-[var(--text-primary)]">{nextTask.title}</span>
          </div>
        )}

        {tasks.length === 0 ? (
          <p className="py-4 text-center text-xs text-[var(--text-muted)]">
            No tasks scheduled for {todayDate}. Ask SHIV to add one!
          </p>
        ) : (
          pendingTasks.slice(0, 5).map((task) => (
            <button
              key={task._id}
              type="button"
              onClick={() => handleToggleComplete(task)}
              className="flex w-full items-center gap-2 rounded-xl border bg-[var(--surface-elevated)]/60 px-2.5 py-2 text-left text-xs transition hover:border-emerald-500/50 active:scale-[0.98]"
            >
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded border border-[var(--accent)] text-transparent hover:bg-emerald-500 hover:border-emerald-500 hover:text-white">
                <Check className="h-3 w-3" />
              </span>
              <span className="flex-1 truncate font-medium text-[var(--text-primary)]">{task.title}</span>
              <span className="shrink-0 text-[10px] text-[var(--text-muted)]">{task.estimatedMinutes}m</span>
            </button>
          ))
        )}

        {pendingTasks.length === 0 && tasks.length > 0 && (
          <div className="flex items-center justify-center gap-1.5 py-3 text-xs font-medium text-emerald-500">
            <CheckCircle2 className="h-4 w-4" /> All {completedCount} missions finished!
          </div>
        )}
      </div>

      {statusNote && (
        <div className="border-t bg-[var(--surface-elevated)]/60 px-3 py-1.5 text-[10px] text-[var(--text-secondary)]">
          {statusNote}
        </div>
      )}

      {/* Quick Actions Footer */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t px-2.5 py-2">
        <Link
          href="/ai"
          className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-[11px] font-medium text-white"
        >
          <MessageCircle className="h-3 w-3" /> Chat SHIV
        </Link>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={openDesktopFloatWindow}
            title="Desktop Always-On-Top Window (Chrome/Edge)"
            className={cn(
              "hidden md:inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition hover:bg-[var(--surface-elevated)]",
              pipOpen && "border-emerald-500 text-emerald-500"
            )}
          >
            <ExternalLink className="h-3 w-3" /> {pipOpen ? "Pinned" : "Pin Float"}
          </button>
          <button
            type="button"
            onClick={pinAndroidNotificationSummary}
            title="Pin today's task summary as notification"
            className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition hover:bg-[var(--surface-elevated)]"
          >
            <Bell className="h-3 w-3" /> Notify
          </button>
        </div>
      </div>
    </div>
  );
}
