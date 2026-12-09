"use client";

import React, { useState } from "react";
import { ShieldCheck, Smartphone, AlertTriangle, RefreshCw } from "lucide-react";
import { Button, Card } from "./ui";

export interface SessionInfo {
  authorized: boolean;
  needsInitialSetup: boolean;
  databaseAvailable?: boolean;
  databaseOptional?: boolean;
  dbStatus?: "DATABASE CONNECTED" | "OFFLINE MODE";
  dbError?: string;
  device: { deviceId: string; name: string; platform: string } | null;
  error?: string;
}

export function DeviceGate({
  session,
  onPaired,
  onRetry,
}: {
  session: SessionInfo;
  onPaired: () => void;
  onRetry: () => void;
}) {
  const [deviceName, setDeviceName] = useState("");
  const [code, setCode] = useState("");
  const [masterSecret, setMasterSecret] = useState("");
  const [useMaster, setUseMaster] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (session.error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <Card className="w-full max-w-md space-y-4">
          <div className="flex items-center gap-3 text-amber-500">
            <AlertTriangle className="h-6 w-6 shrink-0" />
            <h1 className="text-lg font-semibold text-[var(--text-primary)]">
              Database Connection Needed
            </h1>
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            SHIV could not reach MongoDB Atlas right now. Verify your MongoDB Atlas Network Access IP
            allowlist or connection settings and retry.
          </p>
          <p className="rounded-xl bg-[var(--surface-elevated)] p-3 text-xs text-[var(--text-muted)] break-words">
            {session.error}
          </p>
          <Button onClick={onRetry} className="w-full">
            <RefreshCw className="h-4 w-4" /> Retry Connection
          </Button>
        </Card>
      </div>
    );
  }

  const submitPair = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const mode = session.needsInitialSetup
        ? "bootstrap"
        : useMaster
          ? "master_secret"
          : "code";
      const res = await fetch("/api/auth/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          deviceName: deviceName || undefined,
          code: code || undefined,
          masterSecret: masterSecret || undefined,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Pairing failed.");
      } else {
        onPaired();
      }
    } catch {
      setError("Network error while pairing device.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md space-y-5 p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">SHIV Private Workspace</h1>
            <p className="text-xs text-[var(--text-muted)]">
              Zero-login device pairing for Windows Laptop &amp; Oppo F29
            </p>
          </div>
        </div>

        <form onSubmit={submitPair} className="space-y-4">
          {session.needsInitialSetup ? (
            <div className="rounded-xl bg-[var(--accent-soft)] p-3 text-xs text-[var(--text-secondary)]">
              No devices are paired yet. Pair this browser as your primary owner device to unlock SHIV.
            </div>
          ) : (
            <div className="rounded-xl bg-[var(--surface-elevated)] p-3 text-xs text-[var(--text-secondary)]">
              Private access only. Generate a 6-character pairing code from your already paired device
              (<strong>Settings → Devices</strong>) to authorize this browser.
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Device Label (optional)
            </label>
            <input
              type="text"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="e.g., Windows Laptop or Oppo F29"
              className="w-full rounded-xl border bg-transparent px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
            />
          </div>

          {!session.needsInitialSetup && !useMaster && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                6-Character Pairing Code
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g., A7K9P2"
                required
                className="w-full rounded-xl border bg-transparent px-3 py-2 text-center font-mono text-lg tracking-widest uppercase outline-none focus:border-[var(--accent)]"
              />
            </div>
          )}

          {(useMaster || (session.needsInitialSetup && typeof window !== "undefined" && !["localhost", "127.0.0.1"].includes(window.location.hostname))) && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Master Pairing Secret
              </label>
              <input
                type="password"
                value={masterSecret}
                onChange={(e) => setMasterSecret(e.target.value)}
                placeholder="Server SHIV_MASTER_PAIRING_SECRET"
                className="w-full rounded-xl border bg-transparent px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>
          )}

          {error && <p className="text-xs font-medium text-rose-500">{error}</p>}

          <Button type="submit" disabled={loading} className="w-full">
            <Smartphone className="h-4 w-4" />
            {loading
              ? "Authorizing device..."
              : session.needsInitialSetup
                ? "Pair This Primary Device"
                : "Authorize This Device"}
          </Button>

          {!session.needsInitialSetup && (
            <button
              type="button"
              onClick={() => setUseMaster((v) => !v)}
              className="w-full text-center text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              {useMaster ? "Use 6-character pairing code instead" : "Lost all devices? Pair with Master Secret"}
            </button>
          )}
        </form>
      </Card>
    </div>
  );
}
