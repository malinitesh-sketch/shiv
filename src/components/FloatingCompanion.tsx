"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Check,
  CheckCircle2,
  ExternalLink,
  Maximize2,
  MessageCircle,
  Minimize2,
  MoreHorizontal,
  RefreshCw,
  StickyNote,
  X,
} from "lucide-react";
import { ShivMonkey, type MonkeyState } from "@/components/ShivMonkey";
import { TaskDetailsModal, type TaskDetailTarget } from "@/components/TaskDetailsModal";
import { pullAndroidWidgetToggles, pushTasksToAndroidHomeWidget } from "@/lib/android/widgetBridge";
import { getOfflineStorage } from "@/lib/offline/db";
import { updateTaskSmart } from "@/lib/offline/syncEngine";
import type { TaskSubtopic } from "@/lib/planner/subtopics";
import { cn, getISTDateString, getISTHourMinute } from "@/lib/utils";

interface StickyTaskItem {
  _id: string;
  title: string;
  description?: string;
  category: string;
  subjectCode?: string;
  priority: string;
  status: "pending" | "in_progress" | "completed" | "missed";
  scheduledDate: string;
  estimatedMinutes: number;
  subtasks?: TaskSubtopic[];
}

type StickySizeMode = "compact" | "half";

const FLOATING_OPEN_KEY = "shiv_floating_sticky_open_v1";
const FLOATING_HIDDEN_KEY = "shiv_floating_sticky_hidden_v1";
const FLOATING_SIZE_KEY = "shiv_floating_sticky_size_v1";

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
  const [sizeMode, setSizeMode] = useState<StickySizeMode>("half");
  const [detailTask, setDetailTask] = useState<TaskDetailTarget | null>(null);
  const [justCompleted, setJustCompleted] = useState(false);
  const [pipOpen, setPipOpen] = useState(false);
  const [statusNote, setStatusNote] = useState<string>("");
  const pipWinRef = useRef<DocumentPiPWindow | null>(null);

  useEffect(() => {
    try {
      setExpanded(localStorage.getItem(FLOATING_OPEN_KEY) === "1");
      setHidden(localStorage.getItem(FLOATING_HIDDEN_KEY) === "1");
      const savedSize = localStorage.getItem(FLOATING_SIZE_KEY) as StickySizeMode | null;
      if (savedSize === "compact" || savedSize === "half") setSizeMode(savedSize);
    } catch {}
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

    // Apply any toggles performed from the native Android Home Screen Widget while app was closed
    const nativeToggles = await pullAndroidWidgetToggles();
    for (const tid of nativeToggles) {
      await updateTaskSmart(tid, { status: "completed" }).catch(() => null);
    }

    const storage = getOfflineStorage();
    const localAll = await storage.getLocalTasks().catch(() => []);
    const activeLocal = localAll.filter((t) => !t.deletedOffline && t.scheduledDate === activeDate);

    let merged: StickyTaskItem[] = activeLocal.map((t) => ({
      _id: t._id,
      title: t.title,
      description: t.description,
      category: t.category,
      subjectCode: t.subjectCode,
      priority: t.priority,
      status: t.status,
      scheduledDate: t.scheduledDate,
      estimatedMinutes: t.estimatedMinutes || 30,
      subtasks: t.subtasks || [],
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
    } catch {}

    setTasks(merged);
    // Keep OPPO F29 / Android Home Screen Widget synchronized cleanly
    pushTasksToAndroidHomeWidget(activeDate, merged);
  }, []);

  useEffect(() => {
    loadTodayTasks(todayDate);

    const checkDayRolloverAndRefresh = () => {
      const currentIst = getISTDateString(0);
      if (currentIst !== todayDate) {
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
    const updated = tasks.map((t) => (t._id === task._id ? { ...t, status: nextStatus } as StickyTaskItem : t));
    setTasks(updated);
    pushTasksToAndroidHomeWidget(todayDate, updated);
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

      const listHtml = pendingList
        .slice(0, 7)
        .map((t) => {
          const subs = t.subtasks || [];
          const doneSubs = subs.filter((s) => s.done).length;
          const subTag = subs.length > 0 ? ` (${doneSubs}/${subs.length})` : "";
          return `<div style="display:flex;align-items:center;gap:8px;padding:8px 10px;margin-bottom:6px;border-radius:10px;background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.12);font-size:12px;">
              <button data-task-id="${t._id}" style="width:22px;height:22px;border-radius:6px;border:1.5px solid #818cf8;background:transparent;color:#fff;cursor:pointer;flex-shrink:0;">✓</button>
              <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${t.title.replace(/</g, "&lt;")}${subTag}</span>
              <span style="font-size:10px;opacity:0.75;">${t.estimatedMinutes}m</span>
            </div>`;
        })
        .join("");

      rootEl.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
          <img src="${window.location.origin}/monkey/${pendingList.length === 0 ? "happy" : "working"}.png" style="width:46px;height:46px;object-fit:contain;border-radius:999px;background:rgba(245,158,11,0.2);padding:2px;" />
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
    } catch {}
  });

  const openDesktopFloatWindow = async () => {
    if (!window.documentPictureInPicture) {
      setStatusNote(
        "Always-On-Top Document PiP requires Chrome/Edge desktop. Resizable in-app sticky note remains active!"
      );
      return;
    }
    try {
      const pipWin = await window.documentPictureInPicture.requestWindow({
        width: 360,
        height: 480,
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
      setStatusNote("Opened Always-On-Top desktop sticky window!");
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
        setStatusNote("Pinned today's tasks to notification shade!");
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

  const toggleSize = () => {
    const next: StickySizeMode = sizeMode === "half" ? "compact" : "half";
    setSizeMode(next);
    try {
      localStorage.setItem(FLOATING_SIZE_KEY, next);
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
          className="group flex items-center gap-2 rounded-full border border-amber-400/50 bg-[var(--surface)]/95 py-1 pl-1 pr-3 shadow-xl backdrop-blur transition hover:scale-105 active:scale-95"
        >
          <ShivMonkey state={monkeyState} size="xs" portraitCrop />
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
    <>
      <div
        className={cn(
          "shiv-fade-up fixed bottom-[4.5rem] right-2.5 sm:right-3 z-40 flex flex-col rounded-2xl border border-amber-400/45 bg-[var(--surface)]/95 shadow-2xl backdrop-blur md:bottom-5 md:right-5 transition-all",
          sizeMode === "half"
            ? "h-[48dvh] min-h-[290px] w-[min(95vw,390px)]"
            : "max-h-[38dvh] w-[min(90vw,310px)]"
        )}
      >
        {/* Top Bar with Expressive SHIV Monkey Beside Sticky Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b bg-gradient-to-r from-amber-500/20 via-orange-500/10 to-indigo-500/10 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <ShivMonkey state={monkeyState} size="sm" portraitCrop />
            <div className="min-w-0">
              <p className="flex items-center gap-1 text-xs font-bold text-[var(--text-primary)]">
                <StickyNote className="h-3.5 w-3.5 text-amber-500" />
                Nitesh&apos;s Sticky Note
              </p>
              <p className="text-[10px] text-[var(--text-muted)]">
                {todayDate} • {completedCount}/{tasks.length} done ({percent}%)
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={toggleSize}
              title={sizeMode === "half" ? "Shrink Sticky" : "Expand to Half Screen"}
              aria-label="Resize sticky note"
              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-elevated)]"
            >
              {sizeMode === "half" ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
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
              aria-label="Collapse sticky note"
              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-elevated)]"
            >
              <Minimize2 className="h-3.5 w-3.5 opacity-70" />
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
        <div className="h-1.5 shrink-0 w-full bg-[var(--surface-elevated)]">
          <div
            className="h-full bg-gradient-to-r from-amber-500 to-emerald-500 transition-all duration-300"
            style={{ width: `${percent}%` }}
          />
        </div>

        {/* Scrollable Task Checklist Body with 3-dot Subtopics trigger */}
        <div className="touch-scroll-y min-h-0 flex-1 space-y-1.5 p-2.5">
          {nextTask && (
            <div className="rounded-xl bg-[var(--accent-soft)]/50 px-2.5 py-1.5 text-[11px]">
              <span className="font-semibold text-[var(--accent)]">Next up: </span>
              <span className="text-[var(--text-primary)]">{nextTask.title}</span>
            </div>
          )}

          {tasks.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">
              No tasks scheduled for {todayDate}. Ask SHIV to add one!
            </p>
          ) : (
            tasks.map((task) => {
              const subs = task.subtasks || [];
              const doneSubs = subs.filter((s) => s.done).length;
              const isDone = task.status === "completed";
              return (
                <div
                  key={task._id}
                  className={cn(
                    "flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs transition",
                    isDone ? "bg-[var(--surface-elevated)]/30 opacity-70" : "bg-[var(--surface-elevated)]/70"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => handleToggleComplete(task)}
                    aria-label={isDone ? "Mark task pending" : "Mark task done"}
                    className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition",
                      isDone
                        ? "border-emerald-500 bg-emerald-500 text-white"
                        : "border-[var(--accent)] text-transparent hover:border-emerald-500 hover:text-emerald-500"
                    )}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        "truncate font-medium",
                        isDone ? "line-through text-[var(--text-muted)]" : "text-[var(--text-primary)]"
                      )}
                    >
                      {task.title}
                    </p>
                    <p className="text-[10px] text-[var(--text-muted)]">
                      {task.estimatedMinutes}m
                      {subs.length > 0 ? ` • ${doneSubs}/${subs.length} topics` : " • Tap ⋯ for topics"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetailTask(task)}
                    aria-label="Task details and subtopics"
                    title="View topic steps & details"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface)]"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </div>
              );
            })
          )}

          {pendingTasks.length === 0 && tasks.length > 0 && (
            <div className="flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-emerald-500">
              <CheckCircle2 className="h-4 w-4" /> All {completedCount} missions finished!
            </div>
          )}
        </div>

        {statusNote && (
          <div className="shrink-0 border-t bg-[var(--surface-elevated)]/60 px-3 py-1.5 text-[10px] text-[var(--text-secondary)]">
            {statusNote}
          </div>
        )}

        {/* Quick Actions Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-t px-2.5 py-2">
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
              title="Pin today's task summary notification"
              className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition hover:bg-[var(--surface-elevated)]"
            >
              <Bell className="h-3 w-3" /> Notify
            </button>
          </div>
        </div>
      </div>

      {/* 3-Dot Subtopics & Task Details Modal */}
      {detailTask && (
        <TaskDetailsModal
          task={detailTask}
          onClose={() => setDetailTask(null)}
          onUpdated={() => loadTodayTasks(todayDate)}
        />
      )}
    </>
  );
}
