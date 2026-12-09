"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Code2, Plus, Target, Terminal } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, ProgressBar } from "@/components/ui";
import { getClientCache, setClientCache } from "@/lib/client/dataCache";

interface RoadmapTopic {
  _id: string;
  track: "dsa" | "python" | "java";
  order: number;
  topic: string;
  category: string;
  theoryDone: boolean;
  implementationDone: boolean;
  questionsAttempted: number;
  questionsSolved: number;
  revisionNeeded: boolean;
  notes: string;
}

interface LeetCodeDoc {
  _id: string;
  problemNumber: number;
  title: string;
  topic: string;
  difficulty: "Easy" | "Medium" | "Hard";
  status: "discussed" | "planned" | "attempted" | "solved" | "needs_revision";
  language: "Java" | "Python";
  timeTakenMinutes?: number;
  mistakes: string;
}

interface CodeChefDoc {
  _id: string;
  entryType: string;
  problemCode: string;
  title: string;
  status: string;
  contestName?: string;
  rating?: number;
  sessionDate: string;
}

interface GapDoc {
  _id: string;
  area: string;
  topic: string;
  description: string;
  severity: string;
  status: "open" | "revising" | "resolved";
}

export default function DSAPage() {
  const [tab, setTab] = useState<"leetcode" | "dsa" | "codechef" | "python" | "java" | "gaps">("leetcode");
  const [roadmaps, setRoadmaps] = useState<RoadmapTopic[]>(
    () => getClientCache<RoadmapTopic[]>("dsa_roadmaps") || []
  );
  const [problems, setProblems] = useState<LeetCodeDoc[]>(
    () => getClientCache<LeetCodeDoc[]>("dsa_problems") || []
  );
  const [ccEntries, setCcEntries] = useState<CodeChefDoc[]>(
    () => getClientCache<CodeChefDoc[]>("dsa_cc") || []
  );
  const [gaps, setGaps] = useState<GapDoc[]>(() => getClientCache<GapDoc[]>("dsa_gaps") || []);

  // LeetCode form
  const [lcNum, setLcNum] = useState("");
  const [lcTitle, setLcTitle] = useState("");
  const [lcTopic, setLcTopic] = useState("Linked Lists");
  const [lcDiff, setLcDiff] = useState("Easy");
  const [lcStatus, setLcStatus] = useState("solved");
  const [lcMistakes, setLcMistakes] = useState("");

  // CodeChef form
  const [ccTitle, setCcTitle] = useState("");
  const [ccCode, setCcCode] = useState("");
  const [ccType, setCcType] = useState("practice");
  const [ccStatus, setCcStatus] = useState("attempted");
  const [ccRating, setCcRating] = useState("");

  // Gap form
  const [gapArea, setGapArea] = useState("DSA");
  const [gapTopic, setGapTopic] = useState("");
  const [gapDesc, setGapDesc] = useState("");

  // Custom topic form
  const [newTopic, setNewTopic] = useState("");

  const loadAll = useCallback(async () => {
    const [rRes, lcRes, ccRes, gRes] = await Promise.all([
      fetch("/api/dsa/roadmaps"),
      fetch("/api/dsa/leetcode"),
      fetch("/api/codechef"),
      fetch("/api/learning-gaps"),
    ]);
    if (rRes.ok) {
      const val = ((await rRes.json()) as { topics: RoadmapTopic[] }).topics || [];
      setRoadmaps(val);
      setClientCache("dsa_roadmaps", val);
    }
    if (lcRes.ok) {
      const val = ((await lcRes.json()) as { problems: LeetCodeDoc[] }).problems || [];
      setProblems(val);
      setClientCache("dsa_problems", val);
    }
    if (ccRes.ok) {
      const val = ((await ccRes.json()) as { entries: CodeChefDoc[] }).entries || [];
      setCcEntries(val);
      setClientCache("dsa_cc", val);
    }
    if (gRes.ok) {
      const val = ((await gRes.json()) as { gaps: GapDoc[] }).gaps || [];
      setGaps(val);
      setClientCache("dsa_gaps", val);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const addLeetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lcNum) return;
    await fetch("/api/dsa/leetcode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        problemNumber: Number(lcNum),
        title: lcTitle,
        topic: lcTopic,
        difficulty: lcDiff,
        status: lcStatus,
        language: "Java",
        mistakes: lcMistakes,
      }),
    });
    setLcNum("");
    setLcTitle("");
    setLcMistakes("");
    loadAll();
  };

  const toggleRoadmapField = async (
    id: string,
    field: "theoryDone" | "implementationDone" | "revisionNeeded",
    val: boolean
  ) => {
    await fetch("/api/dsa/roadmaps", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, [field]: val }),
    });
    loadAll();
  };

  const addCustomTopic = async (track: "dsa" | "python" | "java") => {
    if (!newTopic.trim()) return;
    await fetch("/api/dsa/roadmaps", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ track, topic: newTopic }),
    });
    setNewTopic("");
    loadAll();
  };

  const addCodeChef = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch("/api/codechef", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entryType: ccType,
        problemCode: ccCode,
        title: ccTitle,
        status: ccStatus,
        rating: ccRating ? Number(ccRating) : undefined,
      }),
    });
    setCcTitle("");
    setCcCode("");
    setCcRating("");
    loadAll();
  };

  const addGap = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch("/api/learning-gaps", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        area: gapArea,
        topic: gapTopic,
        description: gapDesc,
        createRevisionTask: true,
      }),
    });
    setGapTopic("");
    setGapDesc("");
    loadAll();
  };

  const updateGapStatus = async (id: string, status: string) => {
    await fetch("/api/learning-gaps", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    loadAll();
  };

  const solvedCount = problems.filter((p) => p.status === "solved").length;

  const renderRoadmapTrack = (track: "dsa" | "python" | "java", title: string) => {
    const items = roadmaps.filter((r) => r.track === track);
    return (
      <div className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-base font-semibold">{title}</h2>
          <div className="flex gap-2">
            <input
              value={newTopic}
              onChange={(e) => setNewTopic(e.target.value)}
              placeholder={`Add ${track.toUpperCase()} topic...`}
              className="rounded-xl border bg-transparent px-3 py-1.5 text-xs"
            />
            <Button size="sm" onClick={() => addCustomTopic(track)}>
              <Plus className="h-3.5 w-3.5" /> Add
            </Button>
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {items.map((item) => (
            <Card key={item._id} className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <Badge>{item.category}</Badge>
                  <h3 className="mt-1 text-sm font-semibold">{item.topic}</h3>
                </div>
                {item.revisionNeeded && <Badge variant="warning">Needs Revision</Badge>}
              </div>
              {item.notes && <p className="text-xs text-[var(--text-muted)]">{item.notes}</p>}
              <div className="flex flex-wrap gap-3 text-xs">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={item.theoryDone}
                    onChange={(e) => toggleRoadmapField(item._id, "theoryDone", e.target.checked)}
                  />
                  Theory
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={item.implementationDone}
                    onChange={(e) =>
                      toggleRoadmapField(item._id, "implementationDone", e.target.checked)
                    }
                  />
                  {track === "python" ? "Hands-on Code" : "Java Implementation"}
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={item.revisionNeeded}
                    onChange={(e) =>
                      toggleRoadmapField(item._id, "revisionNeeded", e.target.checked)
                    }
                  />
                  Flag Revision
                </label>
              </div>
            </Card>
          ))}
        </div>
      </div>
    );
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">DSA, LeetCode, CodeChef &amp; Languages</h1>
            <p className="text-xs text-[var(--text-muted)]">
              Primary DSA Language: Java • Semester Target: 500+ LeetCode problems • Zero fabricated progress.
            </p>
          </div>
          <Badge variant="accent">
            <Target className="h-3.5 w-3.5" /> {solvedCount} / 500 LeetCode Solved
          </Badge>
        </div>

        <ProgressBar value={(solvedCount / 500) * 100} />

        <div className="flex flex-wrap gap-2">
          {[
            { id: "leetcode", label: "LeetCode (500+)" },
            { id: "dsa", label: "DSA Roadmap (Java)" },
            { id: "codechef", label: "CodeChef" },
            { id: "python", label: "Python & FastAPI" },
            { id: "java", label: "Advanced Java" },
            { id: "gaps", label: `Learning Gaps (${gaps.filter((g) => g.status !== "resolved").length})` },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`rounded-xl px-3.5 py-2 text-xs font-medium ${
                tab === t.id
                  ? "bg-[var(--accent)] text-white"
                  : "border bg-[var(--surface)] text-[var(--text-secondary)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "leetcode" && (
          <div className="space-y-4">
            <Card>
              <form onSubmit={addLeetCode} className="grid gap-3 md:grid-cols-6">
                <input
                  type="number"
                  value={lcNum}
                  onChange={(e) => setLcNum(e.target.value)}
                  placeholder="Problem #"
                  required
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <input
                  value={lcTitle}
                  onChange={(e) => setLcTitle(e.target.value)}
                  placeholder="Title (e.g. Remove Linked List Elements)"
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm md:col-span-2"
                />
                <input
                  value={lcTopic}
                  onChange={(e) => setLcTopic(e.target.value)}
                  placeholder="Topic"
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <select
                  value={lcStatus}
                  onChange={(e) => setLcStatus(e.target.value)}
                  className="rounded-xl border bg-[var(--surface)] px-3 py-2 text-sm"
                >
                  <option value="solved">Solved</option>
                  <option value="attempted">Attempted</option>
                  <option value="planned">Planned</option>
                  <option value="discussed">Discussed</option>
                  <option value="needs_revision">Needs Revision</option>
                </select>
                <Button type="submit">Log Problem</Button>
                <select
                  value={lcDiff}
                  onChange={(e) => setLcDiff(e.target.value)}
                  className="rounded-xl border bg-[var(--surface)] px-3 py-2 text-xs"
                >
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
                <input
                  value={lcMistakes}
                  onChange={(e) => setLcMistakes(e.target.value)}
                  placeholder="Repeated mistakes / edge cases noted..."
                  className="rounded-xl border bg-transparent px-3 py-2 text-xs md:col-span-5"
                />
              </form>
            </Card>

            <div className="grid gap-3 md:grid-cols-2">
              {problems.map((p) => (
                <Card key={p._id} className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="accent">#{p.problemNumber}</Badge>
                      <Badge
                        variant={
                          p.status === "solved"
                            ? "success"
                            : p.status === "needs_revision"
                              ? "warning"
                              : "default"
                        }
                      >
                        {p.status}
                      </Badge>
                      <Badge>{p.difficulty}</Badge>
                      <Badge>{p.language}</Badge>
                    </div>
                    <p className="text-sm font-semibold">{p.title}</p>
                    <p className="text-xs text-[var(--text-muted)]">{p.topic}</p>
                    {p.mistakes && <p className="text-xs text-amber-500">Note: {p.mistakes}</p>}
                  </div>
                  <Code2 className="h-4 w-4 text-[var(--text-muted)]" />
                </Card>
              ))}
            </div>
          </div>
        )}

        {tab === "dsa" && renderRoadmapTrack("dsa", "DSA Roadmap (Java-First)")}
        {tab === "python" && renderRoadmapTrack("python", "Python & FastAPI Learning Roadmap")}
        {tab === "java" && renderRoadmapTrack("java", "Advanced Java Roadmap")}

        {tab === "codechef" && (
          <div className="space-y-4">
            <Card>
              <form onSubmit={addCodeChef} className="grid gap-3 md:grid-cols-5">
                <select
                  value={ccType}
                  onChange={(e) => setCcType(e.target.value)}
                  className="rounded-xl border bg-[var(--surface)] px-3 py-2 text-sm"
                >
                  <option value="practice">Practice</option>
                  <option value="contest">Contest</option>
                  <option value="goal">Weekly Goal</option>
                </select>
                <input
                  value={ccCode}
                  onChange={(e) => setCcCode(e.target.value)}
                  placeholder="Problem/Contest Code"
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <input
                  value={ccTitle}
                  onChange={(e) => setCcTitle(e.target.value)}
                  placeholder="Title / Contest Name"
                  required
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <select
                  value={ccStatus}
                  onChange={(e) => setCcStatus(e.target.value)}
                  className="rounded-xl border bg-[var(--surface)] px-3 py-2 text-sm"
                >
                  <option value="attempted">Attempted</option>
                  <option value="solved">Solved</option>
                  <option value="planned">Planned</option>
                </select>
                <Button type="submit">
                  <Terminal className="h-4 w-4" /> Log CodeChef
                </Button>
                <input
                  type="number"
                  value={ccRating}
                  onChange={(e) => setCcRating(e.target.value)}
                  placeholder="Actual Rating (if contest)"
                  className="rounded-xl border bg-transparent px-3 py-2 text-xs md:col-span-2"
                />
              </form>
            </Card>
            <div className="space-y-2">
              {ccEntries.map((c) => (
                <Card key={c._id} className="flex items-center justify-between text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="accent">{c.entryType}</Badge>
                      <Badge variant={c.status === "solved" ? "success" : "default"}>{c.status}</Badge>
                      <span className="font-semibold text-sm">{c.title}</span>
                    </div>
                    <p className="mt-1 text-[var(--text-muted)]">
                      {c.sessionDate} {c.problemCode ? `• ${c.problemCode}` : ""}
                      {c.rating ? ` • Rating: ${c.rating}` : ""}
                    </p>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        )}

        {tab === "gaps" && (
          <div className="space-y-4">
            <Card>
              <form onSubmit={addGap} className="grid gap-3 md:grid-cols-4">
                <select
                  value={gapArea}
                  onChange={(e) => setGapArea(e.target.value)}
                  className="rounded-xl border bg-[var(--surface)] px-3 py-2 text-sm"
                >
                  <option value="DSA">DSA</option>
                  <option value="DAA">DAA</option>
                  <option value="Java">Java</option>
                  <option value="Python">Python</option>
                  <option value="DBMS">DBMS</option>
                  <option value="CN">CN</option>
                </select>
                <input
                  value={gapTopic}
                  onChange={(e) => setGapTopic(e.target.value)}
                  placeholder="Topic (e.g. HashMap collisions)"
                  required
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <input
                  value={gapDesc}
                  onChange={(e) => setGapDesc(e.target.value)}
                  placeholder="What feels unclear?"
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <Button type="submit">
                  <AlertTriangle className="h-4 w-4" /> Log Gap + Schedule Revision
                </Button>
              </form>
            </Card>
            <div className="space-y-2">
              {gaps.map((g) => (
                <Card key={g._id} className="flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="warning">{g.area}</Badge>
                      <span className="text-sm font-semibold">{g.topic}</span>
                    </div>
                    {g.description && <p className="mt-1 text-xs text-[var(--text-muted)]">{g.description}</p>}
                  </div>
                  <select
                    value={g.status}
                    onChange={(e) => updateGapStatus(g._id, e.target.value)}
                    className="rounded-xl border bg-[var(--surface)] px-2.5 py-1.5 text-xs"
                  >
                    <option value="open">Open</option>
                    <option value="revising">Revising</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </Card>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
