"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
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
  StickyNote,
  Sun,
  UploadCloud,
  X,
} from "lucide-react";
import { useTheme } from "./ThemeProvider";
import { DeviceGate, type SessionInfo } from "./DeviceGate";
import { FloatingCompanion } from "./FloatingCompanion";
import { Badge, DashboardSkeleton } from "./ui";
import {
  fetchShellSnapshot,
  getCachedShellSnapshot,
  invalidateShellSnapshot,
  updateShellNotifications,
  type ShellNotificationEntry,
} from "@/lib/client/sessionStore";
import { getOfflineStorage } from "@/lib/offline/db";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", short: "Home", icon: LayoutDashboard },
  { href: "/ai", label: "AI Companion", short: "AI", icon: Bot },
  { href: "/tasks", label: "Tasks & Planner", short: "Tasks", icon: CheckSquare },
  { href: "/dropzone", label: "Drop Zone", short: "Drop", icon: UploadCloud },
  { href: "/college", label: "College & Exams", short: "College", icon: BookOpen },
  { href: "/dsa", label: "DSA & Coding", short: "DSA", icon: Code2 },
  { href: "/modes", label: "Bus, Focus & Sun", short: "Modes", icon: Bus },
  { href: "/labs", label: "Labs & Analytics", short: "Labs", icon: Compass },
  { href: "/settings", label: "Settings & Devices", short: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const initialCache = getCachedShellSnapshot();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [session, setSession] = useState<SessionInfo | null>(initialCache?.session ?? null);
  const [notifications, setNotifications] = useState<ShellNotificationEntry[]>(
    initialCache?.notifications ?? []
  );
  const [examMode, setExamMode] = useState(initialCache?.examMode ?? false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const prefetchedRef = useRef(false);

  const refreshQueueCount = useCallback(async () => {
    try {
      const q = await getOfflineStorage().getQueue();
      setPendingSyncCount(q.length);
    } catch {
      // ignore
    }
  }, []);

  const loadSession = useCallback(
    async (force = false) => {
      refreshQueueCount();
      if (force) invalidateShellSnapshot();
      const snap = await fetchShellSnapshot(force);
      setSession(snap.session);
      setNotifications(snap.notifications);
      setExamMode(snap.examMode);
    },
    [refreshQueueCount]
  );

  useEffect(() => {
    loadSession(false);

    // Prefetch primary navigation tabs once per mounted shell for instant switching
    if (!prefetchedRef.current) {
      prefetchedRef.current = true;
      const timer = setTimeout(() => {
        for (const item of NAV_ITEMS.slice(0, 6)) {
          if (item.href !== pathname) {
            router.prefetch(item.href);
          }
        }
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [loadSession, pathname, router]);

  useEffect(() => {
    const onQueueChanged = () => {
      refreshQueueCount();
    };
    window.addEventListener("shiv:queue-changed", onQueueChanged);
    return () => window.removeEventListener("shiv:queue-changed", onQueueChanged);
  }, [refreshQueueCount]);

  const markAllRead = async () => {
    const updated = notifications.map((n) => ({ ...n, read: true }));
    setNotifications(updated);
    updateShellNotifications(updated);
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true }),
    }).catch(() => null);
  };

  if (!session) {
    return (
      <div className="min-h-screen bg-[var(--bg)] p-4 md:p-6">
        <div className="mx-auto max-w-7xl">
          <DashboardSkeleton />
        </div>
      </div>
    );
  }

  if (!session.authorized) {
    return (
      <DeviceGate
        session={session}
        onPaired={() => loadSession(true)}
        onRetry={() => loadSession(true)}
      />
    );
  }

  const unreadCount = notifications.filter((n) => !n.read).length;
  const isFullChat = pathname === "/ai";

  return (
    <div
      className={cn(
        "flex w-full overflow-x-clip bg-[var(--bg)] text-[var(--text-primary)]",
        isFullChat ? "h-[100dvh] overflow-hidden" : "min-h-[100dvh]"
      )}
    >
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
                <p className="text-[10px] text-[var(--text-muted)]">Nitesh • Div 4CSE4</p>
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
                prefetch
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
      <div className={cn("flex min-w-0 flex-1 flex-col", isFullChat && "h-full min-h-0 overflow-hidden")}>
        {!isFullChat && (
          <header className="sticky top-0 z-30 border-b bg-[var(--surface)]/95 pt-[env(safe-area-inset-top)] backdrop-blur">
            <div className="flex h-14 items-center justify-between gap-2 px-3 sm:px-4 md:px-6">
              <div className="flex min-w-0 items-center gap-2">
                <Link href="/" className="flex shrink-0 items-center gap-2 md:hidden">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent)] text-xs font-bold text-white">
                    S
                  </div>
                  <span className="text-sm font-bold tracking-tight">SHIV</span>
                </Link>
                {examMode && (
                  <Badge variant="warning" className="shrink-0 text-[10px] sm:text-xs">
                    Exam ON
                  </Badge>
                )}
                <Badge
                  variant={
                    pendingSyncCount > 0
                      ? "warning"
                      : session.databaseAvailable
                        ? "success"
                        : "accent"
                  }
                  className="truncate text-[10px] sm:text-xs"
                >
                  {pendingSyncCount > 0 ? (
                    <>
                      <span className="sm:hidden">SYNC ({pendingSyncCount})</span>
                      <span className="hidden sm:inline">SYNC PENDING ({pendingSyncCount})</span>
                    </>
                  ) : session.databaseAvailable ? (
                    <>
                      <span className="sm:hidden">ONLINE</span>
                      <span className="hidden sm:inline">DATABASE CONNECTED</span>
                    </>
                  ) : (
                    <>
                      <span className="sm:hidden">OFFLINE</span>
                      <span className="hidden sm:inline">OFFLINE MODE</span>
                    </>
                  )}
                </Badge>
              </div>

              <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                <Link
                  href="/dropzone"
                  prefetch
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium hover:opacity-90"
                >
                  <UploadCloud className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Quick Drop
                </Link>
                <Link
                  href="/ai"
                  prefetch
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-medium text-[var(--accent)]"
                >
                  <Bot className="h-3.5 w-3.5" />
                  SHIV AI
                </Link>

                <div className="relative">
                  <button
                    onClick={() => setNotifOpen((v) => !v)}
                    aria-label="Notifications"
                    className="relative flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
                  >
                    <Bell className="h-4 w-4" />
                    {unreadCount > 0 && (
                      <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-rose-500" />
                    )}
                  </button>

                  {notifOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-40"
                        onClick={() => setNotifOpen(false)}
                        aria-hidden="true"
                      />
                      <div className="absolute right-0 z-50 mt-2 w-[calc(100vw-1.5rem)] max-w-80 rounded-2xl border bg-[var(--surface)] p-3 shadow-xl">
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
                            <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                              No notifications yet.
                            </p>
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
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent("shiv:open-sticky"))}
                  aria-label="Open Sticky Tasks"
                  title="Sticky Task Companion"
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-amber-500 hover:bg-[var(--surface-elevated)]"
                >
                  <StickyNote className="h-4 w-4" />
                </button>

                <button
                  onClick={toggleTheme}
                  aria-label="Toggle theme"
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
                >
                  {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </header>
        )}

        <main
          className={cn(
            isFullChat
              ? "flex min-h-0 flex-1 flex-col overflow-hidden pb-[calc(env(safe-area-inset-bottom,0px)+3.85rem)] md:pb-0"
              : "safe-bottom mx-auto w-full max-w-7xl flex-1 p-3 sm:p-4 md:p-6"
          )}
        >
          {children}
        </main>
      </div>

      {/* Floating Sticky Companion (hidden inside full-screen AI chat where Monkey is already header companion) */}
      <FloatingCompanion visible={!isFullChat} />

      {/* Mobile Bottom Navigation: Home, AI, Tasks, Drop, More */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 items-center border-t bg-[var(--surface)]/95 px-1.5 pt-1 pb-[max(0.45rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden"
      >
        {NAV_ITEMS.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch
              className={cn(
                "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-medium transition",
                active
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--text-muted)] active:bg-[var(--surface-elevated)]"
              )}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{item.short}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          className={cn(
            "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-medium transition",
            mobileMoreOpen
              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
              : "text-[var(--text-muted)] active:bg-[var(--surface-elevated)]"
          )}
        >
          <Menu className="h-4 w-4" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {mobileMoreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/50 backdrop-blur-[1px] md:hidden"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="w-full max-h-[82dvh] overflow-y-auto rounded-t-3xl border-t bg-[var(--surface)] p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <span className="text-sm font-bold">SHIV Navigation</span>
                <p className="text-[11px] text-[var(--text-muted)]">Nitesh • Div 4CSE4</p>
              </div>
              <button
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Close menu"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl hover:bg-[var(--surface-elevated)]"
              >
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
                    prefetch
                    onClick={() => setMobileMoreOpen(false)}
                    className={cn(
                      "flex min-h-[48px] items-center gap-2.5 rounded-xl border p-3 text-xs font-medium transition",
                      pathname === item.href
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "active:bg-[var(--surface-elevated)]"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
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
