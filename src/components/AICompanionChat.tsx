"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Bot,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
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
import { getClientCache, setClientCache } from "@/lib/client/dataCache";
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
  "Aaje study karvanu man nathi",
  "Tomorrow add DSA task",
  "Plan tomorrow",
  "I have university from 9 AM to 2 PM. Keep two hours for DSA.",
  "Show my pending tasks",
  "Today I solved LeetCode problem 203",
  "Move unfinished tasks to tomorrow",
  "કાલે DAA નું revision રાખજે.",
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
  const [conversations, setConversations] = useState<ConversationSummary[]>(
    () => getClientCache<ConversationSummary[]>("ai_convs") || []
  );
  const [activeConvId, setActiveConvId] = useState<string | null>(
    () => getClientCache<string>("ai_active_conv") || null
  );
  const [messages, setMessages] = useState<ChatMessageItem[]>(() => {
    const cid = getClientCache<string>("ai_active_conv");
    return (cid && getClientCache<ChatMessageItem[]>(`ai_msgs_${cid}`)) || [];
  });
  const [memories, setMemories] = useState<MemoryItem[]>(
    () => getClientCache<MemoryItem[]>("ai_memories") || []
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>(
    () => getClientCache<AuditLogRow[]>("ai_audit_logs") || []
  );

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");
  const [statusFeedback, setStatusFeedback] = useState("");
  const [rightTab, setRightTab] = useState<"chat" | "memory" | "audit">("chat");
  const [showSidebarMobile, setShowSidebarMobile] = useState(false);
  const [showStatusMobile, setShowStatusMobile] = useState(false);

  // Voice input state
  const [voiceLang, setVoiceLang] = useState<"en" | "hi" | "gu">("en");
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Memory editor state
  const [newMemoryCategory, setNewMemoryCategory] = useState<MemoryItem["category"]>("preference");
  const [newMemoryContent, setNewMemoryContent] = useState("");
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editingMemoryText, setEditingMemoryText] = useState("");

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollAnchorRef = useRef<HTMLDivElement | null>(null);

  const scrollToBottom = useCallback(() => {
    scrollAnchorRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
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
          const firstId = activeConvId || parsed.conversations[0].id;
          setActiveConvId(firstId);
          setMessages(parsed.messagesByConv?.[firstId] || []);
        }
      }
      const rawMems = localStorage.getItem(LOCAL_MEM_KEY);
      if (rawMems) {
        setMemories(JSON.parse(rawMems) as MemoryItem[]);
      }
    } catch {
      // ignore local storage errors
    }
  }, [activeConvId]);

  const saveLocalConversationSnapshot = useCallback(
    (convList: ConversationSummary[], convId: string, convMessages: ChatMessageItem[]) => {
      setClientCache("ai_convs", convList);
      setClientCache("ai_active_conv", convId);
      setClientCache(`ai_msgs_${convId}`, convMessages.slice(-60));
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
          setClientCache("ai_convs", list);
          if (list.length > 0 && !activeConvId) {
            const firstId = list[0].id;
            setActiveConvId(firstId);
            setClientCache("ai_active_conv", firstId);
            const msgRes = await fetch(`/api/ai/conversations?conversationId=${encodeURIComponent(firstId)}`, {
              cache: "no-store",
            });
            if (msgRes.ok) {
              const msgJson = (await msgRes.json()) as { messages?: ChatMessageItem[] };
              const loadedMsgs = msgJson.messages || [];
              setMessages(loadedMsgs);
              setClientCache(`ai_msgs_${firstId}`, loadedMsgs);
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
          setClientCache("ai_memories", memJson.memories);
          localStorage.setItem(LOCAL_MEM_KEY, JSON.stringify(memJson.memories));
        }
      }

      if (logRes.ok) {
        const logJson = (await logRes.json()) as { logs?: AuditLogRow[] };
        const logs = logJson.logs || [];
        setAuditLogs(logs);
        setClientCache("ai_audit_logs", logs);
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
    setClientCache("ai_active_conv", convId);
    setShowSidebarMobile(false);
    setErrorBanner("");

    const cachedMsgs = getClientCache<ChatMessageItem[]>(`ai_msgs_${convId}`);
    if (cachedMsgs) {
      setMessages(cachedMsgs);
    }

    if (offlineMode) {
      try {
        const raw = localStorage.getItem(LOCAL_CONV_KEY);
        const parsed = raw ? (JSON.parse(raw) as { messagesByConv?: Record<string, ChatMessageItem[]> }) : {};
        setMessages(parsed.messagesByConv?.[convId] || []);
      } catch {
        if (!cachedMsgs) setMessages([]);
      }
      return;
    }

    try {
      const res = await fetch(`/api/ai/conversations?conversationId=${encodeURIComponent(convId)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as { messages?: ChatMessageItem[] };
        const loaded = json.messages || [];
        setMessages(loaded);
        setClientCache(`ai_msgs_${convId}`, loaded);
      }
    } catch {
      if (!cachedMsgs) setErrorBanner("Could not load conversation messages.");
    }
  };

  const handleNewConversation = async () => {
    setErrorBanner("");
    setMessages([]);
    setRightTab("chat");
    setShowSidebarMobile(false);
    const localId = `local_conv_${Date.now().toString(36)}`;
    if (offlineMode || (typeof navigator !== "undefined" && !navigator.onLine)) {
      const nextList = [
        { id: localId, title: "New Study Chat", lastMessageAt: new Date().toISOString() },
        ...conversations,
      ];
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
          setClientCache("ai_active_conv", json.conversation.id);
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
      await fetch(`/api/ai/conversations?id=${encodeURIComponent(convId)}`, { method: "DELETE" }).catch(
        () => null
      );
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
      const smart = await runInstructionSmart(content, { preference: pref, isOnline: false });
      const finalAssistant: ChatMessageItem = {
        id: assistantMsgId,
        role: "assistant",
        content: smart.message,
        createdAt: new Date().toISOString(),
        providerUsed: "OfflineRuleEngine",
        layerUsed: "layer1_offline",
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
      const convList = conversations.some((c) => c.id === cid)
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
                setClientCache("ai_memories", merged);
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
            // ignore malformed chunk
          }
        }
      }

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
                content:
                  "Sorry Nitesh, connection hit a snag while replying. Try again or switch to Offline mode!",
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
          setClientCache("ai_memories", next);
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
        setClientCache("ai_memories", next);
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
      setClientCache("ai_memories", next);
      localStorage.setItem(LOCAL_MEM_KEY, JSON.stringify(next));
      return next;
    });
    if (!offlineMode) {
      await fetch(`/api/ai/memory?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
    }
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-lg sm:text-2xl font-bold tracking-tight">
            <Sparkles className="h-5 w-5 sm:h-6 sm:w-6 shrink-0 text-[var(--accent)]" />
            <span className="truncate">SHIV AI Companion</span>
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Hey Nitesh — chat naturally in English, ગુજરાતી, or Hinglish.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <Button
            size="sm"
            variant={rightTab === "chat" ? "primary" : "secondary"}
            onClick={() => setRightTab("chat")}
          >
            <Bot className="h-3.5 w-3.5" /> Chat
          </Button>
          <Button
            size="sm"
            variant={rightTab === "memory" ? "primary" : "secondary"}
            onClick={() => setRightTab("memory")}
          >
            <Brain className="h-3.5 w-3.5" /> Memory ({memories.length})
          </Button>
          <Button
            size="sm"
            variant={rightTab === "audit" ? "primary" : "secondary"}
            onClick={() => setRightTab("audit")}
          >
            <ShieldCheck className="h-3.5 w-3.5" /> Audit ({auditLogs.length})
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="md:hidden"
            onClick={() => setShowSidebarMobile((s) => !s)}
          >
            <History className="h-3.5 w-3.5" /> Chats
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="md:hidden"
            onClick={() => setShowStatusMobile((s) => !s)}
          >
            {showStatusMobile ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />} AI Engine
          </Button>
        </div>
      </div>

      {/* Collapsible on mobile, always visible on desktop */}
      <div className={showStatusMobile ? "block" : "hidden md:block"}>
        <AIStatusWidget onSyncComplete={loadInitialData} />
      </div>

      {errorBanner && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs sm:text-sm text-rose-500">
          {errorBanner}
        </div>
      )}
      {statusFeedback && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs sm:text-sm text-emerald-500">
          {statusFeedback}
        </div>
      )}

      {rightTab === "chat" && (
        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-12">
          {/* Conversation History Sidebar */}
          <aside className={`md:col-span-3 space-y-2 ${showSidebarMobile ? "block" : "hidden md:block"}`}>
            <Card className="space-y-3 p-3">
              <Button className="w-full" size="sm" onClick={handleNewConversation}>
                <MessageSquarePlus className="h-4 w-4" /> New Conversation
              </Button>
              <div className="px-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Recent Chats
              </div>
              <div className="max-h-52 md:max-h-[380px] space-y-1 overflow-y-auto pr-1">
                {conversations.length === 0 && (
                  <p className="px-1 py-2 text-xs text-[var(--text-muted)]">
                    Start chatting to build history.
                  </p>
                )}
                {conversations.map((conv) => (
                  <div
                    key={conv.id}
                    className={`group flex cursor-pointer items-center justify-between gap-1 rounded-xl px-2.5 py-2 text-xs transition ${
                      activeConvId === conv.id
                        ? "bg-[var(--accent-soft)] text-[var(--accent)] font-medium"
                        : "hover:bg-[var(--surface-elevated)]"
                    }`}
                    onClick={() => selectConversation(conv.id)}
                  >
                    <span className="flex-1 truncate">{conv.title || "Study Chat"}</span>
                    <button
                      type="button"
                      aria-label="Delete conversation"
                      className="p-1 text-rose-500 opacity-70 hover:opacity-100"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteConversation(conv.id);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </Card>
          </aside>

          {/* Main Messaging Canvas */}
          <div className="md:col-span-9 flex min-w-0 flex-col">
            <Card className="flex h-[calc(100dvh-13.5rem)] min-h-[410px] sm:h-[600px] flex-col overflow-hidden p-0 sm:p-0">
              {/* Quick Chips Bar */}
              <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b bg-[var(--surface-elevated)]/50 px-3 py-2">
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp}
                    type="button"
                    disabled={sending}
                    onClick={() => sendMessage(qp)}
                    className="shrink-0 rounded-full border bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] active:scale-95"
                  >
                    {qp}
                  </button>
                ))}
              </div>

              {/* Message Feed */}
              <div
                ref={scrollContainerRef}
                className="flex-1 space-y-3.5 overflow-y-auto overscroll-contain p-3 sm:p-4"
              >
                {messages.length === 0 && (
                  <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center space-y-3 py-6 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                      <Bot className="h-6 w-6" />
                    </div>
                    <h2 className="text-base font-semibold">Hey Nitesh! SHIV here 👋</h2>
                    <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                      Tell me what&apos;s on your mind — plan tomorrow around college hours, add/move tasks, log
                      LeetCode problems, or vent when study mood is low!
                    </p>
                  </div>
                )}

                {messages.map((m) => {
                  const isUser = m.role === "user";
                  const isTyping = !isUser && m.streaming && !m.content;
                  return (
                    <div
                      key={m.id}
                      className={`shiv-fade-up flex items-end gap-2 ${
                        isUser ? "flex-row-reverse" : "flex-row"
                      }`}
                    >
                      <div
                        className={`flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full ${
                          isUser
                            ? "bg-[var(--accent)] text-white"
                            : "border border-emerald-500/30 bg-emerald-500/15 text-emerald-500"
                        }`}
                      >
                        {isUser ? <User className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <Bot className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
                      </div>

                      <div
                        className={`flex max-w-[84%] sm:max-w-[76%] flex-col space-y-1 ${
                          isUser ? "items-end" : "items-start"
                        }`}
                      >
                        <div
                          className={`rounded-2xl px-3.5 py-2.5 text-[13px] sm:text-sm leading-relaxed whitespace-pre-wrap break-words ${
                            isUser
                              ? "rounded-br-sm bg-[var(--accent)] text-white shadow-sm"
                              : "rounded-bl-sm border bg-[var(--surface-elevated)] text-[var(--text-primary)]"
                          }`}
                        >
                          {isTyping ? (
                            <span className="inline-flex items-center gap-1 py-0.5" aria-label="SHIV is typing">
                              <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-muted)] animate-bounce [animation-delay:-0.25s]" />
                              <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-muted)] animate-bounce [animation-delay:-0.12s]" />
                              <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-muted)] animate-bounce" />
                            </span>
                          ) : (
                            <>
                              {m.content}
                              {m.streaming && (
                                <span className="ml-1 inline-block h-3.5 w-1.5 align-middle bg-[var(--accent)] animate-pulse" />
                              )}
                            </>
                          )}
                        </div>

                        {/* Inline Autonomous Tool Action Card */}
                        {m.tool && (
                          <div className="w-full rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)]/40 px-3 py-2 text-xs space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-[var(--accent)]">
                                Action: {m.tool.toolName}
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
                            {m.tool.message && <p className="text-[var(--text-secondary)]">{m.tool.message}</p>}
                            <div className="flex flex-wrap gap-2">
                              {m.tool.requiresConfirmation && m.tool.actionLogId && (
                                <>
                                  <Button
                                    size="sm"
                                    onClick={() => handleConfirmOrCancel(m.tool!.actionLogId!, true)}
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" /> Confirm
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    onClick={() => handleConfirmOrCancel(m.tool!.actionLogId!, false)}
                                  >
                                    <XCircle className="h-3.5 w-3.5" /> Cancel
                                  </Button>
                                </>
                              )}
                              {m.tool.undoable && m.tool.actionLogId && m.tool.status === "executed" && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => handleUndo(m.tool!.actionLogId!)}
                                >
                                  <Undo2 className="h-3.5 w-3.5" /> Undo
                                </Button>
                              )}
                            </div>
                          </div>
                        )}

                        <div
                          className={`flex flex-wrap items-center gap-1.5 px-1 text-[10px] text-[var(--text-muted)] ${
                            isUser ? "justify-end" : "justify-start"
                          }`}
                        >
                          <span>{isUser ? "Nitesh" : "SHIV"}</span>
                          <span>•</span>
                          <span>
                            {new Date(m.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                          {!isUser && m.providerUsed && <span>• {m.providerUsed}</span>}
                          {!isUser && m.languageDetected && <span>• {m.languageDetected}</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={scrollAnchorRef} />
              </div>

              {/* Sticky Bottom Composer */}
              <form
                onSubmit={(e: React.FormEvent) => {
                  e.preventDefault();
                  sendMessage();
                }}
                className="flex shrink-0 items-center gap-1.5 sm:gap-2 border-t bg-[var(--surface)] p-2.5 sm:p-3"
              >
                <select
                  aria-label="Voice language"
                  className="h-10 rounded-xl border bg-[var(--surface-elevated)] px-2 text-xs text-[var(--text-primary)] outline-none"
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
                  aria-label="Voice input"
                  className="shrink-0"
                >
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </Button>
                <input
                  className="min-w-0 flex-1 h-10 rounded-xl border bg-[var(--surface-elevated)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  value={input}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setInput(e.target.value)}
                  onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage();
                    }
                  }}
                  placeholder="Message SHIV..."
                  disabled={sending}
                />
                <Button
                  type="submit"
                  disabled={sending || !input.trim()}
                  className="shrink-0 h-10 px-3 sm:px-4"
                  aria-label="Send message"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">{sending ? "..." : "Send"}</span>
                </Button>
              </form>
            </Card>
          </div>
        </div>
      )}

      {rightTab === "memory" && (
        <div className="space-y-4">
          <Card>
            <h2 className="mb-1 flex items-center gap-2 text-base font-semibold">
              <Brain className="h-4 w-4 text-[var(--accent)]" /> Persistent Conversational Memory
            </h2>
            <p className="mb-3 text-xs text-[var(--text-muted)]">
              SHIV automatically remembers Nitesh&apos;s study goals, university schedule, and preferences — inspect,
              edit, or delete them anytime. Secrets are never stored.
            </p>
            <form onSubmit={handleAddMemory} className="flex flex-col gap-2 sm:flex-row">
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
                className="min-w-0 flex-1 rounded-xl border bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                value={newMemoryContent}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewMemoryContent(e.target.value)}
                placeholder='e.g. "I prefer solving 2 Java DSA problems every evening after 6 PM"'
              />
              <Button type="submit" className="shrink-0">
                <Plus className="h-4 w-4" /> Save
              </Button>
            </form>
          </Card>

          <Card>
            {memories.length === 0 ? (
              <p className="py-4 text-center text-sm text-[var(--text-muted)]">
                No memories stored yet. Chat with SHIV or add a preference above.
              </p>
            ) : (
              <div className="space-y-2.5">
                {memories.map((mem) => (
                  <div
                    key={mem.id}
                    className="flex flex-col justify-between gap-2 rounded-xl border p-3 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge variant="accent">{mem.category}</Badge>
                        <Badge>{mem.source}</Badge>
                      </div>
                      {editingMemoryId === mem.id ? (
                        <div className="mt-1 flex flex-wrap gap-2">
                          <input
                            className="min-w-0 flex-1 rounded-xl border bg-[var(--surface-elevated)] px-3 py-1.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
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
                        <p className="text-sm break-words">{mem.content}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingMemoryId(mem.id);
                          setEditingMemoryText(mem.content);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => handleDeleteMemory(mem.id)}>
                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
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
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
            <ShieldCheck className="h-4 w-4 text-[var(--accent)]" /> AI Action Audit Log (Validated &amp; Undoable)
          </h2>
          {auditLogs.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">
              No server audit logs loaded yet (run an action while online to inspect logs).
            </p>
          ) : (
            <div className="space-y-2.5">
              {auditLogs.map((log) => (
                <div
                  key={log._id}
                  className="flex flex-col justify-between gap-2 rounded-xl border p-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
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
                    <p className="mt-1 text-sm font-medium break-words">&ldquo;{log.instruction}&rdquo;</p>
                    <p className="text-xs text-[var(--text-muted)] break-words">{log.message}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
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
                        <Undo2 className="h-3.5 w-3.5" /> Undo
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
