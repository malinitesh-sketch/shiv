import { parseLayer1Offline } from "@/lib/ai/layer1RuleEngine";
import type { AIProviderPreference, ParsedIntent } from "@/lib/ai/types";
import { suggestSubtopicsForTask } from "@/lib/planner/subtopics";
import { getISTDateString } from "@/lib/utils";
import {
  getOfflineStorage,
  type LocalTaskRecord,
  type OfflineStorageAdapter,
  type QueuedOperation,
} from "./db";

export function generateOperationId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `op_${crypto.randomUUID()}`;
  }
  return `op_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export interface OfflineActionResult {
  offlineQueued: boolean;
  operationId: string;
  message: string;
  intent?: ParsedIntent;
  serverResult?: {
    actionLogId?: string;
    requiresConfirmation?: boolean;
    message: string;
    layerUsed?: string;
    modelUsed?: string;
    fallbackReason?: string;
  };
}

function notifyQueueChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("shiv:queue-changed"));
  }
}

let syncInFlight = false;

export async function runInstructionSmart(
  instruction: string,
  options?: {
    preference?: AIProviderPreference;
    storage?: OfflineStorageAdapter;
    fetcher?: typeof fetch;
    isOnline?: boolean;
  }
): Promise<OfflineActionResult> {
  const storage = options?.storage || getOfflineStorage();
  const fetcher = options?.fetcher || fetch;
  const online =
    options?.isOnline !== undefined
      ? options.isOnline
      : typeof navigator !== "undefined"
        ? navigator.onLine
        : true;
  const operationId = generateOperationId();

  if (online) {
    try {
      const res = await fetcher("/api/ai/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instruction,
          preference: options?.preference,
          operationId,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          offlineMode?: boolean;
          result?: OfflineActionResult["serverResult"];
        };
        if (!json.offlineMode && json.result) {
          return {
            offlineQueued: false,
            operationId,
            message: json.result.message || "Executed on server.",
            serverResult: json.result,
          };
        }
      } else if (res.status >= 400 && res.status < 500) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Request failed (${res.status})`);
      }
    } catch (err) {
      if (err instanceof Error && /Request failed|Invalid|required/i.test(err.message)) {
        throw err;
      }
    }
  }

  // Offline or DB unavailable -> Layer 1 Offline Rule Engine + IndexedDB queue
  const localIntent = parseLayer1Offline(instruction);
  const nowIso = new Date().toISOString();
  const op: QueuedOperation = {
    operationId,
    type: "ai_command",
    payload: { instruction },
    localSummary: `${localIntent.explanation}`,
    status: "pending",
    retryCount: 0,
    createdAt: nowIso,
  };
  await storage.putQueueItem(op);
  notifyQueueChanged();

  if (localIntent.toolName === "createTask") {
    const titleBase = String(localIntent.args.title || instruction);
    const cat = String(localIntent.args.category || "personal");
    const subj = String(localIntent.args.subjectCode || "");
    const batchCount = Math.min(10, Math.max(1, Number(localIntent.args.batchCount || 1)));
    for (let i = 0; i < batchCount; i++) {
      const taskTitle = batchCount > 1 ? `${titleBase} #${i + 1}` : titleBase;
      await storage.putLocalTask({
        _id: batchCount > 1 ? `local_${operationId}_${i}` : `local_${operationId}`,
        operationId,
        title: taskTitle,
        category: cat,
        subjectCode: subj,
        priority: (localIntent.args.priority as LocalTaskRecord["priority"]) || "medium",
        status: "pending",
        scope: "daily",
        scheduledDate: String(localIntent.args.scheduledDate || getISTDateString(0)),
        timeSlot: "any",
        estimatedMinutes: Number(localIntent.args.estimatedMinutes || 45),
        isDailyMission: false,
        recurringRule: "none",
        subtasks: suggestSubtopicsForTask(taskTitle, cat, subj),
        rescheduleCount: 0,
        syncStatus: "pending_sync",
        updatedAt: nowIso,
        createdAt: nowIso,
      });
    }
  }

  return {
    offlineQueued: true,
    operationId,
    intent: localIntent,
    message: `Offline Engine (${localIntent.languageDetected}): ${localIntent.explanation} [SYNC PENDING — stored in IndexedDB]`,
  };
}

