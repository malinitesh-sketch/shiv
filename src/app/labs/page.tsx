"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BarChart3, Compass, FolderGit2, Plus, Sparkles, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card } from "@/components/ui";
import { getClientCache, setClientCache } from "@/lib/client/dataCache";

interface ProjectDoc {
  _id: string;
  title: string;
  category: string;
  status: string;
  repoUrl?: string;
  nextMilestone?: string;
  description?: string;
}

interface RadarDoc {
  _id: string;
  title: string;
  category: string;
  url?: string;
  status: string;
  notes?: string;
  eventDate?: string;
}

interface ReportDoc {
  _id: string;
  weekStart: string;
  weekEnd: string;
  summary: string;
  recommendations: string[];
}

export default function LabsPage() {
  const [tab, setTab] = useState<"creative" | "radar" | "analytics">("creative");
  const [projects, setProjects] = useState<ProjectDoc[]>(
    () => getClientCache<ProjectDoc[]>("labs_projects") || []
  );
  const [radar, setRadar] = useState<RadarDoc[]>(
    () => getClientCache<RadarDoc[]>("labs_radar") || []
  );
  const [reports, setReports] = useState<ReportDoc[]>(
    () => getClientCache<ReportDoc[]>("labs_reports") || []
  );
  const [dailySeries, setDailySeries] = useState<
    Array<{ date: string; completed: number; pending: number; focusMinutes: number }>
  >(() => getClientCache("labs_series") || []);

  // Project form
  const [pTitle, setPTitle] = useState("");
  const [pCat, setPCat] = useState("android");
  const [pUrl, setPUrl] = useState("");
  const [pMilestone, setPMilestone] = useState("");

  // Radar form
  const [rTitle, setRTitle] = useState("");
  const [rCat, setRCat] = useState("tech");
  const [rUrl, setRUrl] = useState("");
  const [rNotes, setRNotes] = useState("");

  const loadAll = useCallback(async () => {
    const [pRes, rRes, repRes] = await Promise.all([
      fetch("/api/projects"),
      fetch("/api/tech-radar"),
      fetch("/api/reports"),
    ]);
    if (pRes.ok) {
      const val = ((await pRes.json()) as { projects: ProjectDoc[] }).projects || [];
      setProjects(val);
      setClientCache("labs_projects", val);
    }
    if (rRes.ok) {
      const val = ((await rRes.json()) as { items: RadarDoc[] }).items || [];
      setRadar(val);
      setClientCache("labs_radar", val);
    }
    if (repRes.ok) {
      const rj = (await repRes.json()) as { reports: ReportDoc[]; dailySeries: typeof dailySeries };
      setReports(rj.reports || []);
      setDailySeries(rj.dailySeries || []);
      setClientCache("labs_reports", rj.reports || []);
      setClientCache("labs_series", rj.dailySeries || []);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const addProject = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: pTitle,
        category: pCat,
        repoUrl: pUrl,
        nextMilestone: pMilestone,
        status: "active",
      }),
    });
    setPTitle("");
    setPUrl("");
    setPMilestone("");
    loadAll();
  };

  const updateProjectStatus = async (id: string, status: string) => {
    await fetch("/api/projects", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    loadAll();
  };

  const deleteProject = async (id: string) => {
    await fetch(`/api/projects?id=${id}`, { method: "DELETE" });
    loadAll();
  };

  const addRadar = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch("/api/tech-radar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: rTitle, category: rCat, url: rUrl, notes: rNotes }),
    });
    setRTitle("");
    setRUrl("");
    setRNotes("");
    loadAll();
  };

  const generateReport = async () => {
    await fetch("/api/reports", { method: "POST" });
    loadAll();
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2">
          {[
            { id: "creative", label: "Creative Lab", icon: FolderGit2 },
            { id: "radar", label: "Tech Radar", icon: Compass },
            { id: "analytics", label: "Analytics & Weekly Reports", icon: BarChart3 },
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

        {tab === "creative" && (
          <div className="space-y-4">
            <Card>
              <form onSubmit={addProject} className="grid gap-3 md:grid-cols-5">
                <input
                  value={pTitle}
                  onChange={(e) => setPTitle(e.target.value)}
                  placeholder="Project / Experiment title"
                  required
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <select
                  value={pCat}
                  onChange={(e) => setPCat(e.target.value)}
                  className="rounded-xl border bg-[var(--surface)] px-3 py-2 text-sm"
                >
                  <option value="android">Android App</option>
                  <option value="web">Web App</option>
                  <option value="python">Python / FastAPI</option>
                  <option value="experiment">Experiment</option>
                  <option value="github">GitHub Repo</option>
                </select>
                <input
                  value={pUrl}
                  onChange={(e) => setPUrl(e.target.value)}
                  placeholder="GitHub / Repo URL"
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <input
                  value={pMilestone}
                  onChange={(e) => setPMilestone(e.target.value)}
                  placeholder="Next milestone"
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <Button type="submit">
                  <Plus className="h-4 w-4" /> Add Project
                </Button>
              </form>
            </Card>
            <div className="grid gap-3 md:grid-cols-2">
              {projects.map((p) => (
                <Card key={p._id} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge variant="accent">{p.category}</Badge>
                      <span className="text-sm font-semibold">{p.title}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={p.status}
                        onChange={(e) => updateProjectStatus(p._id, e.target.value)}
                        className="rounded-lg border bg-[var(--surface)] px-2 py-1 text-xs"
                      >
                        <option value="idea">Idea</option>
                        <option value="active">Active</option>
                        <option value="paused">Paused</option>
                        <option value="shipped">Shipped</option>
                      </select>
                      <button
                        onClick={() => deleteProject(p._id)}
                        className="p-1 text-rose-500 hover:bg-rose-500/10 rounded"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {p.nextMilestone && (
                    <p className="text-xs text-[var(--text-secondary)]">Next: {p.nextMilestone}</p>
                  )}
                  {p.repoUrl && (
                    <a
                      href={p.repoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-[var(--accent)] hover:underline"
                    >
                      {p.repoUrl}
                    </a>
                  )}
                </Card>
              ))}
            </div>
          </div>
        )}

        {tab === "radar" && (
          <div className="space-y-4">
            <Card>
              <form onSubmit={addRadar} className="grid gap-3 md:grid-cols-5">
                <input
                  value={rTitle}
                  onChange={(e) => setRTitle(e.target.value)}
                  placeholder="Tech, hackathon, tool, or resource"
                  required
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <select
                  value={rCat}
                  onChange={(e) => setRCat(e.target.value)}
                  className="rounded-xl border bg-[var(--surface)] px-3 py-2 text-sm"
                >
                  <option value="tech">New Technology</option>
                  <option value="opensource">Open Source</option>
                  <option value="hackathon">Hackathon</option>
                  <option value="event">Developer Event</option>
                  <option value="tool">Useful Tool</option>
                  <option value="resource">Learning Resource</option>
                </select>
                <input
                  value={rUrl}
                  onChange={(e) => setRUrl(e.target.value)}
                  placeholder="URL"
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <input
                  value={rNotes}
                  onChange={(e) => setRNotes(e.target.value)}
                  placeholder="Why it's useful"
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <Button type="submit">Add to Radar</Button>
              </form>
            </Card>
            <div className="grid gap-3 md:grid-cols-2">
              {radar.map((item) => (
                <Card key={item._id} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Badge variant="accent">{item.category}</Badge>
                    <Badge>{item.status}</Badge>
                  </div>
                  <p className="text-sm font-semibold">{item.title}</p>
                  {item.notes && <p className="text-xs text-[var(--text-muted)]">{item.notes}</p>}
                  {item.url && (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-[var(--accent)] hover:underline"
                    >
                      {item.url}
                    </a>
                  )}
                </Card>
              ))}
            </div>
          </div>
        )}

        {tab === "analytics" && (
          <div className="space-y-4">
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">Last 7 Days Activity</h2>
                <Button size="sm" onClick={generateReport}>
                  <Sparkles className="h-3.5 w-3.5" /> Generate Weekly Report
                </Button>
              </div>
              <div className="overflow-x-auto">
                <div className="grid min-w-[290px] grid-cols-7 gap-2 items-end h-36 pt-4">
                  {dailySeries.map((d) => {
                    const barHeight = Math.min(100, Math.max(8, d.completed * 25 + d.focusMinutes / 3));
                    return (
                      <div key={d.date} className="flex flex-col items-center gap-1 h-full justify-end">
                        <span className="text-[10px] text-[var(--text-muted)]">{d.focusMinutes}m</span>
                        <div
                          className="w-full max-w-[36px] rounded-t-lg bg-[var(--accent)]"
                          style={{ height: `${barHeight}%` }}
                          title={`${d.date}: ${d.completed} completed, ${d.focusMinutes}m focus`}
                        />
                        <span className="text-[10px] font-mono text-[var(--text-muted)]">
                          {d.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Card>

            <div className="space-y-3">
              {reports.map((rep) => (
                <Card key={rep._id} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Badge variant="accent">
                      {rep.weekStart} → {rep.weekEnd}
                    </Badge>
                  </div>
                  <p className="text-sm font-medium">{rep.summary}</p>
                  <ul className="list-disc pl-5 text-xs text-[var(--text-secondary)]">
                    {rep.recommendations.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                </Card>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
