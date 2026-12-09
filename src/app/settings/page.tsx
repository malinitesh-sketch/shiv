"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BellRing, QrCode, Save, ShieldOff, Smartphone } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AIStatusWidget } from "@/components/AIStatusWidget";
import { Badge, Button, Card } from "@/components/ui";
import { getClientCache, setClientCache } from "@/lib/client/dataCache";

interface SettingsDoc {
  ownerName: string;
  division: string;
  wakeTime: string;
  sleepTime: string;
  morningBusStart: string;
  morningBusEnd: string;
  collegeStart: string;
  collegeEnd: string;
  returnBusStart: string;
  returnBusEnd: string;
  dailyMissionLimit: number;
  leetcodeTarget: number;
  preferredAiProvider?: "auto" | "offline" | "ollama" | "gemini";
  ollamaEndpoint?: string;
  notificationPrefs: {
    dailyPlan: boolean;
    taskReminders: boolean;
    deadlineAlerts: boolean;
    missedTaskAlerts: boolean;
    learningGapReminders: boolean;
    weeklyReport: boolean;
    busModeReminder: boolean;
  };
}

interface DeviceDoc {
  deviceId: string;
  name: string;
  platform: string;
  status: "approved" | "revoked";
  lastSeenAt: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<SettingsDoc | null>(
    () => getClientCache<SettingsDoc>("settings_doc")
  );
  const [devices, setDevices] = useState<DeviceDoc[]>(
    () => getClientCache<DeviceDoc[]>("settings_devices") || []
  );
  const [currentDeviceId, setCurrentDeviceId] = useState("");
  const [pairHint, setPairHint] = useState("Oppo F29");
  const [pairingInfo, setPairingInfo] = useState<{
    code: string;
    pairUrl: string;
    qrDataUrl: string;
  } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [sRes, dRes] = await Promise.all([fetch("/api/settings"), fetch("/api/devices")]);
    if (sRes.ok) {
      const sj = (await sRes.json()) as { settings: SettingsDoc };
      const normalized =
        sj.settings && (sj.settings.ownerName === "Shiv Owner" || sj.settings.ownerName === "Shiv")
          ? { ...sj.settings, ownerName: "Nitesh" }
          : sj.settings;
      setSettings(normalized);
      if (normalized) setClientCache("settings_doc", normalized);
    }
    if (dRes.ok) {
      const dj = (await dRes.json()) as { currentDeviceId: string; devices: DeviceDoc[] };
      setCurrentDeviceId(dj.currentDeviceId);
      setDevices(dj.devices || []);
      setClientCache("settings_devices", dj.devices || []);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.ok) setMessage("Academic profile, AI provider & notification settings saved.");
    else setMessage(json.error || "Failed to save settings.");
  };

  const generatePairing = async () => {
    const res = await fetch("/api/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceNameHint: pairHint }),
    });
    if (res.ok) {
      const json = (await res.json()) as { code: string; pairUrl: string; qrDataUrl: string };
      setPairingInfo(json);
    }
  };

  const revokeDevice = async (deviceId: string) => {
    await fetch(`/api/devices?deviceId=${encodeURIComponent(deviceId)}`, { method: "DELETE" });
    setMessage(`Device ${deviceId} revoked immediately.`);
    loadAll();
  };

  const enableWebPush = async () => {
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setMessage("Web Push is not supported in this browser.");
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setMessage("Notification permission was denied.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidKey) {
        setMessage("NEXT_PUBLIC_VAPID_PUBLIC_KEY is not configured on this deployment.");
        return;
      }
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey) as unknown as BufferSource,
      });
      const raw = sub.toJSON();
      await fetch("/api/notifications/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: raw.endpoint, keys: raw.keys }),
      });
      setMessage("Web Push enabled on this device!");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed to enable Web Push");
    }
  };

  const sendTestPush = async () => {
    const res = await fetch("/api/notifications/subscribe", { method: "PUT" });
    const json = (await res.json()) as { result?: { sent: number; failed: number } };
    setMessage(
      `Test push dispatched (sent: ${json.result?.sent ?? 0}, failed: ${json.result?.failed ?? 0}).`
    );
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Settings, Notifications &amp; Devices</h1>
          <p className="text-xs text-[var(--text-muted)]">
            Manage 4CSE4 academic profile, Web Push alerts, and private paired devices (Oppo F29 &amp; Windows Laptop).
          </p>
        </div>

        {message && (
          <div className="rounded-xl bg-[var(--accent-soft)] px-4 py-2.5 text-xs font-medium text-[var(--accent)]">
            {message}
          </div>
        )}

        {settings && (
          <form onSubmit={saveSettings} className="grid gap-6 lg:grid-cols-2">
            <Card className="space-y-4">
              <h2 className="text-base font-semibold">Personal Academic Profile (4CSE4)</h2>
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <label className="space-y-1">
                  <span>Owner Name</span>
                  <input
                    value={settings.ownerName}
                    onChange={(e) => setSettings({ ...settings, ownerName: e.target.value })}
                    className="w-full rounded-xl border bg-transparent px-3 py-2 text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span>Division</span>
                  <input
                    value={settings.division}
                    onChange={(e) => setSettings({ ...settings, division: e.target.value })}
                    className="w-full rounded-xl border bg-transparent px-3 py-2 text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span>Wake-up Time</span>
                  <input
                    type="time"
                    value={settings.wakeTime}
                    onChange={(e) => setSettings({ ...settings, wakeTime: e.target.value })}
                    className="w-full rounded-xl border bg-transparent px-3 py-2 text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span>Target Sleep Time</span>
                  <input
                    type="time"
                    value={settings.sleepTime}
                    onChange={(e) => setSettings({ ...settings, sleepTime: e.target.value })}
                    className="w-full rounded-xl border bg-transparent px-3 py-2 text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span>Morning Bus (5:35–6:45)</span>
                  <div className="flex gap-2">
                    <input
                      type="time"
                      value={settings.morningBusStart}
                      onChange={(e) => setSettings({ ...settings, morningBusStart: e.target.value })}
                      className="w-full rounded-xl border bg-transparent px-2 py-2"
                    />
                    <input
                      type="time"
                      value={settings.morningBusEnd}
                      onChange={(e) => setSettings({ ...settings, morningBusEnd: e.target.value })}
                      className="w-full rounded-xl border bg-transparent px-2 py-2"
                    />
                  </div>
                </label>
                <label className="space-y-1">
                  <span>College Timing (7:30–2:10)</span>
                  <div className="flex gap-2">
                    <input
                      type="time"
                      value={settings.collegeStart}
                      onChange={(e) => setSettings({ ...settings, collegeStart: e.target.value })}
                      className="w-full rounded-xl border bg-transparent px-2 py-2"
                    />
                    <input
                      type="time"
                      value={settings.collegeEnd}
                      onChange={(e) => setSettings({ ...settings, collegeEnd: e.target.value })}
                      className="w-full rounded-xl border bg-transparent px-2 py-2"
                    />
                  </div>
                </label>
                <label className="space-y-1">
                  <span>Daily Missions Limit (2–3)</span>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={settings.dailyMissionLimit}
                    onChange={(e) =>
                      setSettings({ ...settings, dailyMissionLimit: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border bg-transparent px-3 py-2 text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span>Semester LeetCode Target</span>
                  <input
                    type="number"
                    min={10}
                    max={2000}
                    value={settings.leetcodeTarget}
                    onChange={(e) =>
                      setSettings({ ...settings, leetcodeTarget: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border bg-transparent px-3 py-2 text-sm"
                  />
                </label>
              </div>
              <Button type="submit">
                <Save className="h-4 w-4" /> Save Profile
              </Button>
            </Card>

            <Card className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Notifications &amp; Web Push</h2>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" onClick={enableWebPush}>
                    <BellRing className="h-3.5 w-3.5" /> Enable Push
                  </Button>
                  <Button type="button" size="sm" variant="secondary" onClick={sendTestPush}>
                    Test Push
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => window.dispatchEvent(new CustomEvent("shiv:open-sticky"))}
                  >
                    Open Sticky Note
                  </Button>
                </div>
              </div>
              <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                <strong>Floating Sticky Companion Permissions &amp; Platform Notes:</strong>
                <ul className="mt-1 list-disc pl-4 space-y-0.5">
                  <li>
                    <strong>Desktop (Chrome / Edge):</strong> Use <em>Pin Float</em> inside the sticky note for an
                    always-on-top Picture-in-Picture mini window while working.
                  </li>
                  <li>
                    <strong>Android (OPPO F29):</strong> SHIV does not silently request intrusive{" "}
                    <code>SYSTEM_ALERT_WINDOW</code> overlay permissions. Use <em>Notify</em> in the sticky widget for a
                    persistent notification-shade summary via <code>POST_NOTIFICATIONS</code>, or keep the in-app
                    floating companion active (resets cleanly every night at midnight IST without deleting history).
                  </li>
                </ul>
              </div>
              <div className="grid gap-2.5 text-xs">
                {Object.entries(settings.notificationPrefs).map(([key, val]) => (
                  <label key={key} className="flex items-center justify-between rounded-xl border p-2.5">
                    <span className="capitalize">{key.replace(/([A-Z])/g, " $1")}</span>
                    <input
                      type="checkbox"
                      checked={val}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          notificationPrefs: {
                            ...settings.notificationPrefs,
                            [key]: e.target.checked,
                          },
                        })
                      }
                    />
                  </label>
                ))}
              </div>
              <Button type="submit" variant="secondary">Save Notification Preferences</Button>
            </Card>
          </form>
        )}

        {/* Hybrid AI Provider Settings */}
        <Card className="space-y-4">
          <div>
            <h2 className="text-base font-semibold">Hybrid AI Provider Architecture (3 Layers)</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Layer 1: Offline Rule Engine • Layer 2: Private Local Ollama • Layer 3: Optional Gemini Cloud
            </p>
          </div>
          <AIStatusWidget onSyncComplete={loadAll} />
          {settings && (
            <div className="grid gap-3 sm:grid-cols-2 text-xs pt-2">
              <label className="space-y-1">
                <span>Private Ollama Endpoint (Laptop localhost or LAN IP for Oppo F29)</span>
                <input
                  value={settings.ollamaEndpoint || ""}
                  onChange={(e) => setSettings({ ...settings, ollamaEndpoint: e.target.value })}
                  placeholder="http://localhost:11434 or http://192.168.x.x:11434"
                  className="w-full rounded-xl border bg-transparent px-3 py-2 text-sm font-mono"
                />
              </label>
              <div className="flex items-end">
                <Button type="button" variant="secondary" onClick={saveSettings}>
                  <Save className="h-3.5 w-3.5" /> Save Ollama Endpoint
                </Button>
              </div>
            </div>
          )}
        </Card>

        {/* Device Pairing Section */}
        <Card className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold">Private Device Pairing (Oppo F29 &amp; Laptop)</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Generate a 10-minute single-use code or QR link to authorize your phone without a login form.
              </p>
            </div>
            <div className="flex gap-2">
              <input
                value={pairHint}
                onChange={(e) => setPairHint(e.target.value)}
                placeholder="Device name (e.g. Oppo F29)"
                className="rounded-xl border bg-transparent px-3 py-1.5 text-xs"
              />
              <Button size="sm" onClick={generatePairing}>
                <QrCode className="h-4 w-4" /> Pair New Device
              </Button>
            </div>
          </div>

          {pairingInfo && (
            <div className="flex flex-col items-center gap-4 rounded-2xl border bg-[var(--surface-elevated)] p-4 sm:flex-row">
              <img src={pairingInfo.qrDataUrl} alt="Pairing QR" className="h-36 w-36 rounded-xl bg-white p-2" />
              <div className="space-y-1.5 text-xs">
                <p className="font-semibold text-sm">
                  One-Time Pairing Code:{" "}
                  <span className="font-mono text-lg tracking-widest text-[var(--accent)]">
                    {pairingInfo.code}
                  </span>
                </p>
                <p className="text-[var(--text-muted)] break-all">Direct Link: {pairingInfo.pairUrl}</p>
                <p className="text-[var(--text-muted)]">Expires in 10 minutes • Single use</p>
              </div>
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            {devices.map((d) => (
              <div
                key={d.deviceId}
                className="flex items-center justify-between rounded-xl border p-3 text-xs"
              >
                <div className="flex items-center gap-3">
                  <Smartphone className="h-5 w-5 text-[var(--accent)]" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{d.name}</span>
                      {d.deviceId === currentDeviceId && <Badge variant="accent">This Device</Badge>}
                      <Badge variant={d.status === "approved" ? "success" : "danger"}>{d.status}</Badge>
                    </div>
                    <p className="text-[var(--text-muted)]">
                      {d.platform} • Last active {new Date(d.lastSeenAt).toLocaleString()}
                    </p>
                  </div>
                </div>
                {d.status === "approved" && (
                  <Button size="sm" variant="danger" onClick={() => revokeDevice(d.deviceId)}>
                    <ShieldOff className="h-3.5 w-3.5" /> Revoke
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
