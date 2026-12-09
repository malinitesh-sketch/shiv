"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Bus, Check, Download, Pause, Play, RotateCcw, Sun, Timer } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card } from "@/components/ui";
import { getClientCache, setClientCache } from "@/lib/client/dataCache";

interface CommuteCard {
  _id: string;
  area: string;
  topic: string;
  front: string;
  back: string;
  kind: "flashcard" | "concept" | "quiz";
  quizOptions: string[];
  correctOptionIndex?: number;
  reviewCount: number;
}

export default function ModesPage() {
  const [tab, setTab] = useState<"bus" | "focus" | "sunday">("bus");
  const [cards, setCards] = useState<CommuteCard[]>(
    () => getClientCache<CommuteCard[]>("modes_cards") || []
  );
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});
  const [quizChoice, setQuizChoice] = useState<Record<string, number>>({});
  const [offlineCached, setOfflineCached] = useState(false);

  // Add flashcard
  const [newArea, setNewArea] = useState("DSA");
  const [newTopic, setNewTopic] = useState("");
  const [newFront, setNewFront] = useState("");
  const [newBack, setNewBack] = useState("");

  // Focus Mode Timer
  const [focusTitle, setFocusTitle] = useState("DSA Java Implementation");
  const [presetMinutes, setPresetMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [todayFocusMin, setTodayFocusMin] = useState(0);
  const [focusMsg, setFocusMsg] = useState<string | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [cRes, sRes] = await Promise.all([fetch("/api/commute"), fetch("/api/sessions")]);
      if (cRes.ok) {
        const cj = (await cRes.json()) as { cards: CommuteCard[] };
        const list = cj.cards || [];
        setCards(list);
        setClientCache("modes_cards", list);
        localStorage.setItem("shiv_offline_commute_cards", JSON.stringify(list));
        setOfflineCached(true);
      }
      if (sRes.ok) {
        const sj = (await sRes.json()) as { todayMinutes: number };
        setTodayFocusMin(sj.todayMinutes || 0);
      }
    } catch {
      const cached = localStorage.getItem("shiv_offline_commute_cards");
      if (cached) {
        setCards(JSON.parse(cached) as CommuteCard[]);
        setOfflineCached(true);
      }
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!running) {
      if (intervalRef.current) clearInterval(intervalRef.current);
      return;
    }
    intervalRef.current = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [running]);

  const completeFocusSession = async () => {
    setRunning(false);
    const elapsedMin = Math.max(1, Math.round((presetMinutes * 60 - secondsLeft) / 60) || presetMinutes);
    await fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        taskTitle: focusTitle,
        mode: "focus",
        durationMinutes: elapsedMin,
        completed: true,
      }),
    });
    setFocusMsg(`Saved ${elapsedMin}m focus session! Take a 5–10 minute break.`);
    setSecondsLeft(presetMinutes * 60);
    loadData();
  };

  const addCard = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch("/api/commute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        area: newArea,
        topic: newTopic,
        front: newFront,
        back: newBack,
        kind: "flashcard",
      }),
    });
    setNewTopic("");
    setNewFront("");
    setNewBack("");
    loadData();
  };

  const markReviewed = async (id: string) => {
    await fetch("/api/commute", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    loadData();
  };

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2">
          {[
            { id: "bus", label: "Bus Mode (5:35–6:45 & 2:25–4:00)", icon: Bus },
            { id: "focus", label: "Focus Mode", icon: Timer },
            { id: "sunday", label: "Sunday Deep Work", icon: Sun },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium ${
                  tab === t.id
                    ? "bg-[var(--accent)] text-white"
                    : "border bg-[var(--surface)] text-[var(--text-secondary)]"
                }`}
              >
                <Icon className="h-4 w-4" /> {t.label}
              </button>
            );
          })}
        </div>

        {tab === "bus" && (
          <div className="space-y-4">
            <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h1 className="text-lg font-bold">Mobile Bus Mode — Optional Light Revision</h1>
                <p className="text-xs text-[var(--text-muted)]">
                  Built for Oppo F29 during commutes. Rest or listen to music whenever tired — nothing is forced.
                </p>
              </div>
              <Badge variant={offlineCached ? "success" : "default"}>
                <Download className="h-3.5 w-3.5" />
                {offlineCached ? "Offline Pack Synced" : "Syncing..."}
              </Badge>
            </Card>

            <div className="grid gap-4 md:grid-cols-2">
              {cards.map((c) => {
                const isFlipped = Boolean(flipped[c._id]);
                const chosen = quizChoice[c._id];
                return (
                  <Card key={c._id} className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Badge variant="accent">{c.area}</Badge>
                        <Badge>{c.kind}</Badge>
                      </div>
                      <span className="text-[11px] text-[var(--text-muted)]">Reviewed {c.reviewCount}x</span>
                    </div>
                    <p className="text-xs font-medium text-[var(--text-muted)]">{c.topic}</p>
                    <p className="text-sm font-semibold">{c.front}</p>

                    {c.kind === "quiz" && c.quizOptions?.length > 0 && (
                      <div className="space-y-1.5">
                        {c.quizOptions.map((opt, idx) => (
                          <button
                            key={idx}
                            onClick={() => setQuizChoice((p) => ({ ...p, [c._id]: idx }))}
                            className={`w-full rounded-xl border px-3 py-2 text-left text-xs ${
                              chosen === idx
                                ? idx === c.correctOptionIndex
                                  ? "border-emerald-500 bg-emerald-500/15"
                                  : "border-rose-500 bg-rose-500/15"
                                : "hover:bg-[var(--surface-elevated)]"
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    )}

                    {isFlipped && (
                      <div className="rounded-xl bg-[var(--surface-elevated)] p-3 text-xs text-[var(--text-secondary)]">
                        {c.back}
                      </div>
                    )}

                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setFlipped((p) => ({ ...p, [c._id]: !isFlipped }))}
                      >
                        {isFlipped ? "Hide Answer" : "Reveal Answer"}
                      </Button>
                      <Button size="sm" onClick={() => markReviewed(c._id)}>
                        <Check className="h-3.5 w-3.5" /> Got it
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>

            <Card>
              <form onSubmit={addCard} className="grid gap-3 md:grid-cols-4">
                <input
                  value={newArea}
                  onChange={(e) => setNewArea(e.target.value)}
                  placeholder="Area (DSA/DBMS/CN)"
                  className="rounded-xl border bg-transparent px-3 py-2 text-xs"
                />
                <input
                  value={newTopic}
                  onChange={(e) => setNewTopic(e.target.value)}
                  placeholder="Topic"
                  required
                  className="rounded-xl border bg-transparent px-3 py-2 text-xs"
                />
                <input
                  value={newFront}
                  onChange={(e) => setNewFront(e.target.value)}
                  placeholder="Question / Prompt"
                  required
                  className="rounded-xl border bg-transparent px-3 py-2 text-xs md:col-span-2"
                />
                <input
                  value={newBack}
                  onChange={(e) => setNewBack(e.target.value)}
                  placeholder="Concise answer / key takeaway"
                  required
                  className="rounded-xl border bg-transparent px-3 py-2 text-xs md:col-span-3"
                />
                <Button type="submit" size="sm">Add Flashcard</Button>
              </form>
            </Card>
          </div>
        )}

        {tab === "focus" && (
          <Card className="mx-auto max-w-xl space-y-5 p-6 text-center">
            <div className="space-y-1">
              <Badge variant="accent">Distraction-Free Study Mode</Badge>
              <h1 className="text-xl font-bold">Focus Timer</h1>
              <p className="text-xs text-[var(--text-muted)]">
                Today&apos;s logged focus: <strong>{todayFocusMin} min</strong>. Note: a web browser PWA cannot block external Android or Windows apps at the OS level — enable Do Not Disturb on your phone for maximum focus.
              </p>
            </div>

            <input
              value={focusTitle}
              onChange={(e) => setFocusTitle(e.target.value)}
              className="w-full rounded-xl border bg-transparent px-3 py-2 text-center text-sm font-medium"
            />

            <div className="font-mono text-6xl font-bold tracking-tight">
              {mins}:{secs}
            </div>

            <div className="flex justify-center gap-2">
              {[25, 45, 50, 15].map((m) => (
                <button
                  key={m}
                  onClick={() => {
                    setRunning(false);
                    setPresetMinutes(m);
                    setSecondsLeft(m * 60);
                  }}
                  className={`rounded-xl border px-3 py-1.5 text-xs ${
                    presetMinutes === m ? "bg-[var(--accent-soft)] text-[var(--accent)]" : ""
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>

            <div className="flex justify-center gap-3">
              <Button onClick={() => setRunning((r) => !r)}>
                {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {running ? "Pause" : "Start"}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setRunning(false);
                  setSecondsLeft(presetMinutes * 60);
                }}
              >
                <RotateCcw className="h-4 w-4" /> Reset
              </Button>
              <Button variant="secondary" onClick={completeFocusSession}>
                <Check className="h-4 w-4" /> Log Session
              </Button>
            </div>

            {focusMsg && (
              <p className="rounded-xl bg-emerald-500/15 p-3 text-xs text-emerald-500">{focusMsg}</p>
            )}
          </Card>
        )}

        {tab === "sunday" && (
          <div className="grid gap-4 md:grid-cols-2">
            <Card className="space-y-3">
              <Badge variant="accent">Sunday Deep Work Blueprint</Badge>
              <h2 className="text-lg font-bold">Balanced Deep Study + Rest</h2>
              <div className="space-y-2 text-xs">
                <div className="rounded-xl border p-3">
                  <p className="font-semibold">Block 1 (07:00 – 09:30): DSA Deep Work in Java</p>
                  <p className="text-[var(--text-muted)]">Implement core data structures (Linked List / HashMap) + 2–3 LeetCode problems.</p>
                </div>
                <div className="rounded-xl border bg-[var(--surface-elevated)] p-2.5 text-[var(--text-muted)]">
                  Break (09:30 – 10:30): Breakfast, walk, zero screens.
                </div>
                <div className="rounded-xl border p-3">
                  <p className="font-semibold">Block 2 (10:30 – 12:30): CodeChef &amp; Weekly Revision</p>
                  <p className="text-[var(--text-muted)]">Upsolve 2 CodeChef problems + close open learning gaps.</p>
                </div>
                <div className="rounded-xl border bg-[var(--surface-elevated)] p-2.5 text-[var(--text-muted)]">
                  Afternoon Rest (12:30 – 16:00): Lunch, nap, personal time.
                </div>
                <div className="rounded-xl border p-3">
                  <p className="font-semibold">Block 3 (16:00 – 18:00): Python / Creative Lab / Tech Radar</p>
                  <p className="text-[var(--text-muted)]">FastAPI backend build, personal project sprint, and weekly analytics review.</p>
                </div>
              </div>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
