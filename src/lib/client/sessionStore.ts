"use client";

import type { SessionInfo } from "@/components/DeviceGate";

export interface ShellNotificationEntry {
  _id: string;
  title: string;
  body: string;
  read: boolean;
  actionUrl?: string;
  createdAt: string;
}

export interface ShellSnapshot {
  session: SessionInfo;
  notifications: ShellNotificationEntry[];
  examMode: boolean;
  fetchedAt: number;
}

const SESSION_CACHE_KEY = "shiv_shell_snapshot_v1";
const FRESH_TTL_MS = 45_000;

let memoryShell: ShellSnapshot | null = null;
let inFlightShellPromise: Promise<ShellSnapshot> | null = null;

export function getCachedShellSnapshot(): ShellSnapshot | null {
  if (memoryShell) return memoryShell;
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ShellSnapshot;
    if (parsed && parsed.session) {
      memoryShell = parsed;
      return parsed;
    }
  } catch {
    // ignore corrupted sessionStorage
  }
  return null;
}

function writeCachedShellSnapshot(snap: ShellSnapshot): void {
  memoryShell = snap;
  if (typeof window !== "undefined") {
    try {
      sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(snap));
    } catch {
      // ignore quota errors
    }
  }
}

export function invalidateShellSnapshot(): void {
  memoryShell = null;
  if (typeof window !== "undefined") {
    try {
      sessionStorage.removeItem(SESSION_CACHE_KEY);
    } catch {
      // ignore
    }
  }
}

export function updateShellNotifications(notifications: ShellNotificationEntry[]): void {
  if (!memoryShell) return;
  writeCachedShellSnapshot({
    ...memoryShell,
    notifications,
  });
}

export async function fetchShellSnapshot(force = false): Promise<ShellSnapshot> {
  const existing = getCachedShellSnapshot();
  if (!force && existing && Date.now() - existing.fetchedAt < FRESH_TTL_MS) {
    return existing;
  }

  if (!force && inFlightShellPromise) {
    return inFlightShellPromise;
  }

  inFlightShellPromise = (async () => {
    try {
      const res = await fetch("/api/auth/session", { cache: "no-store" });
      const session = (await res.json()) as SessionInfo;

      let notifications = existing?.notifications || [];
      let examMode = existing?.examMode || false;

      if (session.authorized) {
        const [notifRes, settingsRes] = await Promise.all([
          fetch("/api/notifications"),
          fetch("/api/settings"),
        ]);
        if (notifRes.ok) {
          const nj = (await notifRes.json()) as { notifications: ShellNotificationEntry[] };
          notifications = nj.notifications || [];
        }
        if (settingsRes.ok) {
          const sj = (await settingsRes.json()) as { settings?: { examModeEnabled?: boolean } };
          examMode = Boolean(sj.settings?.examModeEnabled);
        }
      }

      const snap: ShellSnapshot = {
        session,
        notifications,
        examMode,
        fetchedAt: Date.now(),
      };
      writeCachedShellSnapshot(snap);
      return snap;
    } catch {
      const offlineSnap: ShellSnapshot = {
        session: {
          authorized: true,
          needsInitialSetup: false,
          databaseAvailable: false,
          dbStatus: "OFFLINE MODE",
          device: { deviceId: "pwa_offline", name: "Offline PWA", platform: "browser" },
        },
        notifications: existing?.notifications || [],
        examMode: existing?.examMode || false,
        fetchedAt: Date.now(),
      };
      writeCachedShellSnapshot(offlineSnap);
      return offlineSnap;
    } finally {
      inFlightShellPromise = null;
    }
  })();

  return inFlightShellPromise;
}