export async function createTaskSmart(
  task: {
    title: string;
    category: string;
    priority: "low" | "medium" | "high" | "critical";
    scope?: "daily" | "weekly" | "monthly";
    scheduledDate: string;
    dueDate?: string;
    estimatedMinutes?: number;
    recurringRule?: string;
    isDailyMission?: boolean;
    subtasks?: LocalTaskRecord["subtasks"];
  },
  options?: {
    storage?: OfflineStorageAdapter;
    fetcher?: typeof fetch;
    isOnline?: boolean;
  }
): Promise<{ offlineQueued: boolean; task: LocalTaskRecord }> {
  const storage = options?.storage || getOfflineStorage();
  const fetcher = options?.fetcher || fetch;
  const online =
    options?.isOnline !== undefined
      ? options.isOnline
      : typeof navigator !== "undefined"
        ? navigator.onLine
        : true;
  const operationId = generateOperationId();

  if (online) {
    try {
      const res = await fetcher("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...task, operationId }),
      });
      if (res.ok) {
        const json = (await res.json()) as { task?: LocalTaskRecord; offlineMode?: boolean };
        if (!json.offlineMode && json.task) {
          const saved: LocalTaskRecord = { ...json.task, syncStatus: "synced" };
          await storage.putLocalTask(saved);
          return { offlineQueued: false, task: saved };
        }
      }
    } catch {
      // Fall through to IndexedDB offline storage
    }
  }

  const nowIso = new Date().toISOString();
  const localTask: LocalTaskRecord = {
    _id: `local_${operationId}`,
    operationId,
    title: task.title,
    category: task.category,
    priority: task.priority,
    status: "pending",
    scope: task.scope || "daily",
    scheduledDate: task.scheduledDate,
    dueDate: task.dueDate,
    timeSlot: "any",
    estimatedMinutes: task.estimatedMinutes || 45,
    isDailyMission: Boolean(task.isDailyMission),
    recurringRule: task.recurringRule || "none",
    subtasks: task.subtasks || [],
    rescheduleCount: 0,
    syncStatus: "pending_sync",
    updatedAt: nowIso,
    createdAt: nowIso,
  };

  await storage.putLocalTask(localTask);
  await storage.putQueueItem({
    operationId,
    type: "create_task",
    payload: { ...task, operationId },
    localSummary: `Create task: ${task.title}`,
    status: "pending",
    retryCount: 0,
    createdAt: nowIso,
  });
  notifyQueueChanged();

  return { offlineQueued: true, task: localTask };
}

