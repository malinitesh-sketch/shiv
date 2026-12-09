"use client";

import { Capacitor } from "@capacitor/core";
import { getISTDateString } from "@/lib/utils";

export interface WidgetSyncTaskPayload {
  id: string;
  title: string;
  status: string;
  doneSubtopics: number;
  totalSubtopics: number;
  estimatedMinutes: number;
}

interface ShivWidgetNativePlugin {
  syncTasks: (opts: { date: string; tasksJson: string }) => Promise<void>;
  consumePendingToggles: () => Promise<{ toggledIdsJson: string }>;
}

function getNativeWidgetPlugin(): ShivWidgetNativePlugin | null {
  if (typeof window === "undefined") return null;
  try {
    if (!Capacitor.isNativePlatform()) return null;
    const cap = (window as unknown as { Capacitor?: { Plugins?: { ShivWidget?: ShivWidgetNativePlugin } } })
      .Capacitor;
    return cap?.Plugins?.ShivWidget || null;
  } catch {
    return null;
  }
}

export async function pushTasksToAndroidHomeWidget(
  date: string,
  tasks: Array<{
    _id: string;
    title: string;
    status: string;
    estimatedMinutes?: number;
    subtasks?: Array<{ done: boolean }>;
  }>
): Promise<void> {
  const plugin = getNativeWidgetPlugin();
  if (!plugin) return;

  const normalized: WidgetSyncTaskPayload[] = tasks.slice(0, 10).map((t) => ({
    id: t._id,
    title: t.title,
    status: t.status,
    doneSubtopics: (t.subtasks || []).filter((s) => s.done).length,
    totalSubtopics: (t.subtasks || []).length,
    estimatedMinutes: t.estimatedMinutes || 30,
  }));

  await plugin
    .syncTasks({
      date: date || getISTDateString(0),
      tasksJson: JSON.stringify(normalized),
    })
    .catch(() => {});
}

export async function pullAndroidWidgetToggles(): Promise<string[]> {
  const plugin = getNativeWidgetPlugin();
  if (!plugin) return [];
  try {
    const res = await plugin.consumePendingToggles();
    if (!res?.toggledIdsJson) return [];
    const parsed = JSON.parse(res.toggledIdsJson);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
