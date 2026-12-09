"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  BookOpen,
  Bot,
  Bus,
  CheckSquare,
  Code2,
  Compass,
  LayoutDashboard,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sparkles,
  Sun,
  UploadCloud,
  X,
} from "lucide-react";
import { useTheme } from "./ThemeProvider";
import { DeviceGate, type SessionInfo } from "./DeviceGate";
import { Badge } from "./ui";
import { getOfflineStorage } from "@/lib/offline/db";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", short: "Home", icon: LayoutDashboard },
  { href: "/ai", label: "AI Agent", short: "AI", icon: Bot },
  { href: "/dropzone", label: "Drop Zone", short: "Drop", icon: UploadCloud },
  { href: "/tasks", label: "Tasks & Planner", short: "Tasks", icon: CheckSquare },
  { href: "/college", label: "College & Exams", short: "College", icon: BookOpen },
  { href: "/dsa", label: "DSA & Coding", short: "DSA", icon: Code2 },
  { href: "/modes", label: "Bus, Focus & Sun", short: "Modes", icon: Bus },
  { href: "/labs", label: "Labs & Analytics", short: "Labs", icon: Compass },
  { href: "/settings", label: "Settings & Devices", short: "Settings", icon: Settings },
];

interface NotificationEntry {
  _id: string;
  title: string;
  body: string;
  read: boolean;
  actionUrl?: string;
  createdAt: string;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [notifications, setNotifications] = useState<NotificationEntry[]>([]);
  const [examMode, setExamMode] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  const refreshQueueCount = useCallback(async () => {
    try {
      const q = await getOfflineStorage().getQueue();
      setPendingSyncCount(q.length);
    } catch {
      // ignore
    }
  }, []);

  const loadSession = useCallback(async () => {
    await refreshQueueCount();
    try {
      const res = await fetch("/api/auth/session", { cache: "no-store" });
      const data = (await res.json()) as SessionInfo;
      setSession(data);
      if (data.authorized) {
        const [notifRes, settingsRes] = await Promise.all([
          fetch("/api/notifications"),
          fetch("/api/settings"),
        ]);
        if (notifRes.ok) {
          const nj = (await notifRes.json()) as { notifications: NotificationEntry[] };
          setNotifications(nj.notifications || []);
        }
        if (settingsRes.ok) {
          const sj = (await settingsRes.json()) as { settings?: { examModeEnabled?: boolean } };
          setExamMode(Boolean(sj.settings?.examModeEnabled));
        }
      }
    } catch {
      // Completely offline PWA fallback when local server isn't reachable
      setSession({
        authorized: true,
        needsInitialSetup: false,
        databaseAvailable: false,
        dbStatus: "OFFLINE MODE",
        device: { deviceId: "pwa_offline", name: "Offline PWA", platform: "browser" },
      });
    }
  }, [refreshQueueCount]);

  useEffect(() => {
    loadSession();
    const onQueueChanged = () => {
      refreshQueueCount();
    };
    window.addEventListener("shiv:queue-changed", onQueueChanged);
    return () => window.removeEventListener("shiv:queue-changed", onQueueChanged);
  }, [loadSession, refreshQueueCount]);

  const markAllRead = async () => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true }),
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  if (!session) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
          <Sparkles className="h-4 w-4 animate-pulse text-[var(--accent)]" />
          Loading SHIV...
        </div>
      </div>
    );
  }

  if (!session.authorized) {
    return <DeviceGate session={session} onPaired={loadSession} onRetry={loadSession} />;
  }

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="flex min-h-screen bg-[var(--bg)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden md:flex flex-col border-r bg-[var(--surface)] transition-all duration-200 sticky top-0 h-screen shrink-0",
          collapsed ? "w-[74px]" : "w-64"
        )}
      >
        <div className="flex h-16 items-center justify-between border-b px-4">
          {!collapsed && (
            <Link href="/" className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] font-bold text-white">
                S
              </div>
              <div>
                <p className="text-sm font-bold leading-none">SHIV</p>
                <p className="text-[10px] text-[var(--text-muted)]">4CSE4 Study OS</p>
              </div>
            </Link>
          )}
          <button
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-elevated)]"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {!collapsed && session.device && (
          <div className="border-t p-3 text-xs text-[var(--text-muted)]">
            <p className="font-medium text-[var(--text-secondary)] truncate">{session.device.name}</p>
            <p className="text-[11px]">
              {session.databaseAvailable ? "Paired" : "Offline Local"} • {session.device.platform}
            </p>
          </div>
        )}
      </aside>

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-[var(--surface)]/90 px-4 backdrop-blur md:px-6">
          <div className="flex items-center gap-2.5">
            <Link href="/" className="flex items-center gap-2 md:hidden">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent)] text-xs font-bold text-white">
                S
              </div>
              <span className="text-sm font-bold">SHIV</span>
            </Link>
            {examMode && <Badge variant="warning">Exam Mode ON</Badge>}
            <Badge
              variant={
                pendingSyncCount > 0
                  ? "warning"
                  : session.databaseAvailable
                    ? "success"
                    : "accent"
              }
            >
              {pendingSyncCount > 0
                ? `SYNC PENDING (${pendingSyncCount})`
                : session.databaseAvailable
                  ? "DATABASE CONNECTED"
                  : "OFFLINE MODE"}
            </Badge>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/dropzone"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium hover:opacity-90"
            >
              <UploadCloud className="h-3.5 w-3.5 text-[var(--accent)]" />
              Quick Drop
            </Link>
            <Link
              href="/ai"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-medium text-[var(--accent)]"
            >
              <Bot className="h-3.5 w-3.5" />
              AI Agent
            </Link>

            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                className="relative rounded-xl p-2 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border bg-[var(--surface)] p-3 shadow-xl z-50">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold">Notifications</span>
                    {unreadCount > 0 && (
                      <button onClick={markAllRead} className="text-[11px] text-[var(--accent)]">
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 space-y-2 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="py-4 text-center text-xs text-[var(--text-muted)]">No notifications yet.</p>
                    ) : (
                      notifications.slice(0, 8).map((n) => (
                        <div
                          key={n._id}
                          className={cn(
                            "rounded-xl border p-2.5 text-xs",
                            !n.read && "border-[var(--accent)]/40 bg-[var(--accent-soft)]/40"
                          )}
                        >
                          <p className="font-semibold">{n.title}</p>
                          <p className="mt-0.5 text-[var(--text-secondary)]">{n.body}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-xl p-2 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="safe-bottom mx-auto w-full max-w-7xl flex-1 p-4 md:p-6">{children}</main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around border-t bg-[var(--surface)]/95 px-2 py-1.5 backdrop-blur md:hidden">
        {NAV_ITEMS.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[11px] font-medium",
                active ? "text-[var(--accent)]" : "text-[var(--text-muted)]"
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{item.short}</span>
            </Link>
          );
        })}
        <button
          onClick={() => setMobileMoreOpen(true)}
          className="flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[11px] font-medium text-[var(--text-muted)]"
        >
          <Menu className="h-4 w-4" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {mobileMoreOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/50 md:hidden">
          <div className="w-full rounded-t-3xl border-t bg-[var(--surface)] p-5">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-sm font-bold">All SHIV Modules</span>
              <button onClick={() => setMobileMoreOpen(false)} className="rounded-lg p-1">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMoreOpen(false)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-xl border p-3 text-xs font-medium",
                      pathname === item.href && "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