export async function updateTaskSmart(
  taskId: string,
  patch: Partial<
    Pick<
      LocalTaskRecord,
      "title" | "description" | "priority" | "status" | "scheduledDate" | "isDailyMission" | "estimatedMinutes" | "subtasks" | "notes"
    >
  >,
  options?: {
    storage?: OfflineStorageAdapter;
    fetcher?: typeof fetch;
    isOnline?: boolean;
  }
): Promise<{ offlineQueued: boolean }> {
  const storage = options?.storage || getOfflineStorage();
  const fetcher = options?.fetcher || fetch;
  const online =
    options?.isOnline !== undefined
      ? options.isOnline
      : typeof navigator !== "undefined"
        ? navigator.onLine
        : true;

  const isLocalOnly = taskId.startsWith("local_");

  if (online && !isLocalOnly) {
    try {
      const res = await fetcher(`/api/tasks/${encodeURIComponent(taskId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const json = (await res.json()) as { task?: LocalTaskRecord; offlineMode?: boolean };
        if (!json.offlineMode && json.task) {
          await storage.putLocalTask({ ...json.task, syncStatus: "synced" });
          return { offlineQueued: false };
        }
      }
    } catch {
      // Fall through to offline mutation
    }
  }

  const allLocal = await storage.getLocalTasks();
  const existing = allLocal.find((t) => t._id === taskId);
  const nowIso = new Date().toISOString();
  const baseUpdatedAt = existing?.updatedAt;

  if (existing) {
    await storage.putLocalTask({
      ...existing,
      ...patch,
      syncStatus: "pending_sync",
      updatedAt: nowIso,
    });
  }

  if (isLocalOnly && existing?.operationId) {
    // Update the pending create_task payload directly so it syncs with latest edits
    const queue = await storage.getQueue();
    const pendingCreate = queue.find((q) => q.operationId === existing.operationId);
    if (pendingCreate) {
      await storage.putQueueItem({
        ...pendingCreate,
        payload: { ...pendingCreate.payload, ...patch },
        localSummary: `Create task: ${patch.title || existing.title}`,
      });
      return { offlineQueued: true };
    }
  }

  const operationId = generateOperationId();
  await storage.putQueueItem({
    operationId,
    type: "update_task",
    payload: { taskId, ...patch },
    localSummary: `Update task (${Object.keys(patch).join(", ")})`,
    baseUpdatedAt,
    status: "pending",
    retryCount: 0,
    createdAt: nowIso,
  });
  notifyQueueChanged();

  return { offlineQueued: true };
}

export async function deleteTaskSmart(
  taskId: string,
  options?: {
    storage?: OfflineStorageAdapter;
    fetcher?: typeof fetch;
    isOnline?: boolean;
  }
): Promise<{ offlineQueued: boolean }> {
  const storage = options?.storage || getOfflineStorage();
  const fetcher = options?.fetcher || fetch;
  const online =
    options?.isOnline !== undefined
      ? options.isOnline
      : typeof navigator !== "undefined"
        ? navigator.onLine
        : true;

  const isLocalOnly = taskId.startsWith("local_");

  if (online && !isLocalOnly) {
    try {
      const res = await fetcher(`/api/tasks/${encodeURIComponent(taskId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        const json = (await res.json()) as { offlineMode?: boolean };
        if (!json.offlineMode) {
          await storage.deleteLocalTask(taskId);
          return { offlineQueued: false };
        }
      }
    } catch {
      // Fall through to offline deletion
    }
  }

  const allLocal = await storage.getLocalTasks();
  const existing = allLocal.find((t) => t._id === taskId);

  if (isLocalOnly) {
    await storage.deleteLocalTask(taskId);
    if (existing?.operationId) {
      await storage.deleteQueueItem(existing.operationId);
    }
    notifyQueueChanged();
    return { offlineQueued: true };
  }

  if (existing) {
    await storage.putLocalTask({
      ...existing,
      deletedOffline: true,
      syncStatus: "pending_sync",
      updatedAt: new Date().toISOString(),
    });
  }

  const operationId = generateOperationId();
  await storage.putQueueItem({
    operationId,
    type: "delete_task",
    payload: { taskId },
    localSummary: `Delete task: ${existing?.title || taskId}`,
    status: "pending",
    retryCount: 0,
    createdAt: new Date().toISOString(),
  });
  notifyQueueChanged();

  return { offlineQueued: true };
}

export async function queueOfflineTaskCreate(
  task: {
    title: string;
    category: string;
    priority: "low" | "medium" | "high" | "critical";
    scheduledDate: string;
    estimatedMinutes?: number;
  },
  storage: OfflineStorageAdapter = getOfflineStorage()
): Promise<QueuedOperation> {
  const res = await createTaskSmart(task, { storage, isOnline: false });
  const queue = await storage.getQueue();
  const match = queue.find((q) => q.operationId === res.task.operationId);
  if (!match) throw new Error("Failed to enqueue offline task");
  return match;
}

export interface SyncFlushSummary {
  syncedCount: number;
  duplicateCount: number;
  conflictCount: number;
  failedCount: number;
  remainingCount: number;
}

export async function flushSyncQueue(options?: {
  storage?: OfflineStorageAdapter;
  fetcher?: typeof fetch;
}): Promise<SyncFlushSummary> {
  const storage = options?.storage || getOfflineStorage();
  const fetcher = options?.fetcher || fetch;

  if (syncInFlight) {
    const q = await storage.getQueue();
    return {
      syncedCount: 0,
      duplicateCount: 0,
      conflictCount: q.filter((i) => i.status === "conflict").length,
      failedCount: 0,
      remainingCount: q.length,
    };
  }

  syncInFlight = true;
  try {
    const queue = await storage.getQueue();
    const eligible = queue.filter((q) => q.status === "pending" || q.status === "failed");
    if (eligible.length === 0) {
      return {
        syncedCount: 0,
        duplicateCount: 0,
        conflictCount: queue.filter((i) => i.status === "conflict").length,
        failedCount: 0,
        remainingCount: queue.length,
      };
    }

    const res = await fetcher("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        operations: eligible.map((op) => ({
          operationId: op.operationId,
          type: op.type,
          payload: op.payload,
          baseUpdatedAt: op.baseUpdatedAt,
          forceOverwrite: op.forceOverwrite,
        })),
      }),
    });

    if (!res.ok) {
      for (const op of eligible) {
        await storage.putQueueItem({
          ...op,
          status: "failed",
          retryCount: op.retryCount + 1,
          lastError: `Server HTTP ${res.status}`,
        });
      }
      const remaining = await storage.getQueue();
      return {
        syncedCount: 0,
        duplicateCount: 0,
        conflictCount: 0,
        failedCount: eligible.length,
        remainingCount: remaining.length,
      };
    }

    const json = (await res.json()) as {
      results: Array<{
        operationId: string;
        status: "applied" | "duplicate" | "conflict" | "error";
        message: string;
        serverData?: unknown;
      }>;
    };

    let syncedCount = 0;
    let duplicateCount = 0;
    let conflictCount = 0;
    let failedCount = 0;

    for (const r of json.results || []) {
      const original = eligible.find((e) => e.operationId === r.operationId);
      if (!original) continue;

      if (r.status === "applied" || r.status === "duplicate") {
        if (r.status === "applied") syncedCount++;
        else duplicateCount++;
        await storage.deleteQueueItem(r.operationId);
        await storage.deleteLocalTask(`local_${r.operationId}`);
        if (original.type === "delete_task" && typeof original.payload.taskId === "string") {
          await storage.deleteLocalTask(original.payload.taskId);
        }
      } else if (r.status === "conflict") {
        conflictCount++;
        await storage.putQueueItem({
          ...original,
          status: "conflict",
          lastError: r.message,
          conflictServerData: r.serverData,
        });
      } else {
        failedCount++;
        await storage.putQueueItem({
          ...original,
          status: "failed",
          retryCount: original.retryCount + 1,
          lastError: r.message,
        });
      }
    }

    const remaining = await storage.getQueue();
    notifyQueueChanged();
    return {
      syncedCount,
      duplicateCount,
      conflictCount,
      failedCount,
      remainingCount: remaining.length,
    };
  } catch (err) {
    const queue = await storage.getQueue();
    for (const op of queue) {
      if (op.status === "pending" || op.status === "failed") {
        await storage.putQueueItem({
          ...op,
          status: "failed",
          retryCount: op.retryCount + 1,
          lastError: err instanceof Error ? err.message : "Network unavailable",
        });
      }
    }
    return {
      syncedCount: 0,
      duplicateCount: 0,
      conflictCount: queue.filter((i) => i.status === "conflict").length,
      failedCount: queue.length,
      remainingCount: queue.length,
    };
  } finally {
    syncInFlight = false;
  }
}

export async function resolveConflictItem(
  operationId: string,
  resolution: "keep_server" | "force_local",
  storage: OfflineStorageAdapter = getOfflineStorage()
): Promise<void> {
  if (resolution === "keep_server") {
    await storage.deleteQueueItem(operationId);
    await storage.deleteLocalTask(`local_${operationId}`);
    return;
  }
  const queue = await storage.getQueue();
  const item = queue.find((q) => q.operationId === operationId);
  if (item) {
    await storage.putQueueItem({
      ...item,
      status: "pending",
      forceOverwrite: true,
    });
  }
}
