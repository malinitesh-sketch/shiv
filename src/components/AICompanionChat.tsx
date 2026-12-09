"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Bot,
  Brain,
  CheckCircle2,
  History,
  MessageSquarePlus,
  Mic,
  MicOff,
  Pencil,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
  User,
  XCircle,
} from "lucide-react";
import { AIStatusWidget } from "@/components/AIStatusWidget";
import { Badge, Button, Card } from "@/components/ui";
import type { AIProviderPreference } from "@/lib/ai/types";
import { generateOperationId, runInstructionSmart } from "@/lib/offline/syncEngine";

export interface ChatToolInfo {
  actionLogId?: string;
  toolName?: string;
  status?: string;
  message?: string;
  requiresConfirmation?: boolean;
  undoable?: boolean;
  data?: unknown;
}

export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  providerUsed?: string;
  layerUsed?: string;
  modelUsed?: string;
  languageDetected?: string;
  streaming?: boolean;
  tool?: ChatToolInfo;
}

export interface ConversationSummary {
  id: string;
  title: string;
  language?: string;
  lastMessageAt?: string;
}

export interface MemoryItem {
  id: string;
  category: "preference" | "study_goal" | "schedule" | "instruction" | "context";
  key: string;
  content: string;
  source: "auto" | "manual";
  updatedAt?: string;
}

export interface AuditLogRow {
  _id: string;
  instruction: string;
  languageDetected: string;
  providerUsed: string;
  toolName: string;
  riskLevel: string;
  status: string;
  message: string;
  createdAt: string;
}

const LOCAL_CONV_KEY = "shiv_ai_local_conversations_v1";
const LOCAL_MEM_KEY = "shiv_ai_local_memories_v1";

const QUICK_PROMPTS = [
  "Plan tomorrow",
  "I have university from 9 AM to 2 PM. Keep two hours for DSA.",
  "Show my pending tasks",
  "Today I solved LeetCode problem 203",
  "Move unfinished tasks to tomorrow",
  "કાલે DAA નું revision રાખજે.",
  "Remind me at 7 PM to practice Stack in Java",
  "How is my study progress?",
];

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

function getPreferredVoiceLang(choice: string): string {
  if (choice === "gu") return "gu-IN";
  if (choice === "hi") return "hi-IN";
  return "en-IN";
}

