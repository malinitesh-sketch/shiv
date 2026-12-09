"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, BookOpen, Calendar, CheckSquare, GraduationCap, Plus } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, ProgressBar } from "@/components/ui";
import { getClientCache, setClientCache } from "@/lib/client/dataCache";

interface SubjectDoc {
  _id: string;
  code: string;
  name: string;
  shortName: string;
  credits: number;
  color: string;
}

interface SyllabusUnitDoc {
  _id: string;
  subjectCode: string;
  unitNumber: number;
  title: string;
  completionPercent: number;
  topics: Array<{
    title: string;
    subtopics: string[];
    status: "not_started" | "in_progress" | "completed" | "needs_revision";
  }>;
}

interface AssignmentDoc {
  _id: string;
  subjectCode: string;
  title: string;
  dueDate?: string;
  status: "pending" | "in_progress" | "submitted";
  priority: string;
}

interface ExamDoc {
  _id: string;
  subjectCode: string;
  examType: string;
  title: string;
  examDate: string;
  readinessScore: number;
}

export default function CollegePage() {
  const [tab, setTab] = useState<"subjects" | "assignments" | "exams" | "timetable">("subjects");
  const [examMode, setExamMode] = useState(false);
  const [subjects, setSubjects] = useState<SubjectDoc[]>([]);
  const [units, setUnits] = useState<SyllabusUnitDoc[]>([]);
  const [assignments, setAssignments] = useState<AssignmentDoc[]>([]);
  const [exams, setExams] = useState<ExamDoc[]>([]);
  const [timetable, setTimetable] = useState<
    Array<{ day: string; slots: Array<{ startTime: string; endTime: string; subjectCode: string; type: string }> }>
  >([]);

  // Forms
  const [assignTitle, setAssignTitle] = useState("");
  const [assignSubj, setAssignSubj] = useState("DBMS");
  const [assignDue, setAssignDue] = useState("");
  const [examTitle, setExamTitle] = useState("");
  const [examSubj, setExamSubj] = useState("DAA");
  const [examDate, setExamDate] = useState("");
  const [examType, setExamType] = useState("midterm");
  const [unitSubj, setUnitSubj] = useState("DAA");
  const [unitNum, setUnitNum] = useState(1);
  const [unitTitle, setUnitTitle] = useState("");
  const [unitTopicsText, setUnitTopicsText] = useState("");

  const loadAll = useCallback(async () => {
    const [sRes, uRes, aRes, eRes, setRes] = await Promise.all([
      fetch("/api/subjects"),
      fetch("/api/syllabus"),
      fetch("/api/assignments"),
      fetch("/api/exams"),
      fetch("/api/settings"),
    ]);
    if (sRes.ok) {
      const val = ((await sRes.json()) as { subjects: SubjectDoc[] }).subjects || [];
      setSubjects(val);
      setClientCache("college_subjects", val);
    }
    if (uRes.ok) {
      const val = ((await uRes.json()) as { units: SyllabusUnitDoc[] }).units || [];
      setUnits(val);
      setClientCache("college_units", val);
    }
    if (aRes.ok) {
      const val = ((await aRes.json()) as { assignments: AssignmentDoc[] }).assignments || [];
      setAssignments(val);
      setClientCache("college_assignments", val);
    }
    if (eRes.ok) {
      const val = ((await eRes.json()) as { exams: ExamDoc[] }).exams || [];
      setExams(val);
      setClientCache("college_exams", val);
    }
    if (setRes.ok) {
      const sj = (await setRes.json()) as {
        settings?: { examModeEnabled?: boolean; timetable?: typeof timetable };
      };
      setExamMode(Boolean(sj.settings?.examModeEnabled));
      setTimetable(sj.settings?.timetable || []);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const toggleExamMode = async () => {
    const next = !examMode;
    await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ examModeEnabled: next }),
    });
    setExamMode(next);
  };

  const addUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    const topics = unitTopicsText
      .split("\n")
      .map((t) => t.trim())
      .filter(Boolean)
      .map((title) => ({ title, subtopics: [], status: "not_started" }));
    await fetch("/api/syllabus", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subjectCode: unitSubj,
        unitNumber: Number(unitNum),
        title: unitTitle,
        topics,
      }),
    });
    setUnitTitle("");
    setUnitTopicsText("");
    loadAll();
  };

  const updateTopicStatus = async (
    unitId: string,
    topicIndex: number,
    status: "not_started" | "in_progress" | "completed" | "needs_revision"
  ) => {
    await fetch("/api/syllabus", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ unitId, topicIndex, status }),
    });
    loadAll();
  };

  const addAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch("/api/assignments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subjectCode: assignSubj,
        title: assignTitle,
        dueDate: assignDue || undefined,
      }),
    });
    setAssignTitle("");
    loadAll();
  };

  const updateAssignmentStatus = async (id: string, status: string) => {
    await fetch(`/api/assignments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    loadAll();
  };

  const addExam = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch("/api/exams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subjectCode: examSubj,
        title: examTitle,
        examDate,
        examType,
      }),
    });
    setExamTitle("");
    loadAll();
  };

  const saveTimetable = async () => {
    await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timetable }),
    });
    loadAll();
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">College Hub — Div 4CSE4</h1>
            <p className="text-xs text-[var(--text-muted)]">
              7:30 AM – 2:10 PM • Subjects, unit-wise syllabus, assignments, exams &amp; Exam Mode.
            </p>
          </div>
          <Button
            variant={examMode ? "danger" : "secondary"}
            size="sm"
            onClick={toggleExamMode}
          >
            <AlertCircle className="h-4 w-4" />
            {examMode ? "Exam Mode: ON (Click to Restore Normal)" : "Enable Exam Mode"}
          </Button>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: "subjects", label: "Subjects & Syllabus", icon: BookOpen },
            { id: "assignments", label: "Assignments", icon: CheckSquare },
            { id: "exams", label: "Exams", icon: GraduationCap },
            { id: "timetable", label: "Timetable", icon: Calendar },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium ${
                  tab === t.id
                    ? "bg-[var(--accent)] text-white"
                    : "border bg-[var(--surface)] text-[var(--text-secondary)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        {tab === "subjects" && (
          <div className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {subjects.map((s) => (
                <Card key={s._id} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Badge variant="accent">{s.code}</Badge>
                    <span className="text-[11px] text-[var(--text-muted)]">{s.credits} cr</span>
                  </div>
                  <p className="text-sm font-semibold">{s.name}</p>
                </Card>
              ))}
            </div>

            <Card className="space-y-3">
              <h2 className="text-sm font-semibold">Add Syllabus Unit (or upload Syllabus PDF in Drop Zone)</h2>
              <form onSubmit={addUnit} className="grid gap-3 md:grid-cols-4">
                <select
                  value={unitSubj}
                  onChange={(e) => setUnitSubj(e.target.value)}
                  className="rounded-xl border bg-[var(--surface)] px-3 py-2 text-sm"
                >
                  {subjects.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={unitNum}
                  onChange={(e) => setUnitNum(Number(e.target.value))}
                  placeholder="Unit #"
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <input
                  value={unitTitle}
                  onChange={(e) => setUnitTitle(e.target.value)}
                  placeholder="Unit title (e.g. Divide & Conquer)"
                  required
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm md:col-span-2"
                />
                <textarea
                  rows={3}
                  value={unitTopicsText}
                  onChange={(e) => setUnitTopicsText(e.target.value)}
                  placeholder="One topic per line..."
                  className="rounded-xl border bg-transparent p-3 text-xs md:col-span-3"
                />
                <Button type="submit">
                  <Plus className="h-4 w-4" /> Save Unit
                </Button>
              </form>
            </Card>

            <div className="grid gap-4 md:grid-cols-2">
              {units.map((u) => (
                <Card key={u._id} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <Badge variant="accent">{u.subjectCode} • Unit {u.unitNumber}</Badge>
                      <h3 className="mt-1 text-sm font-semibold">{u.title}</h3>
                    </div>
                    <span className="text-xs font-bold">{u.completionPercent}%</span>
                  </div>
                  <ProgressBar value={u.completionPercent} />
                  <div className="space-y-1.5">
                    {u.topics.map((topic, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs">
                        <span className="truncate">{topic.title}</span>
                        <select
                          value={topic.status}
                          onChange={(e) =>
                            updateTopicStatus(
                              u._id,
                              idx,
                              e.target.value as "not_started" | "in_progress" | "completed" | "needs_revision"
                            )
                          }
                          className="rounded border bg-[var(--surface)] px-1.5 py-0.5 text-[11px]"
                        >
                          <option value="not_started">Not started</option>
                          <option value="in_progress">In progress</option>
                          <option value="completed">Completed</option>
                          <option value="needs_revision">Revise</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </Card>
              ))}
            </div>
          </div>
        )}

        {tab === "assignments" && (
          <div className="space-y-4">
            <Card>
              <form onSubmit={addAssignment} className="grid gap-3 md:grid-cols-4">
                <select
                  value={assignSubj}
                  onChange={(e) => setAssignSubj(e.target.value)}
                  className="rounded-xl border bg-[var(--surface)] px-3 py-2 text-sm"
                >
                  {subjects.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code}
                    </option>
                  ))}
                </select>
                <input
                  value={assignTitle}
                  onChange={(e) => setAssignTitle(e.target.value)}
                  placeholder="Assignment title"
                  required
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <input
                  type="date"
                  value={assignDue}
                  onChange={(e) => setAssignDue(e.target.value)}
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <Button type="submit">Add Assignment</Button>
              </form>
            </Card>
            <div className="space-y-2">
              {assignments.map((a) => (
                <Card key={a._id} className="flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="accent">{a.subjectCode}</Badge>
                      <span className="text-sm font-semibold">{a.title}</span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">Due: {a.dueDate || "Not set"}</p>
                  </div>
                  <select
                    value={a.status}
                    onChange={(e) => updateAssignmentStatus(a._id, e.target.value)}
                    className="rounded-xl border bg-[var(--surface)] px-3 py-1.5 text-xs"
                  >
                    <option value="pending">Pending</option>
                    <option value="in_progress">In Progress</option>
                    <option value="submitted">Submitted</option>
                  </select>
                </Card>
              ))}
            </div>
          </div>
        )}

        {tab === "exams" && (
          <div className="space-y-4">
            <Card>
              <form onSubmit={addExam} className="grid gap-3 md:grid-cols-5">
                <select
                  value={examSubj}
                  onChange={(e) => setExamSubj(e.target.value)}
                  className="rounded-xl border bg-[var(--surface)] px-3 py-2 text-sm"
                >
                  {subjects.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code}
                    </option>
                  ))}
                </select>
                <select
                  value={examType}
                  onChange={(e) => setExamType(e.target.value)}
                  className="rounded-xl border bg-[var(--surface)] px-3 py-2 text-sm"
                >
                  <option value="weekly">Weekly Test</option>
                  <option value="midterm">Midterm</option>
                  <option value="practical">Practical</option>
                  <option value="final">Final Exam</option>
                </select>
                <input
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                  placeholder="Exam title"
                  required
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <input
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  required
                  className="rounded-xl border bg-transparent px-3 py-2 text-sm"
                />
                <Button type="submit">Add Exam</Button>
              </form>
            </Card>
            <div className="grid gap-3 md:grid-cols-2">
              {exams.map((ex) => (
                <Card key={ex._id} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Badge variant="warning">{ex.subjectCode} • {ex.examType}</Badge>
                    <span className="text-xs font-mono">{ex.examDate}</span>
                  </div>
                  <p className="text-sm font-semibold">{ex.title}</p>
                </Card>
              ))}
            </div>
          </div>
        )}

        {tab === "timetable" && (
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Editable Weekly Timetable (4CSE4)</h2>
              <Button size="sm" onClick={saveTimetable}>Save Timetable</Button>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {timetable.map((dayObj, dIdx) => (
                <div key={dayObj.day} className="rounded-xl border p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider">{dayObj.day}</h3>
                    <button
                      type="button"
                      onClick={() => {
                        const copy = [...timetable];
                        copy[dIdx].slots.push({
                          startTime: "07:30",
                          endTime: "08:30",
                          subjectCode: "DAA",
                          type: "lecture",
                        });
                        setTimetable(copy);
                      }}
                      className="text-xs text-[var(--accent)]"
                    >
                      + Slot
                    </button>
                  </div>
                  {dayObj.slots.map((slot, sIdx) => (
                    <div key={sIdx} className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs">
                      <input
                        value={slot.startTime}
                        onChange={(e) => {
                          const copy = [...timetable];
                          copy[dIdx].slots[sIdx].startTime = e.target.value;
                          setTimetable(copy);
                        }}
                        className="rounded border bg-transparent px-1.5 py-1 font-mono"
                      />
                      <input
                        value={slot.endTime}
                        onChange={(e) => {
                          const copy = [...timetable];
                          copy[dIdx].slots[sIdx].endTime = e.target.value;
                          setTimetable(copy);
                        }}
                        className="rounded border bg-transparent px-1.5 py-1 font-mono"
                      />
                      <input
                        value={slot.subjectCode}
                        onChange={(e) => {
                          const copy = [...timetable];
                          copy[dIdx].slots[sIdx].subjectCode = e.target.value;
                          setTimetable(copy);
                        }}
                        className="rounded border bg-transparent px-1.5 py-1 font-semibold"
                      />
                      <select
                        value={slot.type}
                        onChange={(e) => {
                          const copy = [...timetable];
                          copy[dIdx].slots[sIdx].type = e.target.value;
                          setTimetable(copy);
                        }}
                        className="rounded border bg-[var(--surface)] px-1.5 py-1"
                      >
                        <option value="lecture">Lecture</option>
                        <option value="lab">Lab</option>
                        <option value="tutorial">Tutorial</option>
                        <option value="study">Deep Study</option>
                      </select>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
