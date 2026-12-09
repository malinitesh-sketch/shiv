"use client";

import React from "react";
import { cn } from "@/lib/utils";

export function Card({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-2xl border bg-[var(--surface)] p-3.5 sm:p-4 shadow-sm transition-colors",
        className
      )}
    >
      {children}
    </div>
  );
}

export function Badge({
  children,
  variant = "default",
  className,
}: {
  children: React.ReactNode;
  variant?: "default" | "accent" | "success" | "warning" | "danger";
  className?: string;
}) {
  const styles: Record<string, string> = {
    default: "bg-[var(--surface-elevated)] text-[var(--text-secondary)]",
    accent: "bg-[var(--accent-soft)] text-[var(--accent)]",
    success: "bg-emerald-500/15 text-emerald-500",
    warning: "bg-amber-500/15 text-amber-500",
    danger: "bg-rose-500/15 text-rose-500",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
        styles[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

export function Button({
  children,
  variant = "primary",
  size = "md",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
}) {
  const v: Record<string, string> = {
    primary: "bg-[var(--accent)] text-white hover:opacity-90 active:scale-[0.98]",
    secondary:
      "border bg-[var(--surface-elevated)] text-[var(--text-primary)] hover:opacity-90 active:scale-[0.98]",
    ghost: "text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] active:scale-[0.98]",
    danger: "bg-rose-600 text-white hover:bg-rose-700 active:scale-[0.98]",
  };
  const s: Record<string, string> = {
    sm: "min-h-[38px] sm:min-h-[32px] px-3 py-1.5 text-xs",
    md: "min-h-[42px] sm:min-h-[38px] px-4 py-2 text-sm",
  };
  return (
    <button
      {...props}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition disabled:cursor-not-allowed disabled:opacity-50",
        v[variant],
        s[size],
        className
      )}
    >
      {children}
    </button>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed p-6 sm:p-8 text-center">
      <p className="text-sm font-semibold text-[var(--text-primary)]">{title}</p>
      <p className="mt-1 max-w-sm text-xs text-[var(--text-muted)]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]", className)}>
      <div
        className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function SkeletonBlock({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-[var(--surface-elevated)]", className)} />;
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <SkeletonBlock className="h-4 w-48" />
          <SkeletonBlock className="h-7 w-64" />
        </div>
        <SkeletonBlock className="h-9 w-44" />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <SkeletonBlock className="h-32 w-full rounded-2xl" />
        <SkeletonBlock className="h-32 w-full rounded-2xl" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <SkeletonBlock className="h-28 w-full rounded-2xl" />
        <SkeletonBlock className="h-28 w-full rounded-2xl" />
        <SkeletonBlock className="h-28 w-full rounded-2xl" />
        <SkeletonBlock className="h-28 w-full rounded-2xl" />
        <SkeletonBlock className="col-span-2 h-28 w-full rounded-2xl lg:col-span-1" />
      </div>
    </div>
  );
}
