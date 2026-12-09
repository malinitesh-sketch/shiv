"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bot,
  Calendar,
  CheckCircle2,
  Clock,
  Code2,
  Flame,
  FolderGit2,
  MoreHorizontal,
  RefreshCw,
  Send,
  Sparkles,
  Target,
  UploadCloud,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AIStatusWidget } from "@/components/AIStatusWidget";
import { ShivMonkey, type MonkeyState } from "@/components/ShivMonkey";
import { TaskDetailsModal, type TaskDetailTarget } from "@/components/TaskDetailsModal";
import { Badge, Button, Card, DashboardSkeleton, ProgressBar } from "@/components/ui";
import { getClientCache, setClientCache } from "@/lib/client/dataCache";
import { buildOfflineDashboardFallback } from "@/lib/db/academicDefaults";
import { getOfflineStorage } from "@/lib/offline/db";
import { createTaskSmart, runInstructionSmart, updateTaskSmart } from "@/lib/offline/syncEngine";
import { getISTDateString } from "@/lib/utils";

interface DashboardData {
  today: string;
  displayDate: string;
  dayName: string;
  greeting: string;
  databaseAvailable?: boolean;
  dbStatus?: "DATABASE CONNECTED" | "OFFLINE MODE";
  offlineMode?: boolean;
  aiStatus: {
    mode: string;
    providerName: string;
    connected: boolean;
    model: string;
  };
  settings?: {
    ownerName: string;
    division: string;
    examModeEnabled: boolean;
  };
  dailyProgress: {
    completedToday: number;
    totalToday: number;
    percent: number;
    focusMinutesToday: number;
    overdueCount: number;
  };
  missions: Array<{
    _id: string;
    title: string;
    category: string;
    priority: string;
    status: string;
    estimatedMinutes: number;
    subjectCode?: string;
    subtasks?: Array<{ id: string; title: string; done: boolean }>;
  }>;
  pendingTasks: Array<{
    _id: string;
    title: string;
    scheduledDate: string;
    priority: string;
    category: string;
  }>;
  completedTasks: Array<{
    _id: string;
    title: string;
    category: string;
  }>;
  upcomingDeadlines: {
    assignments: Array<{
      _id: string;
      subjectCode: string;
      title: string;
      dueDate?: string;
      status: string;
    }>;
    exams: Array<{
      _id: string;
      subjectCode: string;
      title: string;
      examDate: string;
      examType: string;
    }>;
  };
  todayTimetable: Array<{
    startTime: string;
    endTime: string;
    subjectCode: string;
    title?: string;
    type: string;
  }>;
  progress: {
    dsa: { implemented: number; total: number; percent: number };
    leetcode: { solved: number; attempted: number; revision: number; target: number };
    codechef: { solved: number; sessions: number; latestRating: number | null };
    python: { completed: number; total: number; percent: number };
    java: { completed: number; total: number; percent: number };
  };
  activeProjects: Array<{
    _id: string;
    title: string;
    status: string;
    category: string;
    nextMilestone?: string;
  }>;
  recommendations: string[];
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(() =>
    getClientCache<DashboardData>("dashboard")
  );
  const [dropInput, setDropInput] = useState("");
  const [dropStatus, setDropStatus] = useState<string | null>(null);
  const [aiInput, setAiInput] = useState("");
  const [aiReply, setAiReply] = useState<{ message: string; actionLogId?: string; requiresConfirmation?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [justCompleted, setJustCompleted] = useState(false);
  const [detailTask, setDetailTask] = useState<TaskDetailTarget | null>(null);

  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  const loadDashboard = useCallback(async () => {
    const storage = getOfflineStorage();
    const [localTasks, queue] = await Promise.all([
      storage.getLocalTasks(),
      storage.getQueue(),
    ]);
    setPendingSyncCount(queue.length);

    let base: DashboardData | null = null;
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as DashboardData;
        if (json.databaseAvailable) {
          await storage.setCache("dashboard_snapshot", json);
          base = json;
        } else {
          const cached = await storage.getCache<DashboardData>("dashboard_snapshot");
          base = cached
            ? { ...cached, databaseAvailable: false, dbStatus: "OFFLINE MODE", offlineMode: true }
            : json;
        }
      }
    } catch {
      const cached = await storage.getCache<DashboardData>("dashboard_snapshot");
      base = cached
        ? { ...cached, databaseAvailable: false, dbStatus: "OFFLINE MODE", offlineMode: true }
        : (buildOfflineDashboardFallback() as DashboardData);
    }

    if (!base) {
      base = buildOfflineDashboardFallback() as DashboardData;
    }

    // Merge IndexedDB local tasks into Dashboard lists so offline CRUD reflects immediately
    const activeLocal = localTasks.filter((t) => !t.deletedOffline);
    const localMap = new Map(activeLocal.map((t) => [t._id, t]));
    const deletedIds = new Set(localTasks.filter((t) => t.deletedOffline).map((t) => t._id));

    const mergedPending = [
      ...activeLocal.filter((t) => t.status !== "completed" && t.syncStatus === "pending_sync"),
      ...base.pendingTasks
        .filter((t) => !deletedIds.has(t._id))
        .map((t) => localMap.get(t._id) ?? t)
        .filter((t) => !("status" in t) || t.status !== "completed"),
    ];
    const mergedCompleted = [
      ...activeLocal.filter((t) => t.status === "completed"),
      ...base.completedTasks.filter((t) => !deletedIds.has(t._id) && !localMap.has(t._id)),
    ];
    const mergedMissions = [
      ...activeLocal.filter((t) => t.isDailyMission || (t.scheduledDate === base.today && t.syncStatus === "pending_sync")),
      ...base.missions
        .filter((m) => !deletedIds.has(m._id) && !localMap.has(m._id)),
    ].slice(0, 3);

    const completedCount = mergedCompleted.length;
    const totalCount = Math.max(mergedPending.length + completedCount, mergedMissions.length);

    const dashboardPayload: DashboardData = {
      ...base,
      missions: mergedMissions,
      pendingTasks: mergedPending,
      completedTasks: mergedCompleted,
      dailyProgress: {
        ...base.dailyProgress,
        completedToday: base.databaseAvailable ? base.dailyProgress.completedToday : completedCount,
        totalToday: base.databaseAvailable ? base.dailyProgress.totalToday : totalCount,
        percent: base.databaseAvailable
          ? base.dailyProgress.percent
          : totalCount > 0
            ? Math.round((completedCount / totalCount) * 100)
            : 0,
      },
    };
    setClientCache("dashboard", dashboardPayload);
    setData(dashboardPayload);
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleToggleTask = async (taskId: string, currentStatus: string) => {
    if (currentStatus !== "completed") {
      setJustCompleted(true);
      setTimeout(() => setJustCompleted(false), 3000);
    }
    await updateTaskSmart(taskId, {
      status: currentStatus === "completed" ? "pending" : "completed",
    });
    loadDashboard();
  };

  const handleGeneratePlan = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/planner/daily", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          offlineMode?: boolean;
          plan?: {
            date: string;
            missions: Array<{
              title: string;
              category: string;
              priority: "low" | "medium" | "high" | "critical";
              estimatedMinutes: number;
            }>;
          };
        };
        if (json.offlineMode && json.plan?.missions) {
          const existingLocal = await getOfflineStorage().getLocalTasks();
          for (const m of json.plan.missions) {
            const already = existingLocal.some(
              (t) => !t.deletedOffline && t.scheduledDate === json.plan!.date && t.title === m.title
            );
            if (!already) {
              await createTaskSmart(
                {
                  title: m.title,
                  category: m.category,
                  priority: m.priority,
                  scheduledDate: json.plan.date,
                  estimatedMinutes: m.estimatedMinutes,
                  isDailyMission: true,
                },
                { isOnline: false }
              );
            }
          }
        }
      }
      await loadDashboard();
    } finally {
      setBusy(false);
    }
  };

  const handleReschedule = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/planner/reschedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun: false }),
      });
      if (res.ok) {
        const json = (await res.json()) as { offlineMode?: boolean };
        if (json.offlineMode) {
          const today = getISTDateString(0);
          const locals = await getOfflineStorage().getLocalTasks();
          for (const t of locals) {
            if (!t.deletedOffline && t.status !== "completed" && t.scheduledDate < today) {
              await updateTaskSmart(t._id, { scheduledDate: today }, { isOnline: false });
            }
          }
        }
      }
      await loadDashboard();
    } finally {
      setBusy(false);
    }
  };

  const handleQuickDrop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dropInput.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/dropzone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawContent: dropInput, autoApply: true }),
      });
      const json = (await res.json()) as {
        offlineMode?: boolean;
        item?: {
          classification: string;
          summary: string;
          status: string;
          extractedData?: Record<string, unknown>;
        };
        appliedResult?: { message: string } | null;
        error?: string;
      };
      if (res.ok && json.item) {
        if (json.offlineMode) {
          const title = String(json.item.extractedData?.title || dropInput.trim().slice(0, 90));
          await createTaskSmart(
            {
              title,
              category:
                json.item.classification === "Revision Requirement" ? "revision" : "personal",
              priority: "medium",
              scheduledDate:
                typeof json.item.extractedData?.scheduledDate === "string"
                  ? json.item.extractedData.scheduledDate
                  : getISTDateString(0),
            },
            { isOnline: false }
          );
          setDropStatus(`Offline Drop (${json.item.classification}): Saved "${title}" to IndexedDB [SYNC PENDING].`);
        } else {
          setDropStatus(
            json.appliedResult?.message ||
            `Classified as ${json.item.classification} (Needs review in Drop Zone)`
          );
        }
        setDropInput("");
        await loadDashboard();
      } else {
        setDropStatus(json.error || "Failed to process item.");
      }
    } catch {
      await createTaskSmart(
        {
          title: dropInput.trim().slice(0, 90),
          category: "personal",
          priority: "medium",
          scheduledDate: getISTDateString(0),
        },
        { isOnline: false }
      );
      setDropStatus("Saved offline to IndexedDB [SYNC PENDING].");
      setDropInput("");
      await loadDashboard();
    } finally {
      setBusy(false);
    }
  };

  const handleQuickAI = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiInput.trim()) return;
    setBusy(true);
    try {
      const res = await runInstructionSmart(aiInput);
      setAiReply({
        message: res.message,
        actionLogId: res.serverResult?.actionLogId,
        requiresConfirmation: res.serverResult?.requiresConfirmation,
      });
      setAiInput("");
      await loadDashboard();
    } catch (err) {
      setAiReply({ message: err instanceof Error ? err.message : "AI command failed." });
    }
    setBusy(false);
  };

  return (
    <AppShell>
      {!data ? (
        <DashboardSkeleton />
      ) : (
        <div className="space-y-4 sm:space-y-6">
          {/* Header Greeting + Animated SHIV Monkey + Daily Progress */}
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3.5">
              <Link href="/ai" className="shrink-0" title="Talk to SHIV">
                <ShivMonkey
                  size="md"
                  state={
                    (justCompleted || (data.dailyProgress.totalToday > 0 && data.dailyProgress.percent === 100)
                      ? "completed"
                      : data.dailyProgress.overdueCount > 0
                        ? "working"
                        : "welcome") as MonkeyState
                  }
                />
              </Link>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                  <Calendar className="h-3.5 w-3.5" />
                  <span>{data.displayDate}</span>
                  <span>•</span>
                  <span>Div {data.settings?.division || "4CSE4"}</span>
                  {data.settings?.examModeEnabled && <Badge variant="warning">Exam Mode Active</Badge>}
                  <Badge
                    variant={
                      pendingSyncCount > 0
                        ? "warning"
                        : data.databaseAvailable
                          ? "success"
                          : "accent"
                    }
                  >
                    {pendingSyncCount > 0
                      ? `SYNC PENDING (${pendingSyncCount})`
                      : data.databaseAvailable
                        ? "DATABASE CONNECTED"
                        : "OFFLINE MODE"}
                  </Badge>
                </div>
                <h1 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight">
                  {data.greeting},{" "}
                  {data.settings?.ownerName &&
                    data.settings.ownerName !== "Shiv Owner" &&
                    data.settings.ownerName !== "Shiv"
                    ? data.settings.ownerName
                    : "Nitesh"}
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={handleGeneratePlan} disabled={busy}>
                <Sparkles className="h-3.5 w-3.5" /> Generate Today&apos;s Missions
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => window.dispatchEvent(new CustomEvent("shiv:open-sticky"))}
              >
                Sticky Note
              </Button>
              {data.dailyProgress.overdueCount > 0 && (
                <Button size="sm" variant="secondary" onClick={handleReschedule} disabled={busy}>
                  <RefreshCw className="h-3.5 w-3.5" /> Reschedule {data.dailyProgress.overdueCount} Overdue
                </Button>
              )}
            </div>
          </div>

          {/* Quick AI Command & Quick Drop Zone Row */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-[var(--accent)]" />
                  <h2 className="text-sm font-semibold">AI Manager (EN / ગુજરાતી / Hinglish)</h2>
                </div>
                <AIStatusWidget compact onSyncComplete={loadDashboard} />
              </div>
              <form onSubmit={handleQuickAI} className="flex min-w-0 gap-2">
                <input
                  value={aiInput}
                  onChange={(e) => setAiInput(e.target.value)}
                  placeholder='e.g. "Tomorrow add Linked List" or "Today I solved LeetCode 203"'
                  className="min-w-0 flex-1 rounded-xl border bg-transparent px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
                />
                <Button type="submit" size="sm" disabled={busy} className="shrink-0">
                  <Send className="h-3.5 w-3.5" /> Run
                </Button>
              </form>
              {aiReply && (
                <div className="flex items-center justify-between rounded-xl bg-[var(--surface-elevated)] px-3 py-2 text-xs">
                  <span>{aiReply.message}</span>
                  <Link href="/ai" className="font-medium text-[var(--accent)]">
                    Console →
                  </Link>
                </div>
              )}
            </Card>

            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <UploadCloud className="h-4 w-4 text-[var(--accent)]" />
                  <h2 className="text-sm font-semibold">Quick Drop Zone</h2>
                </div>
                <Link href="/dropzone" className="text-xs text-[var(--accent)] hover:underline">
                  Upload PDF / Image →
                </Link>
              </div>
              <form onSubmit={handleQuickDrop} className="flex min-w-0 gap-2">
                <input
                  value={dropInput}
                  onChange={(e) => setDropInput(e.target.value)}
                  placeholder="Drop notes, doubts, LeetCode status, or links..."
                  className="min-w-0 flex-1 rounded-xl border bg-transparent px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
                />
                <Button type="submit" size="sm" variant="secondary" disabled={busy} className="shrink-0">
                  Drop
                </Button>
              </form>
              {dropStatus && (
                <p className="rounded-xl bg-[var(--surface-elevated)] px-3 py-2 text-xs">
                  {dropStatus}
                </p>
              )}
            </Card>
          </div>

          {/* Daily Progress + Coding Trackers KPI Row */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
            <Card className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>Daily Progress</span>
                <Flame className="h-4 w-4 text-amber-500" />
              </div>
              <p className="text-2xl font-bold">{data.dailyProgress.percent}%</p>
              <ProgressBar value={data.dailyProgress.percent} />
              <p className="text-[11px] text-[var(--text-muted)]">
                {data.dailyProgress.completedToday}/{data.dailyProgress.totalToday} tasks •{" "}
                {data.dailyProgress.focusMinutesToday}m focus
              </p>
            </Card>

            <Card className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>DSA (Java)</span>
                <Code2 className="h-4 w-4 text-indigo-500" />
              </div>
              <p className="text-2xl font-bold">
                {data.progress.dsa.implemented}/{data.progress.dsa.total}
              </p>
              <ProgressBar value={data.progress.dsa.percent} />
              <p className="text-[11px] text-[var(--text-muted)]">Topics implemented in Java</p>
            </Card>

            <Card className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>LeetCode Goal</span>
                <Target className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="text-2xl font-bold">
                {data.progress.leetcode.solved}
                <span className="text-sm font-normal text-[var(--text-muted)]">
                  /{data.progress.leetcode.target}
                </span>
              </p>
              <ProgressBar
                value={(data.progress.leetcode.solved / Math.max(1, data.progress.leetcode.target)) * 100}
              />
              <p className="text-[11px] text-[var(--text-muted)]">
                {data.progress.leetcode.attempted} attempted • {data.progress.leetcode.revision} revise
              </p>
            </Card>

            <Card className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>CodeChef</span>
                <Sparkles className="h-4 w-4 text-sky-500" />
              </div>
              <p className="text-2xl font-bold">{data.progress.codechef.solved} solved</p>
              <p className="text-[11px] text-[var(--text-muted)]">
                {data.progress.codechef.sessions} logged session(s)
                {data.progress.codechef.latestRating ? ` • Rating ${data.progress.codechef.latestRating}` : ""}
              </p>
            </Card>

            <Card className="col-span-2 space-y-2 lg:col-span-1">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>Python &amp; FastAPI</span>
                <Code2 className="h-4 w-4 text-teal-500" />
              </div>
              <p className="text-2xl font-bold">{data.progress.python.percent}%</p>
              <ProgressBar value={data.progress.python.percent} />
              <p className="text-[11px] text-[var(--text-muted)]">
                {data.progress.python.completed}/{data.progress.python.total} milestones
              </p>
            </Card>
          </div>

          {/* Today's Main Missions + AI Recommendations + Timetable */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="space-y-3 lg:col-span-2">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">Today&apos;s Main Missions (2–3 Deep Tasks)</h2>
                <Link href="/tasks" className="text-xs text-[var(--accent)] hover:underline">
                  All tasks →
                </Link>
              </div>
              {data.missions.length === 0 ? (
                <div className="rounded-xl border border-dashed p-6 text-center text-xs text-[var(--text-muted)]">
                  No daily missions selected yet. Click &ldquo;Generate Today&apos;s Missions&rdquo; above.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {data.missions.map((m) => (
                    <div
                      key={m._id}
                      className="flex items-center justify-between gap-3 rounded-xl border bg-[var(--surface-elevated)]/60 p-3"
                    >
                      <button
                        onClick={() => handleToggleTask(m._id, m.status)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <CheckCircle2
                          className={`h-5 w-5 shrink-0 ${m.status === "completed" ? "text-emerald-500" : "text-[var(--text-muted)]"
                            }`}
                        />
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-medium ${m.status === "completed" ? "line-through text-[var(--text-muted)]" : ""
                              }`}
                          >
                            {m.title}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                            <Badge variant="accent">{m.category}</Badge>
                            {m.subjectCode && <Badge>{m.subjectCode}</Badge>}
                            {m.subtasks && m.subtasks.length > 0 && (
                              <Badge variant="success">
                                {m.subtasks.filter((s) => s.done).length}/{m.subtasks.length} topics
                              </Badge>
                            )}
                            <span>{m.estimatedMinutes} min</span>
                            <span>• {m.priority}</span>
                          </div>
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailTask(m)}
                          aria-label="Task topic steps"
                          title="Topic checklist & details"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border text-[var(--text-secondary)] hover:bg-[var(--surface)]"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                        <Link
                          href="/modes"
                          className="rounded-lg border px-2.5 py-1 text-xs font-medium hover:bg-[var(--surface)]"
                        >
                          Focus
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  AI Recommendations
                </h3>
                <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                  {data.recommendations.map((rec, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>

            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">{data.dayName} Timetable</h2>
                <Link href="/college" className="text-xs text-[var(--accent)] hover:underline">
                  Edit →
                </Link>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between rounded-lg bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[var(--text-muted)]">
                  <span>Morning Bus</span>
                  <span>05:35 – 06:45</span>
                </div>
                {data.todayTimetable.map((slot, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between rounded-xl border px-3 py-2"
                  >
                    <div>
                      <p className="font-semibold">{slot.title || slot.subjectCode}</p>
                      <p className="text-[11px] text-[var(--text-muted)] capitalize">{slot.type}</p>
                    </div>
                    <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                      {slot.startTime}–{slot.endTime}
                    </span>
                  </div>
                ))}
                <div className="flex items-center justify-between rounded-lg bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[var(--text-muted)]">
                  <span>Return Bus</span>
                  <span>14:25 – 16:00</span>
                </div>
              </div>
            </Card>
          </div>

          {/* Pending, Completed, Upcoming Deadlines, Active Projects */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Card className="space-y-2.5">
              <h2 className="text-sm font-semibold">Pending Tasks ({data.pendingTasks.length})</h2>
              <div className="space-y-2 text-xs">
                {data.pendingTasks.slice(0, 5).map((t) => (
                  <div key={t._id} className="flex items-center justify-between gap-2 rounded-lg border p-2">
                    <span className="truncate font-medium">{t.title}</span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="text-[10px] text-[var(--text-muted)]">{t.scheduledDate}</span>
                      <button
                        type="button"
                        onClick={() => setDetailTask({ ...t, status: "pending" })}
                        aria-label="Open task details"
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-elevated)]"
                      >
                        <MoreHorizontal className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {data.pendingTasks.length === 0 && (
                  <p className="text-xs text-[var(--text-muted)]">All caught up.</p>
                )}
              </div>
            </Card>

            <Card className="space-y-2.5">
              <h2 className="text-sm font-semibold">Completed Tasks ({data.completedTasks.length})</h2>
              <div className="space-y-2 text-xs">
                {data.completedTasks.slice(0, 5).map((t) => (
                  <div key={t._id} className="flex items-center gap-2 rounded-lg border p-2 text-[var(--text-muted)]">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span className="truncate line-through">{t.title}</span>
                  </div>
                ))}
                {data.completedTasks.length === 0 && (
                  <p className="text-xs text-[var(--text-muted)]">No completed tasks logged yet.</p>
                )}
              </div>
            </Card>

            <Card className="space-y-2.5">
              <h2 className="text-sm font-semibold">Upcoming Deadlines</h2>
              <div className="space-y-2 text-xs">
                {data.upcomingDeadlines.exams.map((ex) => (
                  <div key={ex._id} className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2">
                    <p className="font-semibold">
                      {ex.subjectCode}: {ex.title}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {ex.examType} • {ex.examDate}
                    </p>
                  </div>
                ))}
                {data.upcomingDeadlines.assignments.map((a) => (
                  <div key={a._id} className="rounded-lg border p-2">
                    <p className="font-medium">
                      {a.subjectCode}: {a.title}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Due: {a.dueDate || "No date set"}
                    </p>
                  </div>
                ))}
                {data.upcomingDeadlines.exams.length === 0 &&
                  data.upcomingDeadlines.assignments.length === 0 && (
                    <p className="text-xs text-[var(--text-muted)]">No upcoming assignments or exams.</p>
                  )}
              </div>
            </Card>

            <Card className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Active Projects</h2>
                <Link href="/labs" className="text-xs text-[var(--accent)]">
                  Labs →
                </Link>
              </div>
              <div className="space-y-2 text-xs">
                {data.activeProjects.map((p) => (
                  <div key={p._id} className="flex items-start gap-2 rounded-lg border p-2">
                    <FolderGit2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{p.title}</p>
                      <p className="text-[10px] text-[var(--text-muted)]">
                        {p.category} • {p.status}
                      </p>
                    </div>
                  </div>
                ))}
                {data.activeProjects.length === 0 && (
                  <p className="text-xs text-[var(--text-muted)]">
                    Add project ideas in Creative Lab or Drop Zone.
                  </p>
                )}
              </div>
            </Card>
          </div>
        </div>
      )}
      {detailTask && (
        <TaskDetailsModal
          task={detailTask}
          onClose={() => setDetailTask(null)}
          onUpdated={() => loadDashboard()}
        />
      )}
    </AppShell>
  );
}