export function AICompanionChat() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");
  const [statusFeedback, setStatusFeedback] = useState("");
  const [rightTab, setRightTab] = useState<"chat" | "memory" | "audit">("chat");
  const [showSidebarMobile, setShowSidebarMobile] = useState(false);

  // Voice input state
  const [voiceLang, setVoiceLang] = useState<"en" | "hi" | "gu">("en");
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Memory editor state
  const [newMemoryCategory, setNewMemoryCategory] = useState<MemoryItem["category"]>("preference");
  const [newMemoryContent, setNewMemoryContent] = useState("");
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editingMemoryText, setEditingMemoryText] = useState("");

  const scrollAnchorRef = useRef<HTMLDivElement | null>(null);

  const scrollToBottom = useCallback(() => {
    scrollAnchorRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  const loadLocalFallbacks = useCallback(() => {
    try {
      const rawConvs = localStorage.getItem(LOCAL_CONV_KEY);
      if (rawConvs) {
        const parsed = JSON.parse(rawConvs) as {
          conversations?: ConversationSummary[];
          messagesByConv?: Record<string, ChatMessageItem[]>;
        };
        if (parsed.conversations && parsed.conversations.length > 0) {
          setConversations(parsed.conversations);
          const firstId = parsed.conversations[0].id;
          setActiveConvId(firstId);
          setMessages(parsed.messagesByConv?.[firstId] || []);
        }
      }
      const rawMems = localStorage.getItem(LOCAL_MEM_KEY);
      if (rawMems) {
        setMemories(JSON.parse(rawMems) as MemoryItem[]);
      }
    } catch {
      // ignore local storage parse errors
    }
  }, []);

  const saveLocalConversationSnapshot = useCallback(
    (convList: ConversationSummary[], convId: string, convMessages: ChatMessageItem[]) => {
      try {
        const raw = localStorage.getItem(LOCAL_CONV_KEY);
        const existing = raw
          ? (JSON.parse(raw) as {
              conversations?: ConversationSummary[];
              messagesByConv?: Record<string, ChatMessageItem[]>;
            })
          : {};
        const messagesByConv = { ...(existing.messagesByConv || {}), [convId]: convMessages.slice(-60) };
        localStorage.setItem(
          LOCAL_CONV_KEY,
          JSON.stringify({
            conversations: convList.slice(0, 30),
            messagesByConv,
          })
        );
      } catch {
        // ignore quota errors
      }
    },
    []
  );

  const loadInitialData = useCallback(async () => {
    try {
      const [convRes, memRes, logRes] = await Promise.all([
        fetch("/api/ai/conversations", { cache: "no-store" }),
        fetch("/api/ai/memory", { cache: "no-store" }),
        fetch("/api/ai/agent", { cache: "no-store" }),
      ]);

      let isOffline = false;
      if (convRes.ok) {
        const convJson = (await convRes.json()) as {
          offlineMode?: boolean;
          conversations?: ConversationSummary[];
        };
        if (convJson.offlineMode) {
          isOffline = true;
          loadLocalFallbacks();
        } else {
          const list = convJson.conversations || [];
          setConversations(list);
          if (list.length > 0 && !activeConvId) {
            setActiveConvId(list[0].id);
            const msgRes = await fetch(`/api/ai/conversations?conversationId=${encodeURIComponent(list[0].id)}`, {
              cache: "no-store",
            });
            if (msgRes.ok) {
              const msgJson = (await msgRes.json()) as { messages?: ChatMessageItem[] };
              setMessages(msgJson.messages || []);
            }
          }
        }
      } else {
        isOffline = true;
        loadLocalFallbacks();
      }

      if (memRes.ok) {
        const memJson = (await memRes.json()) as { offlineMode?: boolean; memories?: MemoryItem[] };
        if (!memJson.offlineMode && memJson.memories) {
          setMemories(memJson.memories);
          localStorage.setItem(LOCAL_MEM_KEY, JSON.stringify(memJson.memories));
        }
      }

      if (logRes.ok) {
        const logJson = (await logRes.json()) as { logs?: AuditLogRow[] };
        setAuditLogs(logJson.logs || []);
      }

      setOfflineMode(isOffline);
    } catch {
      setOfflineMode(true);
      loadLocalFallbacks();
    }
  }, [activeConvId, loadLocalFallbacks]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const selectConversation = async (convId: string) => {
    setActiveConvId(convId);
    setShowSidebarMobile(false);
    setErrorBanner("");
    if (offlineMode) {
      try {
        const raw = localStorage.getItem(LOCAL_CONV_KEY);
        const parsed = raw ? (JSON.parse(raw) as { messagesByConv?: Record<string, ChatMessageItem[]> }) : {};
        setMessages(parsed.messagesByConv?.[convId] || []);
      } catch {
        setMessages([]);
      }
      return;
    }

    try {
      const res = await fetch(`/api/ai/conversations?conversationId=${encodeURIComponent(convId)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as { messages?: ChatMessageItem[] };
        setMessages(json.messages || []);
      }
    } catch {
      setErrorBanner("Could not load conversation messages.");
    }
  };

  const handleNewConversation = async () => {
    setErrorBanner("");
    setMessages([]);
    setRightTab("chat");
    setShowSidebarMobile(false);
    const localId = `local_conv_${Date.now().toString(36)}`;
    if (offlineMode || (typeof navigator !== "undefined" && !navigator.onLine)) {
      const nextList = [{ id: localId, title: "New Study Chat", lastMessageAt: new Date().toISOString() }, ...conversations];
      setConversations(nextList);
      setActiveConvId(localId);
      saveLocalConversationSnapshot(nextList, localId, []);
      return;
    }

    try {
      const res = await fetch("/api/ai/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "New Study Chat" }),
      });
      if (res.ok) {
        const json = (await res.json()) as { conversation?: ConversationSummary };
        if (json.conversation) {
          setConversations((prev) => [json.conversation!, ...prev]);
          setActiveConvId(json.conversation.id);
          return;
        }
      }
    } catch {
      // fallback local
    }
    setActiveConvId(localId);
  };

  const handleDeleteConversation = async (convId: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== convId));
    if (activeConvId === convId) {
      setActiveConvId(null);
      setMessages([]);
    }
    if (!offlineMode) {
      await fetch(`/api/ai/conversations?id=${encodeURIComponent(convId)}`, { method: "DELETE" }).catch(() => null);
    }
  };

  const handleConfirmOrCancel = async (actionLogId: string, approve: boolean) => {
    try {
      const res = await fetch("/api/ai/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionLogId, approve }),
      });
      const json = (await res.json()) as { result?: { status: string; message: string; undoable?: boolean } };
      if (json.result) {
        setStatusFeedback(json.result.message);
        setMessages((prev) =>
          prev.map((m) =>
            m.tool?.actionLogId === actionLogId
              ? {
                  ...m,
                  tool: {
                    ...m.tool,
                    status: json.result!.status,
                    message: json.result!.message,
                    requiresConfirmation: false,
                    undoable: Boolean(json.result!.undoable),
                  },
                }
              : m
          )
        );
        const logRes = await fetch("/api/ai/agent", { cache: "no-store" });
        if (logRes.ok) {
          const logJson = (await logRes.json()) as { logs?: AuditLogRow[] };
          setAuditLogs(logJson.logs || []);
        }
      }
    } catch {
      setErrorBanner("Failed to process confirmation.");
    }
  };

  const handleUndo = async (actionLogId: string) => {
    try {
      const res = await fetch("/api/ai/undo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionLogId }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string };
      setStatusFeedback(json.message || "Action undone.");
      if (json.ok) {
        setMessages((prev) =>
          prev.map((m) =>
            m.tool?.actionLogId === actionLogId
              ? {
                  ...m,
                  tool: {
                    ...m.tool,
                    status: "undone",
                    undoable: false,
                    message: json.message || "Undone.",
                  },
                }
              : m
          )
        );
      }
      const logRes = await fetch("/api/ai/agent", { cache: "no-store" });
      if (logRes.ok) {
        const logJson = (await logRes.json()) as { logs?: AuditLogRow[] };
        setAuditLogs(logJson.logs || []);
      }
    } catch {
      setErrorBanner("Failed to undo action.");
    }
  };

  const toggleVoiceInput = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorBanner("Voice input is not supported in this browser.");
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = getPreferredVoiceLang(voiceLang);
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || "";
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      recognition.onerror = () => {
        setListening(false);
        setErrorBanner("Voice capture interrupted or microphone permission denied.");
      };
      recognition.onend = () => {
        setListening(false);
      };
      recognitionRef.current = recognition;
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      setErrorBanner("Could not start microphone voice recognition.");
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;

    setErrorBanner("");
    setStatusFeedback("");
    if (!textOverride) setInput("");
    setSending(true);
    setRightTab("chat");

    const nowIso = new Date().toISOString();
    const userMsgId = `u_${Date.now()}`;
    const assistantMsgId = `a_${Date.now() + 1}`;
    const operationId = generateOperationId();

    const userMsg: ChatMessageItem = {
      id: userMsgId,
      role: "user",
      content,
      createdAt: nowIso,
    };

    const placeholderAssistant: ChatMessageItem = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      createdAt: nowIso,
      streaming: true,
    };

    const nextHistory = [...messages, userMsg];
    setMessages([...nextHistory, placeholderAssistant]);

    const pref = (localStorage.getItem("shiv_ai_pref") || "auto") as AIProviderPreference;
    const isNavigatorOffline = typeof navigator !== "undefined" && !navigator.onLine;

    if (isNavigatorOffline) {
      // Full browser offline path -> IndexedDB queue + Layer 1
      const smart = await runInstructionSmart(content, { preference: pref, isOnline: false });
      const finalAssistant: ChatMessageItem = {
        id: assistantMsgId,
        role: "assistant",
        content: smart.message,
        createdAt: new Date().toISOString(),
        providerUsed: "OfflineRuleEngine",
        layerUsed: "layer1",
        streaming: false,
        tool: smart.intent
          ? {
              toolName: smart.intent.toolName,
              status: "queued_offline",
              message: smart.message,
            }
          : undefined,
      };
      const updated = [...nextHistory, finalAssistant];
      setMessages(updated);
      const cid = activeConvId || `local_conv_${Date.now().toString(36)}`;
      const convList =
        conversations.some((c) => c.id === cid)
          ? conversations
          : [{ id: cid, title: content.slice(0, 48), lastMessageAt: nowIso }, ...conversations];
      setActiveConvId(cid);
      setConversations(convList);
      saveLocalConversationSnapshot(convList, cid, updated);
      setOfflineMode(true);
      setSending(false);
      return;
    }

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: content,
          conversationId: activeConvId || undefined,
          preference: pref,
          operationId,
          stream: true,
          clientMemories: memories.slice(0, 12),
          clientHistory: nextHistory.slice(-10).map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (!res.ok || !res.body) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Chat request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let resolvedConvId = activeConvId || "";
      let streamedText = "";
      let toolInfo: ChatToolInfo | undefined;
      let metaInfo: {
        providerUsed?: string;
        layerUsed?: string;
        modelUsed?: string;
        languageDetected?: string;
        offlineMode?: boolean;
      } = {};

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() || "";

        for (const chunk of chunks) {
          const line = chunk.trim();
          if (!line.startsWith("data:")) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;

          try {
            const ev = JSON.parse(jsonStr) as {
              type: string;
              conversationId?: string;
              languageDetected?: string;
              providerUsed?: string;
              layerUsed?: string;
              modelUsed?: string;
              offlineMode?: boolean;
              delta?: string;
              fullText?: string;
              savedMemories?: MemoryItem[];
              execution?: {
                actionLogId: string;
                toolName: string;
                status: string;
                message: string;
                requiresConfirmation: boolean;
                undoable: boolean;
                data?: unknown;
              };
              error?: string;
            };

            if (ev.type === "meta") {
              if (ev.conversationId) resolvedConvId = ev.conversationId;
              metaInfo = {
                providerUsed: ev.providerUsed,
                layerUsed: ev.layerUsed,
                modelUsed: ev.modelUsed,
                languageDetected: ev.languageDetected,
                offlineMode: ev.offlineMode,
              };
              if (ev.offlineMode !== undefined) setOfflineMode(ev.offlineMode);
            } else if (ev.type === "memory" && ev.savedMemories) {
              setMemories((prev) => {
                const map = new Map(prev.map((m) => [m.key, m]));
                for (const sm of ev.savedMemories!) map.set(sm.key, sm);
                const merged = Array.from(map.values());
                localStorage.setItem(LOCAL_MEM_KEY, JSON.stringify(merged));
                return merged;
              });
            } else if (ev.type === "tool" && ev.execution) {
              toolInfo = {
                actionLogId: ev.execution.actionLogId,
                toolName: ev.execution.toolName,
                status: ev.execution.status,
                message: ev.execution.message,
                requiresConfirmation: ev.execution.requiresConfirmation,
                undoable: ev.execution.undoable,
                data: ev.execution.data,
              };
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, tool: toolInfo } : m))
              );
            } else if (ev.type === "token" && ev.delta) {
              streamedText += ev.delta;
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, content: streamedText } : m))
              );
            } else if (ev.type === "done") {
              if (ev.conversationId) resolvedConvId = ev.conversationId;
              const finalAssistant: ChatMessageItem = {
                id: assistantMsgId,
                role: "assistant",
                content: ev.fullText || streamedText,
                createdAt: new Date().toISOString(),
                providerUsed: ev.providerUsed || metaInfo.providerUsed,
                layerUsed: ev.layerUsed || metaInfo.layerUsed,
                modelUsed: metaInfo.modelUsed,
                languageDetected: metaInfo.languageDetected,
                streaming: false,
                tool: toolInfo,
              };
              const finalList = [...nextHistory, finalAssistant];
              setMessages(finalList);

              if (resolvedConvId) {
                setActiveConvId(resolvedConvId);
                setConversations((prev) => {
                  const exists = prev.some((c) => c.id === resolvedConvId);
                  const updatedConvs = exists
                    ? prev.map((c) =>
                        c.id === resolvedConvId ? { ...c, lastMessageAt: new Date().toISOString() } : c
                      )
                    : [
                        {
                          id: resolvedConvId,
                          title: content.slice(0, 48),
                          language: metaInfo.languageDetected,
                          lastMessageAt: new Date().toISOString(),
                        },
                        ...prev,
                      ];
                  saveLocalConversationSnapshot(updatedConvs, resolvedConvId, finalList);
                  return updatedConvs;
                });
              }
            } else if (ev.type === "error") {
              setErrorBanner(ev.error || "AI response error");
            }
          } catch {
            // ignore malformed event
          }
        }
      }

      // If stream executed a tool while DB was unavailable, also queue via runInstructionSmart for sync
      if (metaInfo.offlineMode && toolInfo) {
        await runInstructionSmart(content, { preference: "offline", isOnline: false });
      } else if (!metaInfo.offlineMode && toolInfo) {
        const logRes = await fetch("/api/ai/agent", { cache: "no-store" });
        if (logRes.ok) {
          const logJson = (await logRes.json()) as { logs?: AuditLogRow[] };
          setAuditLogs(logJson.logs || []);
        }
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to send message.");
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                content: "Sorry, I hit a connection issue while responding. Please try again or switch to Offline mode.",
                streaming: false,
              }
            : m
        )
      );
    } finally {
      setSending(false);
    }
  };

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newMemoryContent.trim();
    if (!clean) return;
    setErrorBanner("");

    try {
      const res = await fetch("/api/ai/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: newMemoryCategory, content: clean }),
      });
      const json = (await res.json()) as { memory?: MemoryItem; error?: string };
      if (!res.ok) {
        setErrorBanner(json.error || "Could not save memory");
        return;
      }
      if (json.memory) {
        setMemories((prev) => {
          const next = [json.memory!, ...prev];
          localStorage.setItem(LOCAL_MEM_KEY, JSON.stringify(next));
          return next;
        });
        setNewMemoryContent("");
        setStatusFeedback("Saved preference/goal to SHIV Memory.");
      }
    } catch {
      setErrorBanner("Failed to save memory.");
    }
  };

  const handleSaveMemoryEdit = async (id: string) => {
    const clean = editingMemoryText.trim();
    if (!clean) return;
    try {
      const res = await fetch("/api/ai/memory", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, content: clean }),
      });
      const json = (await res.json()) as { memory?: MemoryItem; error?: string };
      if (!res.ok) {
        setErrorBanner(json.error || "Could not update memory.");
        return;
      }
      setMemories((prev) => {
        const next = prev.map((m) => (m.id === id ? { ...m, content: clean } : m));
        localStorage.setItem(LOCAL_MEM_KEY, JSON.stringify(next));
        return next;
      });
      setEditingMemoryId(null);
      setEditingMemoryText("");
    } catch {
      setErrorBanner("Failed to update memory.");
    }
  };

  const handleDeleteMemory = async (id: string) => {
    setMemories((prev) => {
      const next = prev.filter((m) => m.id !== id);
      localStorage.setItem(LOCAL_MEM_KEY, JSON.stringify(next));
      return next;
    });
    if (!offlineMode) {
      await fetch(`/api/ai/memory?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-indigo-500" /> SHIV Personal AI Companion
          </h1>
          <p className="text-sm text-[var(--muted)]">
            Natural chat + autonomous task, planner & progress tools in English, ગુજરાતી, and Hinglish.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={rightTab === "chat" ? "primary" : "secondary"}
            onClick={() => setRightTab("chat")}
          >
            <Bot className="w-4 h-4 mr-1" /> Chat
          </Button>
          <Button
            size="sm"
            variant={rightTab === "memory" ? "primary" : "secondary"}
            onClick={() => setRightTab("memory")}
          >
            <Brain className="w-4 h-4 mr-1" /> Memory ({memories.length})
          </Button>
          <Button
            size="sm"
            variant={rightTab === "audit" ? "primary" : "secondary"}
            onClick={() => setRightTab("audit")}
          >
            <ShieldCheck className="w-4 h-4 mr-1" /> Audit ({auditLogs.length})
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="md:hidden"
            onClick={() => setShowSidebarMobile((s) => !s)}
          >
            <History className="w-4 h-4 mr-1" /> History
          </Button>
        </div>
      </div>

      <AIStatusWidget onSyncComplete={loadInitialData} />

      {errorBanner && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-600 dark:text-rose-400">
          {errorBanner}
        </div>
      )}
      {statusFeedback && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-700 dark:text-emerald-300">
          {statusFeedback}
        </div>
      )}

      {rightTab === "chat" && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* Conversation History Sidebar */}
          <aside
            className={`md:col-span-3 space-y-2 ${
              showSidebarMobile ? "block" : "hidden md:block"
            }`}
          >
            <Card className="p-3 space-y-3">
              <Button className="w-full" size="sm" onClick={handleNewConversation}>
                <MessageSquarePlus className="w-4 h-4 mr-1.5" /> New Conversation
              </Button>
              <div className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)] px-1">
                Recent Chats
              </div>
              <div className="space-y-1 max-h-[380px] overflow-y-auto pr-1">
                {conversations.length === 0 && (
                  <p className="text-xs text-[var(--muted)] px-1 py-2">
                    Start chatting to save conversation history.
                  </p>
                )}
                {conversations.map((conv) => (
                  <div
                    key={conv.id}
                    className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-xs cursor-pointer transition ${
                      activeConvId === conv.id
                        ? "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-medium"
                        : "hover:bg-black/5 dark:hover:bg-white/5"
                    }`}
                    onClick={() => selectConversation(conv.id)}
                  >
                    <span className="truncate flex-1">{conv.title || "Study Chat"}</span>
                    <button
                      type="button"
                      aria-label="Delete conversation"
                      className="opacity-60 hover:opacity-100 text-rose-500 p-0.5"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteConversation(conv.id);
                      }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </Card>
          </aside>

          {/* Main Messaging Canvas */}
          <div className="md:col-span-9 flex flex-col">
            <Card className="flex flex-col h-[540px] sm:h-[600px] p-0 overflow-hidden">
              {/* Quick Chips Bar */}
              <div className="border-b border-[var(--border)] px-3 py-2 flex items-center gap-1.5 overflow-x-auto bg-black/[0.02] dark:bg-white/[0.02]">
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp}
                    type="button"
                    disabled={sending}
                    onClick={() => sendMessage(qp)}
                    className="shrink-0 text-[11px] rounded-full border border-[var(--border)] px-2.5 py-1 hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition"
                  >
                    {qp}
                  </button>
                ))}
              </div>

              {/* Message Feed */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.length === 0 && (
                  <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3 py-8">
                    <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center">
                      <Bot className="w-6 h-6" />
                    </div>
                    <h2 className="font-semibold text-base">Hey Shiv, how can we crush today&apos;s goals?</h2>
                    <p className="text-xs text-[var(--muted)] leading-relaxed">
                      Talk to me naturally in English, Gujarati, or Hinglish. I can plan your tomorrow around
                      college hours, create/update/complete tasks, check conflicts, log LeetCode progress, and
                      remember your study preferences.
                    </p>
                  </div>
                )}

                {messages.map((m) => {
                  const isUser = m.role === "user";
                  return (
                    <div
                      key={m.id}
                      className={`flex items-start gap-2.5 ${isUser ? "flex-row-reverse" : "flex-row"}`}
                    >
                      <div
                        className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${
                          isUser
                            ? "bg-indigo-600 text-white"
                            : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
                        }`}
                      >
                        {isUser ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                      </div>

                      <div className={`max-w-[85%] sm:max-w-[78%] space-y-1.5 ${isUser ? "items-end" : "items-start"}`}>
                        <div
                          className={`rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                            isUser
                              ? "bg-indigo-600 text-white rounded-tr-sm"
                              : "bg-black/[0.04] dark:bg-white/[0.06] border border-[var(--border)] rounded-tl-sm"
                          }`}
                        >
                          {m.content || (m.streaming ? "Thinking..." : "")}
                          {m.streaming && (
                            <span className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-indigo-500 animate-pulse" />
                          )}
                        </div>

                        {/* Inline Autonomous Tool Action Box */}
                        {m.tool && (
                          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 px-3 py-2 text-xs space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                                Tool: {m.tool.toolName}
                              </span>
                              <Badge
                                variant={
                                  m.tool.status === "executed"
                                    ? "success"
                                    : m.tool.status === "pending_confirmation"
                                      ? "warning"
                                      : m.tool.status === "failed"
                                        ? "danger"
                                        : "default"
                                }
                              >
                                {m.tool.status}
                              </Badge>
                            </div>
                            {m.tool.message && <p className="text-[var(--muted)]">{m.tool.message}</p>}
                            <div className="flex flex-wrap gap-2">
                              {m.tool.requiresConfirmation && m.tool.actionLogId && (
                                <>
                                  <Button
                                    size="sm"
                                    onClick={() => handleConfirmOrCancel(m.tool!.actionLogId!, true)}
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Confirm
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    onClick={() => handleConfirmOrCancel(m.tool!.actionLogId!, false)}
                                  >
                                    <XCircle className="w-3.5 h-3.5 mr-1" /> Cancel
                                  </Button>
                                </>
                              )}
                              {m.tool.undoable && m.tool.actionLogId && m.tool.status === "executed" && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => handleUndo(m.tool!.actionLogId!)}
                                >
                                  <Undo2 className="w-3.5 h-3.5 mr-1" /> Undo
                                </Button>
                              )}
                            </div>
                          </div>
                        )}

                        <div
                          className={`flex flex-wrap items-center gap-2 text-[10px] text-[var(--muted)] px-1 ${
                            isUser ? "justify-end" : "justify-start"
                          }`}
                        >
                          <span>
                            {new Date(m.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                          {!isUser && m.providerUsed && <span>• {m.providerUsed}</span>}
                          {!isUser && m.layerUsed && <span>({m.layerUsed})</span>}
                          {!isUser && m.languageDetected && <span>• {m.languageDetected}</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={scrollAnchorRef} />
              </div>

              {/* Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage();
                }}
                className="border-t border-[var(--border)] p-3 flex items-center gap-2 bg-[var(--card)]"
              >
                <select
                  aria-label="Voice language"
                  className="w-20 rounded-xl border bg-[var(--surface-elevated)] px-2 py-2 text-xs text-[var(--text-primary)] outline-none"
                  value={voiceLang}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setVoiceLang(e.target.value as "en" | "hi" | "gu")
                  }
                >
                  <option value="en">EN</option>
                  <option value="hi">HI</option>
                  <option value="gu">GU</option>
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant={listening ? "danger" : "secondary"}
                  onClick={toggleVoiceInput}
                  title="Voice input"
                >
                  {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </Button>
                <input
                  className="flex-1 rounded-xl border bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  value={input}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setInput(e.target.value)}
                  placeholder="Ask SHIV anything or give a task command..."
                  disabled={sending}
                />
                <Button type="submit" disabled={sending || !input.trim()}>
                  <Send className="w-4 h-4 mr-1" /> {sending ? "..." : "Send"}
                </Button>
              </form>
            </Card>
          </div>
        </div>
      )}

      {rightTab === "memory" && (
        <div className="space-y-4">
          <Card>
            <h2 className="font-semibold text-base mb-1 flex items-center gap-2">
              <Brain className="w-4 h-4 text-indigo-500" /> Persistent Conversational Memory
            </h2>
            <p className="text-xs text-[var(--muted)] mb-3">
              SHIV automatically remembers your study goals, university timings, and preferences — and you can
              inspect, add, edit, or delete them anytime. Secrets/passwords are never stored.
            </p>
            <form onSubmit={handleAddMemory} className="flex flex-col sm:flex-row gap-2">
              <select
                className="sm:w-40 rounded-xl border bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none"
                value={newMemoryCategory}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                  setNewMemoryCategory(e.target.value as MemoryItem["category"])
                }
              >
                <option value="preference">Preference</option>
                <option value="study_goal">Study Goal</option>
                <option value="schedule">Schedule</option>
                <option value="instruction">Instruction</option>
                <option value="context">Context</option>
              </select>
              <input
                className="flex-1 rounded-xl border bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                value={newMemoryContent}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewMemoryContent(e.target.value)}
                placeholder='e.g. "I prefer solving 2 Java DSA problems every evening after 6 PM"'
              />
              <Button type="submit">
                <Plus className="w-4 h-4 mr-1" /> Save
              </Button>
            </form>
          </Card>

          <Card>
            {memories.length === 0 ? (
              <p className="text-sm text-[var(--muted)] py-4 text-center">
                No memories stored yet. Chat with SHIV or add a preference above.
              </p>
            ) : (
              <div className="space-y-2.5">
                {memories.map((mem) => (
                  <div
                    key={mem.id}
                    className="rounded-xl border border-[var(--border)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge variant="accent">{mem.category}</Badge>
                        <Badge>{mem.source}</Badge>
                      </div>
                      {editingMemoryId === mem.id ? (
                        <div className="flex gap-2 mt-1">
                          <input
                            className="flex-1 rounded-xl border bg-[var(--surface-elevated)] px-3 py-1.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                            value={editingMemoryText}
                            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditingMemoryText(e.target.value)}
                          />
                          <Button size="sm" onClick={() => handleSaveMemoryEdit(mem.id)}>
                            Save
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditingMemoryId(null);
                              setEditingMemoryText("");
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <p className="text-sm">{mem.content}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingMemoryId(mem.id);
                          setEditingMemoryText(mem.content);
                        }}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDeleteMemory(mem.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {rightTab === "audit" && (
        <Card>
          <h2 className="font-semibold text-base mb-3 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-500" /> AI Action Audit Log (Validated &amp; Undoable)
          </h2>
          {auditLogs.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">
              No server audit logs loaded yet (run a command while online to see MongoDB logs).
            </p>
          ) : (
            <div className="space-y-2.5">
              {auditLogs.map((log) => (
                <div
                  key={log._id}
                  className="rounded-xl border border-[var(--border)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="accent">{log.toolName}</Badge>
                      <Badge>{log.languageDetected}</Badge>
                      <Badge>{log.providerUsed}</Badge>
                      <Badge
                        variant={
                          log.status === "executed"
                            ? "success"
                            : log.status === "pending_confirmation"
                              ? "warning"
                              : log.status === "undone"
                                ? "default"
                                : "danger"
                        }
                      >
                        {log.status}
                      </Badge>
                    </div>
                    <p className="text-sm font-medium mt-1">&ldquo;{log.instruction}&rdquo;</p>
                    <p className="text-xs text-[var(--muted)]">{log.message}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {log.status === "pending_confirmation" && (
                      <>
                        <Button size="sm" onClick={() => handleConfirmOrCancel(log._id, true)}>
                          Confirm
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => handleConfirmOrCancel(log._id, false)}>
                          Cancel
                        </Button>
                      </>
                    )}
                    {log.status === "executed" && (
                      <Button size="sm" variant="secondary" onClick={() => handleUndo(log._id)}>
                        <Undo2 className="w-3.5 h-3.5 mr-1" /> Undo
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
