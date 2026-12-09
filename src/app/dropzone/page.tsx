"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Check, FileText, Trash2, UploadCloud } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card } from "@/components/ui";
import { getClientCache, setClientCache } from "@/lib/client/dataCache";

interface DropItem {
  _id: string;
  inputType: string;
  rawContent: string;
  fileMeta?: { name: string; mimeType: string; size: number; previewDataUrl?: string };
  classification: string;
  confidence: number;
  summary: string;
  extractedData: Record<string, unknown>;
  missingInfo: string[];
  status: "needs_review" | "applied" | "dismissed";
  createdAt: string;
}

const CLASSIFICATIONS = [
  "Completed Work",
  "New Task",
  "Learning Gap",
  "Revision Requirement",
  "Assignment",
  "Project Idea",
  "Reference Material",
  "LeetCode Progress",
  "CodeChef Progress",
  "General Note",
];

export default function DropZonePage() {
  const [items, setItems] = useState<DropItem[]>(() => getClientCache<DropItem[]>("dropzone_items") || []);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [autoApply, setAutoApply] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [edits, setEdits] = useState<
    Record<string, { classification?: string; subjectCode?: string; dueDate?: string; status?: string }>
  >({});

  const loadItems = useCallback(async () => {
    try {
      const res = await fetch("/api/dropzone", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { items: DropItem[] };
        const list = json.items || [];
        setItems(list);
        setClientCache("dropzone_items", list);
      }
    } catch {
      // keep cached view
    }
  }, []);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() && !file) return;
    setBusy(true);
    setFeedback(null);

    const form = new FormData();
    form.append("text", text);
    form.append("autoApply", String(autoApply));
    if (file) form.append("file", file);

    const res = await fetch("/api/dropzone", { method: "POST", body: form });
    const json = (await res.json()) as {
      item?: DropItem;
      appliedResult?: { message: string } | null;
      error?: string;
    };
    if (res.ok && json.item) {
      setFeedback(
        json.appliedResult?.message ||
          `Analyzed as "${json.item.classification}" (${Math.round(json.item.confidence * 100)}%). Review below before applying.`
      );
      setText("");
      setFile(null);
      await loadItems();
    } else {
      setFeedback(json.error || "Drop failed");
    }
    setBusy(false);
  };

  const applyItem = async (id: string) => {
    setBusy(true);
    const res = await fetch(`/api/dropzone/${id}/apply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(edits[id] || {}),
    });
    const json = (await res.json()) as { message?: string; error?: string };
    setFeedback(json.message || json.error || "Applied");
    await loadItems();
    setBusy(false);
  };

  const dismissItem = async (id: string) => {
    await fetch(`/api/dropzone/${id}`, { method: "DELETE" });
    loadItems();
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Universal AI Drop Zone</h1>
          <p className="text-xs text-[var(--text-muted)]">
            Drop text, assignment screenshots, syllabus PDFs, links, code snippets, or practice updates. Uncertain items pause for review.
          </p>
        </div>

        <Card className="space-y-4">
          <form onSubmit={handleSubmit} className="space-y-3">
            <textarea
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder='Examples: "LeetCode 203 solved." • "Linked List pointer concept is not clear." • "Today I completed five Stack questions." • Paste syllabus text, link, or code...'
              className="w-full rounded-xl border bg-transparent p-3 text-sm outline-none focus:border-[var(--accent)]"
            />
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border bg-[var(--surface-elevated)] px-3 py-2 text-xs font-medium">
                  <FileText className="h-4 w-4 text-[var(--accent)]" />
                  <span>{file ? file.name : "Attach Image / PDF / Code"}</span>
                  <input
                    type="file"
                    accept="image/*,.pdf,.txt,.md,.py,.java,.ts,.js,.cpp,.c,.json"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={autoApply}
                    onChange={(e) => setAutoApply(e.target.checked)}
                  />
                  Auto-apply high-confidence items
                </label>
              </div>
              <Button type="submit" disabled={busy}>
                <UploadCloud className="h-4 w-4" /> Analyze &amp; Drop
              </Button>
            </div>
          </form>

          {feedback && (
            <div className="rounded-xl bg-[var(--accent-soft)] px-4 py-2.5 text-xs font-medium text-[var(--accent)]">
              {feedback}
            </div>
          )}
        </Card>

        <div className="space-y-3">
          <h2 className="text-base font-semibold">Drop Queue &amp; Classification History</h2>
          {items.map((item) => {
            const override = edits[item._id] || {};
            return (
              <Card key={item._id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="accent">{item.classification}</Badge>
                    <Badge>{item.inputType}</Badge>
                    <Badge>{Math.round(item.confidence * 100)}% conf</Badge>
                    <Badge
                      variant={
                        item.status === "applied"
                          ? "success"
                          : item.status === "dismissed"
                            ? "default"
                            : "warning"
                      }
                    >
                      {item.status}
                    </Badge>
                  </div>
                  {item.fileMeta?.name && (
                    <span className="text-xs text-[var(--text-muted)]">{item.fileMeta.name}</span>
                  )}
                </div>

                <p className="text-sm font-medium">{item.summary}</p>
                {item.rawContent && (
                  <p className="max-h-24 overflow-y-auto rounded-xl bg-[var(--surface-elevated)] p-2.5 text-xs text-[var(--text-secondary)] whitespace-pre-wrap">
                    {item.rawContent}
                  </p>
                )}

                {item.fileMeta?.previewDataUrl && (
                  <img
                    src={item.fileMeta.previewDataUrl}
                    alt={item.fileMeta.name}
                    className="max-h-48 rounded-xl border object-contain"
                  />
                )}

                {item.missingInfo?.length > 0 && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-500">
                    Needs verification: {item.missingInfo.join(" • ")}
                  </div>
                )}

                {item.status === "needs_review" && (
                  <div className="flex flex-wrap items-end gap-2 pt-1">
                    <div>
                      <label className="block text-[10px] text-[var(--text-muted)]">Classification</label>
                      <select
                        value={override.classification || item.classification}
                        onChange={(e) =>
                          setEdits((p) => ({
                            ...p,
                            [item._id]: { ...override, classification: e.target.value },
                          }))
                        }
                        className="rounded-lg border bg-[var(--surface)] px-2.5 py-1.5 text-xs"
                      >
                        {CLASSIFICATIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-[var(--text-muted)]">Subject</label>
                      <input
                        placeholder="e.g. DBMS"
                        value={override.subjectCode ?? String(item.extractedData?.subjectCode || "")}
                        onChange={(e) =>
                          setEdits((p) => ({
                            ...p,
                            [item._id]: { ...override, subjectCode: e.target.value },
                          }))
                        }
                        className="w-24 rounded-lg border bg-transparent px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[var(--text-muted)]">Due Date</label>
                      <input
                        type="date"
                        value={override.dueDate ?? String(item.extractedData?.dueDate || "")}
                        onChange={(e) =>
                          setEdits((p) => ({
                            ...p,
                            [item._id]: { ...override, dueDate: e.target.value },
                          }))
                        }
                        className="rounded-lg border bg-transparent px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <Button size="sm" onClick={() => applyItem(item._id)} disabled={busy}>
                      <Check className="h-3.5 w-3.5" /> Apply
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => dismissItem(item._id)}>
                      <Trash2 className="h-3.5 w-3.5" /> Dismiss
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
