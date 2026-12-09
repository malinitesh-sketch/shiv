"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { TaskDetailsModal, type TaskDetailTarget } from "@/components/TaskDetailsModal";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { pushTasksToAndroidHomeWidget } from "@/lib/android/widgetBridge";
import { getClientCache, setClientCache } from "@/lib/client/dataCache";
import { getOfflineStorage, type LocalTaskRecord } from "@/lib/offline/db";
import {
  createTaskSmart,
  deleteTaskSmart,
  flushSyncQueue,
  updateTaskSmart,
} from "@/lib/offline/syncEngine";
import { getISTDateString } from "@/lib/utils";

interface TaskDoc {
  _id: string;
  title: string;
  description?: string;
  category: string;
  subjectCode?: string;
  priority: "low" | "medium" | "high" | "critical";
  status: "pending" | "in_progress" | "completed" | "missed";
  scope: "daily" | "weekly" | "monthly";
  scheduledDate: string;
  dueDate?: string;
  timeSlot: string;
  estimatedMinutes: number;
  isDailyMission: boolean;
  recurringRule: string;
  rescheduleCount: number;
  subtasks?: Array<{ id: string; title: string; done: boolean }>;
  syncStatus?: "pending_sync" | "synced";
}

export default function TasksPage() {
  const [tasks, setTasks] = useState<TaskDoc[]>(() => getClientCache<TaskDoc[]>("tasks_all") || []);
  const [detailTask, setDetailTask] = useState<TaskDetailTarget | null>(null);
  const [dbStatus, setDbStatus] = useState<"DATABASE CONNECTED" | "OFFLINE MODE">("OFFLINE MODE");
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPriority, setEditPriority] = useState<TaskDoc["priority"]>("medium");
  const [filterScope, setFilterScope] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("dsa");
  const [priority, setPriority] = useState<TaskDoc["priority"]>("medium");
  const [scope, setScope] = useState<"daily" | "weekly" | "monthly">("daily");
  const [scheduledDate, setScheduledDate] = useState(getISTDateString(0));
  const [dueDate, setDueDate] = useState("");
  const [estimatedMinutes, setEstimatedMinutes] = useState(45);
  const [recurringRule, setRecurringRule] = useState("none");
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadTasks = useCallback(async () => {
    const storage = getOfflineStorage();
    const params = new URLSearchParams();
    if (filterScope !== "all") params.set("scope", filterScope);
    if (filterStatus !== "all") params.set("status", filterStatus);

    let serverTasks: TaskDoc[] = [];
    let isDbOnline = false;

    try {
      const res = await fetch(`/api/tasks?${params.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as {
          tasks: TaskDoc[];
          offlineMode?: boolean;
          dbStatus?: "DATABASE CONNECTED" | "OFFLINE MODE";
        };
        if (!json.offlineMode) {
          isDbOnline = true;
          serverTasks = json.tasks || [];
          if (filterScope === "all" && filterStatus === "all") {
            await storage.setAllLocalTasks(
              serverTasks.map((t) => ({
                ...t,
                syncStatus: "synced",
                updatedAt: new Date().toISOString(),
                createdAt: new Date().toISOString(),
              })) as LocalTaskRecord[]
            );
          }
        }
      }
    } catch {
      isDbOnline = false;
    }

    setDbStatus(isDbOnline ? "DATABASE CONNECTED" : "OFFLINE MODE");

    const [localTasks, queue] = await Promise.all([
      storage.getLocalTasks(),
      storage.getQueue(),
    ]);
    setPendingSyncCount(queue.length);

    const deletedIds = new Set(localTasks.filter((t) => t.deletedOffline).map((t) => t._id));
    const localMap = new Map(localTasks.filter((t) => !t.deletedOffline).map((t) => [t._id, t]));

    let combined: TaskDoc[] = [];
    if (isDbOnline) {
      const pendingLocalNew = localTasks.filter(
        (t) => !t.deletedOffline && t.syncStatus === "pending_sync" && t._id.startsWith("local_")
      );
      combined = [
        ...pendingLocalNew,
        ...serverTasks
          .filter((st) => !deletedIds.has(st._id))
          .map((st) => localMap.get(st._id) ?? st),
      ];
    } else {
      combined = localTasks
        .filter((t) => !t.deletedOffline)
        .filter((t) => (filterScope === "all" ? true : t.scope === filterScope))
        .filter((t) => (filterStatus === "all" ? true : t.status === filterStatus));
    }

    setTasks(combined);
    if (filterScope === "all" && filterStatus === "all") {
      setClientCache("tasks_all", combined);
      const today = getISTDateString(0);
      pushTasksToAndroidHomeWidget(
        today,
        combined.filter((t) => t.scheduledDate === today)
      );
    }
  }, [filterScope, filterStatus]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const createTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    const res = await createTaskSmart({
      title,
      category,
      priority,
      scope,
      scheduledDate,
      dueDate: dueDate || undefined,
      estimatedMinutes: Number(estimatedMinutes),
      recurringRule,
    });
    setTitle("");
    setBanner(
      res.offlineQueued
        ? "Task saved locally in IndexedDB [SYNC PENDING]."
        : "Task created in MongoDB."
    );
    await loadTasks();
    setBusy(false);
  };

  const toggleStatus = async (t: TaskDoc) => {
    const res = await updateTaskSmart(t._id, {
      status: t.status === "completed" ? "pending" : "completed",
    });
    if (res.offlineQueued) setBanner("Completion saved offline [SYNC PENDING].");
    loadTasks();
  };

  const toggleMission = async (t: TaskDoc) => {
    await updateTaskSmart(t._id, { isDailyMission: !t.isDailyMission });
    loadTasks();
  };

  const moveDate = async (t: TaskDoc, newDate: string) => {
    await updateTaskSmart(t._id, { scheduledDate: newDate });
    loadTasks();
  };

  const saveEdit = async (taskId: string) => {
    if (!editTitle.trim()) return;
    const res = await updateTaskSmart(taskId, { title: editTitle.trim(), priority: editPriority });
    setEditingId(null);
    if (res.offlineQueued) setBanner("Task edit saved locally [SYNC PENDING].");
    loadTasks();
  };

  const deleteTask = async (id: string) => {
    const res = await deleteTaskSmart(id);
    if (res.offlineQueued) setBanner("Task deleted locally [SYNC PENDING].");
    loadTasks();
  };

  const syncNow = async () => {
    setBusy(true);
    const summary = await flushSyncQueue();
    setBanner(
      `Synced ${summary.syncedCount} change(s)${summary.remainingCount > 0 ? ` (${summary.remainingCount} remaining)` : ""}.`
    );
    await loadTasks();
    setBusy(false);
  };

  const generateDaily = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/planner/daily", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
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
        let added = 0;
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
            added++;
          }
        }
        setBanner(`Generated ${added} offline mission(s) in IndexedDB [SYNC PENDING].`);
      } else {
        setBanner(`Selected ${json.plan?.missions.length ?? 0} focused missions for today (max 3/day).`);
      }
      await loadTasks();
    } finally {
      setBusy(false);
    }
  };

  const rescheduleMissed = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/planner/reschedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun: false }),
      });
      const json = (await res.json()) as {
        offlineMode?: boolean;
        result?: { movedCount: number };
      };
      if (json.offlineMode) {
        const today = getISTDateString(0);
        const locals = await getOfflineStorage().getLocalTasks();
        let moved = 0;
        for (const t of locals) {
          if (!t.deletedOffline && t.status !== "completed" && t.scheduledDate < today) {
            await updateTaskSmart(t._id, { scheduledDate: today }, { isOnline: false });
            moved++;
          }
        }
        setBanner(
          moved > 0
            ? `Rescheduled ${moved} offline overdue task(s) to today [SYNC PENDING].`
            : "No overdue local tasks found."
        );
      } else {
        setBanner(
          json.result?.movedCount
            ? `Rescheduled ${json.result.movedCount} overdue task(s) into balanced upcoming slots.`
            : "No overdue tasks found."
        );
      }
      await loadTasks();
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">Daily Planner &amp; Tasks</h1>
              <Badge
                variant={
                  pendingSyncCount > 0
                    ? "warning"
                    : dbStatus === "DATABASE CONNECTED"
                      ? "success"
                      : "accent"
                }
              >
                {pendingSyncCount > 0 ? `SYNC PENDING (${pendingSyncCount})` : dbStatus}
              </Badge>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              2–3 meaningful missions/day, sleep-protected capacity, offline IndexedDB CRUD, and intelligent rescheduling.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {pendingSyncCount > 0 && (
              <Button size="sm" variant="secondary" onClick={syncNow} disabled={busy}>
                <RefreshCw className="h-3.5 w-3.5" /> Sync ({pendingSyncCount})
              </Button>
            )}
            <Button size="sm" onClick={generateDaily} disabled={busy}>
              <Sparkles className="h-3.5 w-3.5" /> Generate Daily Missions
            </Button>
            <Button size="sm" variant="secondary" onClick={rescheduleMissed} disabled={busy}>
              <RefreshCw className="h-3.5 w-3.5" /> Reschedule Overdue
            </Button>
          </div>
        </div>

        {banner && (
          <div className="rounded-xl bg-[var(--accent-soft)] px-4 py-2.5 text-xs font-medium text-[var(--accent)]">
            {banner}
          </div>
        )}

        <Card>
          <form onSubmit={createTask} className="grid gap-3 md:grid-cols-6">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="New task title (e.g. Linked List implementation in Java)"
              required
              className="rounded-xl border bg-transparent px-3 py-2 text-sm md:col-span-2"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-xl border bg-[var(--surface)] px-3 py-2 text-sm"
            >
              <option value="dsa">DSA</option>
              <option value="leetcode">LeetCode</option>
              <option value="codechef">CodeChef</option>
              <option value="college">College</option>
              <option value="java">Java</option>
              <option value="python">Python</option>
              <option value="project">Project</option>
              <option value="revision">Revision</option>
              <option value="personal">Personal</option>
            </select>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskDoc["priority"])}
              className="rounded-xl border bg-[var(--surface)] px-3 py-2 text-sm"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            <input
              type="date"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              className="rounded-xl border bg-transparent px-3 py-2 text-sm"
            />
            <Button type="submit" disabled={busy}>
              <Plus className="h-4 w-4" /> Add Task
            </Button>

            <div className="flex flex-wrap items-center gap-3 md:col-span-6 text-xs">
              <label className="flex items-center gap-1.5">
                Scope:
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value as "daily" | "weekly" | "monthly")}
                  className="rounded-lg border bg-[var(--surface)] px-2 py-1"
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5">
                Recurring:
                <select
                  value={recurringRule}
                  onChange={(e) => setRecurringRule(e.target.value)}
                  className="rounded-lg border bg-[var(--surface)] px-2 py-1"
                >
                  <option value="none">None</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="sunday">Every Sunday</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5">
                Est (min):
                <input
                  type="number"
                  min={5}
                  max={360}
                  value={estimatedMinutes}
                  onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                  className="w-16 rounded-lg border bg-transparent px-2 py-1"
                />
              </label>
              <label className="flex items-center gap-1.5">
                Due Date:
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="rounded-lg border bg-transparent px-2 py-1"
                />
              </label>
            </div>
          </form>
        </Card>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {["all", "daily", "weekly", "monthly"].map((sc) => (
            <button
              key={sc}
              onClick={() => setFilterScope(sc)}
              className={`rounded-full px-3 py-1.5 font-medium capitalize ${filterScope === sc
                ? "bg-[var(--accent)] text-white"
                : "border bg-[var(--surface)] text-[var(--text-secondary)]"
                }`}
            >
              {sc} scope
            </button>
          ))}
          <span className="mx-1 text-[var(--text-muted)]">|</span>
          {["all", "pending", "completed"].map((st) => (
            <button
              key={st}
              onClick={() => setFilterStatus(st)}
              className={`rounded-full px-3 py-1.5 font-medium capitalize ${filterStatus === st
                ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                : "border bg-[var(--surface)] text-[var(--text-secondary)]"
                }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          {tasks.length === 0 ? (
            <EmptyState
              title="No matching tasks"
              description="Create a task above or let SHIV generate today's focused missions."
            />
          ) : (
            tasks.map((t) => (
              <Card key={t._id} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <button onClick={() => toggleStatus(t)} className="mt-0.5">
                    <CheckCircle2
                      className={`h-5 w-5 ${t.status === "completed" ? "text-emerald-500" : "text-[var(--text-muted)]"
                        }`}
                    />
                  </button>
                  <div className="flex-1">
                    {editingId === t._id ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="rounded-lg border bg-transparent px-2.5 py-1 text-sm"
                        />
                        <select
                          value={editPriority}
                          onChange={(e) => setEditPriority(e.target.value as TaskDoc["priority"])}
                          className="rounded-lg border bg-[var(--surface)] px-2 py-1 text-xs"
                        >
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                          <option value="critical">Critical</option>
                        </select>
                        <button
                          onClick={() => saveEdit(t._id)}
                          aria-label="Save edit"
                          className="rounded-lg bg-emerald-600 p-1 text-white"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => setEditingId(null)}
                          aria-label="Cancel edit"
                          className="rounded-lg border p-1"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <p
                        className={`text-sm font-semibold ${t.status === "completed" ? "line-through text-[var(--text-muted)]" : ""
                          }`}
                      >
                        {t.title}
                      </p>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <Badge variant="accent">{t.category}</Badge>
                      <Badge variant={t.priority === "critical" || t.priority === "high" ? "warning" : "default"}>
                        {t.priority}
                      </Badge>
                      <Badge>{t.scope}</Badge>
                      {t.isDailyMission && <Badge variant="success">Daily Mission</Badge>}
                      {t.subtasks && t.subtasks.length > 0 && (
                        <Badge variant="success">
                          {t.subtasks.filter((s) => s.done).length}/{t.subtasks.length} topics
                        </Badge>
                      )}
                      {t.syncStatus === "pending_sync" && <Badge variant="warning">Pending Sync</Badge>}
                      <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                        <CalendarDays className="h-3 w-3" /> {t.scheduledDate}
                      </span>
                      <span className="text-[var(--text-muted)]">{t.estimatedMinutes}m</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDetailTask(t)}
                    aria-label="Topic steps and details"
                    title="Topic checklist & details"
                    className="rounded-lg border p-1.5 text-[var(--accent)] hover:bg-[var(--surface-elevated)]"
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => {
                      setEditingId(t._id);
                      setEditTitle(t.title);
                      setEditPriority(t.priority);
                    }}
                    aria-label="Edit task"
                    className="rounded-lg border p-1.5 hover:bg-[var(--surface-elevated)]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => toggleMission(t)}
                    className="rounded-lg border px-2.5 py-1 text-xs hover:bg-[var(--surface-elevated)]"
                  >
                    {t.isDailyMission ? "Unpin Mission" : "Pin Mission"}
                  </button>
                  <input
                    type="date"
                    value={t.scheduledDate}
                    onChange={(e) => moveDate(t, e.target.value)}
                    className="rounded-lg border bg-transparent px-2 py-1 text-xs"
                  />
                  <button
                    onClick={() => deleteTask(t._id)}
                    aria-label="Delete task"
                    className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </Card>
            ))
          )}
        </div>
      </div>

      {detailTask && (
        <TaskDetailsModal
          task={detailTask}
          onClose={() => setDetailTask(null)}
          onUpdated={() => loadTasks()}
        />
      )}
    </AppShell>
  );
}
