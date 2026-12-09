export interface QueuedOperation {
  operationId: string;
  type: "ai_command" | "create_task" | "update_task" | "delete_task";
  payload: Record<string, unknown>;
  localSummary: string;
  baseUpdatedAt?: string;
  forceOverwrite?: boolean;
  status: "pending" | "syncing" | "conflict" | "failed";
  retryCount: number;
  lastError?: string;
  conflictServerData?: unknown;
  createdAt: string;
}

export interface LocalTaskSubtopic {
  id: string;
  title: string;
  done: boolean;
}

export interface LocalTaskRecord {
  _id: string; // server _id or local_op_* id
  operationId?: string;
  title: string;
  description?: string;
  subtasks?: LocalTaskSubtopic[];
  notes?: string;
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
  syncStatus: "pending_sync" | "synced";
  deletedOffline?: boolean;
  updatedAt: string;
  createdAt: string;
}

export interface OfflineStorageAdapter {
  getQueue(): Promise<QueuedOperation[]>;
  putQueueItem(item: QueuedOperation): Promise<void>;
  deleteQueueItem(operationId: string): Promise<void>;
  getLocalTasks(): Promise<LocalTaskRecord[]>;
  putLocalTask(task: LocalTaskRecord): Promise<void>;
  deleteLocalTask(id: string): Promise<void>;
  setAllLocalTasks(tasks: LocalTaskRecord[]): Promise<void>;
  getCache<T = unknown>(key: string): Promise<T | null>;
  setCache<T = unknown>(key: string, value: T): Promise<void>;
}

const DB_NAME = "shiv_offline_db";
const DB_VERSION = 2;
const STORE_QUEUE = "sync_queue";
const STORE_TASKS = "local_tasks";
const STORE_KV = "kv_cache";

function openIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: "operationId" });
      }
      if (db.objectStoreNames.contains(STORE_TASKS)) {
        // Recreate local_tasks cleanly on v2 upgrade to use `_id` keyPath
        db.deleteObjectStore(STORE_TASKS);
      }
      db.createObjectStore(STORE_TASKS, { keyPath: "_id" });
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
  });
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result || []) as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut<T>(storeName: string, item: T): Promise<void> {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export class IndexedDBAdapter implements OfflineStorageAdapter {
  async getQueue(): Promise<QueuedOperation[]> {
    const items = await idbGetAll<QueuedOperation>(STORE_QUEUE);
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  async putQueueItem(item: QueuedOperation): Promise<void> {
    await idbPut(STORE_QUEUE, item);
  }
  async deleteQueueItem(operationId: string): Promise<void> {
    await idbDelete(STORE_QUEUE, operationId);
  }
  async getLocalTasks(): Promise<LocalTaskRecord[]> {
    return idbGetAll<LocalTaskRecord>(STORE_TASKS);
  }
  async putLocalTask(task: LocalTaskRecord): Promise<void> {
    await idbPut(STORE_TASKS, task);
  }
  async deleteLocalTask(id: string): Promise<void> {
    await idbDelete(STORE_TASKS, id);
  }
  async setAllLocalTasks(tasks: LocalTaskRecord[]): Promise<void> {
    const existing = await this.getLocalTasks();
    const pendingLocal = existing.filter((t) => t.syncStatus === "pending_sync");
    const pendingMap = new Map(pendingLocal.map((t) => [t._id, t]));
    const db = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_TASKS, "readwrite");
      const store = tx.objectStore(STORE_TASKS);
      store.clear();
      for (const t of tasks) {
        if (pendingMap.has(t._id)) continue;
        store.put({ ...t, syncStatus: "synced" });
      }
      for (const pt of pendingMap.values()) {
        if (!pt.deletedOffline) store.put(pt);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  async getCache<T = unknown>(key: string): Promise<T | null> {
    const doc = await idbGet<{ key: string; value: T }>(STORE_KV, key);
    return doc ? doc.value : null;
  }
  async setCache<T = unknown>(key: string, value: T): Promise<void> {
    await idbPut(STORE_KV, { key, value, updatedAt: new Date().toISOString() });
  }
}

export class MemoryOfflineAdapter implements OfflineStorageAdapter {
  private queue = new Map<string, QueuedOperation>();
  private tasks = new Map<string, LocalTaskRecord>();
  private kv = new Map<string, unknown>();

  async getQueue(): Promise<QueuedOperation[]> {
    return [...this.queue.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  async putQueueItem(item: QueuedOperation): Promise<void> {
    this.queue.set(item.operationId, item);
  }
  async deleteQueueItem(operationId: string): Promise<void> {
    this.queue.delete(operationId);
  }
  async getLocalTasks(): Promise<LocalTaskRecord[]> {
    return [...this.tasks.values()];
  }
  async putLocalTask(task: LocalTaskRecord): Promise<void> {
    this.tasks.set(task._id, task);
  }
  async deleteLocalTask(id: string): Promise<void> {
    this.tasks.delete(id);
  }
  async setAllLocalTasks(tasks: LocalTaskRecord[]): Promise<void> {
    const pending = [...this.tasks.values()].filter((t) => t.syncStatus === "pending_sync");
    const pendingMap = new Map(pending.map((t) => [t._id, t]));
    this.tasks.clear();
    for (const t of tasks) {
      if (!pendingMap.has(t._id)) {
        this.tasks.set(t._id, { ...t, syncStatus: "synced" });
      }
    }
    for (const pt of pendingMap.values()) {
      if (!pt.deletedOffline) this.tasks.set(pt._id, pt);
    }
  }
  async getCache<T = unknown>(key: string): Promise<T | null> {
    return (this.kv.get(key) as T | undefined) ?? null;
  }
  async setCache<T = unknown>(key: string, value: T): Promise<void> {
    this.kv.set(key, value);
  }
}

let singletonAdapter: OfflineStorageAdapter | null = null;

export function getOfflineStorage(): OfflineStorageAdapter {
  if (singletonAdapter) return singletonAdapter;
  if (typeof window !== "undefined" && "indexedDB" in window) {
    singletonAdapter = new IndexedDBAdapter();
  } else {
    singletonAdapter = new MemoryOfflineAdapter();
  }
  return singletonAdapter;
}
