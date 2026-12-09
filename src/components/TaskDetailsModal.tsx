"use client";

import React, { useState } from "react";
import { CheckSquare, ListChecks, Plus, Sparkles, Square, Trash2, X } from "lucide-react";
import { Badge, Button, ProgressBar } from "@/components/ui";
import { updateTaskSmart } from "@/lib/offline/syncEngine";
import { suggestSubtopicsForTask, type TaskSubtopic } from "@/lib/planner/subtopics";

export interface TaskDetailTarget {
  _id: string;
  title: string;
  description?: string;
  category: string;
  subjectCode?: string;
  priority?: string;
  status: string;
  scheduledDate?: string;
  estimatedMinutes?: number;
  notes?: string;
  subtasks?: TaskSubtopic[];
}

export function TaskDetailsModal({
  task,
  onClose,
  onUpdated,
}: {
  task: TaskDetailTarget | null;
  onClose: () => void;
  onUpdated?: (updatedSubtasks: TaskSubtopic[], nextStatus?: string) => void;
}) {
  const [subtasks, setSubtasks] = useState<TaskSubtopic[]>(task?.subtasks || []);
  const [newStep, setNewStep] = useState("");
  const [saving, setSaving] = useState(false);

  if (!task) return null;

  const doneCount = subtasks.filter((s) => s.done).length;
  const percent = subtasks.length > 0 ? Math.round((doneCount / subtasks.length) * 100) : 0;

  const persistSubtasks = async (next: TaskSubtopic[], nextTaskStatus?: string) => {
    setSubtasks(next);
    setSaving(true);
    try {
      const patch: {
        subtasks: TaskSubtopic[];
        status?: "pending" | "in_progress" | "completed" | "missed";
      } = { subtasks: next };
      if (nextTaskStatus) {
        patch.status = nextTaskStatus as "pending" | "in_progress" | "completed" | "missed";
      }
      await updateTaskSmart(task._id, patch);
      window.dispatchEvent(new CustomEvent("shiv:queue-changed"));
      onUpdated?.(next, nextTaskStatus);
    } finally {
      setSaving(false);
    }
  };

  const toggleSubtopic = (id: string) => {
    const next = subtasks.map((s) => (s.id === id ? { ...s, done: !s.done } : s));
    const allDone = next.length > 0 && next.every((s) => s.done);
    persistSubtasks(next, allDone && task.status !== "completed" ? "completed" : undefined);
  };

  const addCustomSubtopic = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newStep.trim();
    if (!title) return;
    const next: TaskSubtopic[] = [
      ...subtasks,
      { id: `sub_${Date.now().toString(36)}`, title, done: false },
    ];
    setNewStep("");
    persistSubtasks(next);
  };

  const removeSubtopic = (id: string) => {
    persistSubtasks(subtasks.filter((s) => s.id !== id));
  };

  const handleAutoSplit = () => {
    const suggested = suggestSubtopicsForTask(task.title, task.category, task.subjectCode);
    const existingTitles = new Set(subtasks.map((s) => s.title.toLowerCase()));
    const merged = [...subtasks, ...suggested.filter((s) => !existingTitles.has(s.title.toLowerCase()))];
    persistSubtasks(merged);
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-end justify-center bg-black/60 backdrop-blur-[2px] md:items-center"
      onClick={onClose}
    >
      <div
        className="touch-scroll-y max-h-[86dvh] w-full rounded-t-3xl border bg-[var(--surface)] p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[var(--text-primary)] shadow-2xl md:max-w-lg md:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b pb-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <Badge variant="accent">{task.category}</Badge>
              {task.subjectCode && <Badge>{task.subjectCode}</Badge>}
              {task.priority && <Badge variant={task.priority === "high" || task.priority === "critical" ? "warning" : "default"}>{task.priority}</Badge>}
              {task.scheduledDate && <span className="text-[11px] text-[var(--text-muted)]">{task.scheduledDate}</span>}
              {task.estimatedMinutes && <span className="text-[11px] text-[var(--text-muted)]">• {task.estimatedMinutes}m</span>}
            </div>
            <h2 className="text-base font-bold leading-snug break-words">{task.title}</h2>
            {(task.description || task.notes) && (
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {task.description || task.notes}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close task details"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl hover:bg-[var(--surface-elevated)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Topic Breakdown Header */}
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              <ListChecks className="h-4 w-4 text-[var(--accent)]" />
              Topic Steps ({doneCount}/{subtasks.length})
            </h3>
            <Button size="sm" variant="secondary" onClick={handleAutoSplit} disabled={saving}>
              <Sparkles className="h-3.5 w-3.5" /> Auto-Split Topics
            </Button>
          </div>

          {subtasks.length > 0 && <ProgressBar value={percent} />}

          {/* Subtasks List */}
          <div className="space-y-1.5 pt-1">
            {subtasks.length === 0 ? (
              <div className="rounded-xl border border-dashed p-4 text-center text-xs text-[var(--text-muted)]">
                No sub-topics divided yet. Tap <strong>Auto-Split Topics</strong> above (great for DSA like Linked
                List, Trees, HashMap!) or add your own steps below.
              </div>
            ) : (
              subtasks.map((sub) => (
                <div
                  key={sub.id}
                  className="flex items-center justify-between gap-2 rounded-xl border bg-[var(--surface-elevated)]/60 px-3 py-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => toggleSubtopic(sub.id)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    {sub.done ? (
                      <CheckSquare className="h-4 w-4 shrink-0 text-emerald-500" />
                    ) : (
                      <Square className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                    )}
                    <span
                      className={`break-words ${
                        sub.done ? "line-through text-[var(--text-muted)]" : "text-[var(--text-primary)] font-medium"
                      }`}
                    >
                      {sub.title}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSubtopic(sub.id)}
                    aria-label="Remove subtopic"
                    className="shrink-0 p-1 text-[var(--text-muted)] hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Add Custom Subtopic Step */}
          <form onSubmit={addCustomSubtopic} className="flex gap-2 pt-2">
            <input
              value={newStep}
              onChange={(e) => setNewStep(e.target.value)}
              placeholder="Add smaller topic step (e.g. Reverse Linked List)..."
              className="min-w-0 flex-1 rounded-xl border bg-[var(--surface-elevated)] px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
            />
            <Button type="submit" size="sm" disabled={saving || !newStep.trim()}>
              <Plus className="h-3.5 w-3.5" /> Add
            </Button>
          </form>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t pt-3">
          <span className="text-[11px] text-[var(--text-muted)]">
            {saving ? "Saving progress..." : "Saved automatically (online & offline)"}
          </span>
          <Button
            size="sm"
            variant={task.status === "completed" ? "secondary" : "primary"}
            onClick={() =>
              persistSubtasks(subtasks, task.status === "completed" ? "pending" : "completed").then(onClose)
            }
          >
            {task.status === "completed" ? "Reopen Task" : "Mark Whole Task Done"}
          </Button>
        </div>
      </div>
    </div>
  );
}
