"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Brain,
  CheckCircle2,
  Cpu,
  Eraser,
  History,
  MessageSquarePlus,
  Mic,
  MicOff,
  MoreVertical,
  Palette,
  Pencil,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Undo2,
  User,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from "lucide-react";
import { AIStatusWidget } from "@/components/AIStatusWidget";
import { ShivMonkey, type MonkeyState } from "@/components/ShivMonkey";
import { Badge, Button, Card } from "@/components/ui";
import type { AIProviderPreference } from "@/lib/ai/types";
import { getClientCache, setClientCache } from "@/lib/client/dataCache";
import { generateOperationId, runInstructionSmart } from "@/lib/offline/syncEngine";
import { getISTHourMinute } from "@/lib/utils";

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

type WallpaperKey = "midnight_purple" | "soft_cream" | "deep_space" | "minimal_dark";

interface WallpaperTheme {
  id: WallpaperKey;
  label: string;
  swatch: string;
  surfaceBg: string;
  headerBg: string;
  userBubble: string;
  botBubble: string;
  composerBg: string;
  inputBg: string;
  mutedText: string;
  isLight?: boolean;
}

const WALLPAPERS: Record<WallpaperKey, WallpaperTheme> = {
  midnight_purple: {
    id: "midnight_purple",
    label: "Midnight Purple",
    swatch: "from-indigo-950 via-purple-900 to-slate-950",
    surfaceBg:
      "bg-[radial-gradient(ellipse_at_top,_rgba(139,92,246,0.22),_transparent_60%),linear-gradient(160deg,#120d26_0%,#1c1338_52%,#0c0918_100%)] text-slate-100",
    headerBg: "bg-[#150f2b]/95 border-purple-400/20 text-slate-100",
    userBubble: "bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-md",
    botBubble: "bg-white/10 border border-purple-300/15 text-slate-100 backdrop-blur-md",
    composerBg: "bg-[#140e28]/90 border-purple-400/20 backdrop-blur-md",
    inputBg: "bg-white/10 border-purple-300/20 text-white placeholder:text-purple-200/60",
    mutedText: "text-purple-200/75",
  },
  soft_cream: {
    id: "soft_cream",
    label: "Soft Cream",
    swatch: "from-amber-100 via-orange-50 to-stone-100",
    surfaceBg:
      "bg-[radial-gradient(circle_at_top_right,_rgba(245,158,11,0.16),_transparent_55%),linear-gradient(180deg,#fffaf1_0%,#fbf0dc_55%,#f7e6cb_100%)] text-stone-900",
    headerBg: "bg-[#fff8ec]/95 border-amber-900/10 text-stone-900",
    userBubble: "bg-gradient-to-br from-orange-600 to-amber-600 text-white shadow-md",
    botBubble: "bg-white/90 border border-amber-900/10 text-stone-900 shadow-sm",
    composerBg: "bg-[#fff6e6]/90 border-amber-900/10 backdrop-blur-md",
    inputBg: "bg-white border-amber-900/15 text-stone-900 placeholder:text-stone-400",
    mutedText: "text-stone-600",
    isLight: true,
  },
  deep_space: {
    id: "deep_space",
    label: "Deep Space",
    swatch: "from-slate-950 via-blue-950 to-black",
    surfaceBg:
      "bg-[radial-gradient(circle_at_20%_20%,_rgba(56,189,248,0.18),_transparent_45%),radial-gradient(circle_at_80%_70%,_rgba(99,102,241,0.16),_transparent_50%),linear-gradient(180deg,#040711_0%,#091229_55%,#02040a_100%)] text-slate-100",
    headerBg: "bg-[#050a18]/95 border-sky-400/15 text-slate-100",
    userBubble: "bg-gradient-to-br from-sky-600 to-indigo-600 text-white shadow-md",
    botBubble: "bg-slate-900/85 border border-sky-400/15 text-slate-100 backdrop-blur-md",
    composerBg: "bg-[#050a18]/90 border-sky-400/15 backdrop-blur-md",
    inputBg: "bg-slate-900/85 border-sky-400/20 text-white placeholder:text-slate-400",
    mutedText: "text-sky-200/70",
  },
  minimal_dark: {
    id: "minimal_dark",
    label: "Minimal Dark",
    swatch: "from-zinc-900 via-neutral-950 to-black",
    surfaceBg: "bg-[#0b0e14] text-slate-100",
    headerBg: "bg-[#10141c]/95 border-white/10 text-slate-100",
    userBubble: "bg-indigo-600 text-white shadow-sm",
    botBubble: "bg-[#171c26] border border-white/10 text-slate-100",
    composerBg: "bg-[#10141c]/95 border-white/10 backdrop-blur-md",
    inputBg: "bg-[#181e29] border-white/10 text-white placeholder:text-slate-400",
    mutedText: "text-slate-400",
  },
};

const LOCAL_CONV_KEY = "shiv_ai_local_conversations_v1";
const LOCAL_MEM_KEY = "shiv_ai_local_memories_v1";
const WALLPAPER_KEY = "shiv_chat_wallpaper_v1";
const TTS_ENABLED_KEY = "shiv_chat_tts_v1";

const QUICK_PROMPTS = [
  "Shiv, kale mare DSA karvanu chhe.",
  "Add 5 LeetCode questions for tomorrow.",
  "Aaje study karvanu man nathi.",
  "Today no tasks completed.",
  "Plan tomorrow",
  "Show my pending tasks",
];

function formatCleanMessage(raw: string): string {
  if (!raw) return raw;
  return raw
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/^\s*[\*\-]\s+/gm, "• ");
}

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
  const [drawerTab, setDrawerTab] = useState<"none" | "menu" | "history" | "memory" | "engine">("none");

  const [wallpaper, setWallpaper] = useState<WallpaperKey>("midnight_purple");
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const [monkeyState, setMonkeyState] = useState<MonkeyState>("welcome");

  const [voiceLang, setVoiceLang] = useState<"en" | "hi" | "gu">("en");
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const [newMemoryCategory, setNewMemoryCategory] = useState<MemoryItem["category"]>("preference");
  const [newMemoryContent, setNewMemoryContent] = useState("");
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editingMemoryText, setEditingMemoryText] = useState("");

  const scrollAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const savedWp = localStorage.getItem(WALLPAPER_KEY) as WallpaperKey | null;
      if (savedWp && WALLPAPERS[savedWp]) setWallpaper(savedWp);
      setTtsEnabled(localStorage.getItem(TTS_ENABLED_KEY) === "1");
    } catch {}
    const t = setTimeout(() => {
      const { hour } = getISTHourMinute();
      setMonkeyState(hour >= 22 || hour < 4 ? "sleeping" : "idle");
    }, 1800);
    return () => clearTimeout(t);
  }, []);

  const scrollToBottom = useCallback(() => {
    scrollAnchorRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  const speakText = useCallback((text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const clean = formatCleanMessage(text)
        .replace(/[\u{1F300}-\u{1FAFF}]/gu, "")
        .slice(0, 400);
      const utter = new SpeechSynthesisUtterance(clean);
      utter.rate = 1.03;
      utter.onstart = () => {
        setSpeaking(true);
        setMonkeyState("talking");
      };
      utter.onend = () => {
        setSpeaking(false);
        setMonkeyState("idle");
      };
      utter.onerror = () => {
        setSpeaking(false);
        setMonkeyState("idle");
      };
      window.speechSynthesis.speak(utter);
    } catch {}
  }, []);

  const changeWallpaper = (next: WallpaperKey) => {
    setWallpaper(next);
    setDrawerTab("none");
    try {
      localStorage.setItem(WALLPAPER_KEY, next);
    } catch {}
  };

  const toggleTts = () => {
    const next = !ttsEnabled;
    setTtsEnabled(next);
    try {
      localStorage.setItem(TTS_ENABLED_KEY, next ? "1" : "0");
    } catch {}
    if (!next && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
    }
  };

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
      if (rawMems) setMemories(JSON.parse(rawMems) as MemoryItem[]);
    } catch {}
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
          JSON.stringify({ conversations: convList.slice(0, 30), messagesByConv })
        );
      } catch {}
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
    setDrawerTab("none");
    setErrorBanner("");
    const cachedMsgs = getClientCache<ChatMessageItem[]>(`ai_msgs_${convId}`);
    if (cachedMsgs) setMessages(cachedMsgs);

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
    setDrawerTab("none");
    setMonkeyState("welcome");
    const localId = `local_conv_${Date.now().toString(36)}`;
    if (offlineMode || (typeof navigator !== "undefined" && !navigator.onLine)) {
      const nextList = [
        { id: localId, title: "New Chat", lastMessageAt: new Date().toISOString() },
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
    } catch {}
    setActiveConvId(localId);
  };

  const handleClearCurrentConversation = () => {
    setMessages([]);
    setDrawerTab("none");
    if (activeConvId) {
      saveLocalConversationSnapshot(conversations, activeConvId, []);
    }
    setMonkeyState("happy");
    setTimeout(() => setMonkeyState("idle"), 1500);
    setStatusFeedback("Cleared current chat view.");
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
        setMonkeyState(approve ? "completed" : "idle");
        window.dispatchEvent(new CustomEvent("shiv:queue-changed"));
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
      window.dispatchEvent(new CustomEvent("shiv:queue-changed"));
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
    } catch {
      setErrorBanner("Failed to undo action.");
    }
  };

  const toggleVoiceInput = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      setMonkeyState("idle");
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
        setMonkeyState("idle");
        setErrorBanner("Voice capture interrupted or microphone permission denied.");
      };
      recognition.onend = () => {
        setListening(false);
        setMonkeyState("idle");
      };
      recognitionRef.current = recognition;
      setListening(true);
      setMonkeyState("listening");
      recognition.start();
    } catch {
      setListening(false);
      setMonkeyState("idle");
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
    setMonkeyState("thinking");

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
      setMonkeyState(smart.intent ? "completed" : "happy");
      setTimeout(() => setMonkeyState("idle"), 2600);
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
              setMonkeyState(ev.execution.status === "executed" ? "completed" : "working");
              window.dispatchEvent(new CustomEvent("shiv:queue-changed"));
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, tool: toolInfo } : m))
              );
            } else if (ev.type === "token" && ev.delta) {
              streamedText += ev.delta;
              setMonkeyState("talking");
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, content: streamedText } : m))
              );
            } else if (ev.type === "done") {
              if (ev.conversationId) resolvedConvId = ev.conversationId;
              const finalContent = ev.fullText || streamedText;
              const finalAssistant: ChatMessageItem = {
                id: assistantMsgId,
                role: "assistant",
                content: finalContent,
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

              if (ttsEnabled && finalContent) {
                speakText(finalContent);
              } else {
                setMonkeyState(toolInfo ? "completed" : "happy");
                setTimeout(() => setMonkeyState("idle"), 2600);
              }
            } else if (ev.type === "error") {
              setErrorBanner(ev.error || "AI response error");
              setMonkeyState("idle");
            }
          } catch {}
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
      setMonkeyState("idle");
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
        setStatusFeedback("Saved preference to SHIV Memory.");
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
      if (!res.ok) {
        setErrorBanner("Could not update memory.");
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

  const wp = WALLPAPERS[wallpaper];

  return (
    <div className={`relative flex h-full min-h-0 flex-1 flex-col overflow-hidden ${wp.surfaceBg}`}>
      {/* Clean Zero-Overlap Top Chat Header */}
      <header
        className={`flex shrink-0 items-center justify-between gap-2 border-b px-2.5 sm:px-4 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] ${wp.headerBg}`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <Link
            href="/"
            aria-label="Back to Home"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl hover:bg-black/10 md:hidden"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <ShivMonkey
            state={monkeyState}
            size="sm"
            portraitCrop
            onClick={() => {
              setMonkeyState("happy");
              setTimeout(() => setMonkeyState("idle"), 1600);
            }}
            title="SHIV Companion"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-bold leading-tight">SHIV</span>
              <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
            </div>
            <p className={`truncate text-[11px] leading-tight ${wp.mutedText}`}>
              {sending
                ? "Thinking for Nitesh..."
                : listening
                  ? "Listening..."
                  : speaking
                    ? "Speaking..."
                    : offlineMode
                      ? "Offline Wingman"
                      : "Nitesh's AI Buddy"}
            </p>
          </div>
        </div>

        {/* Strictly 3 compact action buttons so 360px header never crowds or overlaps */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={toggleTts}
            aria-label={ttsEnabled ? "Mute voice replies" : "Speak voice replies"}
            className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
              ttsEnabled ? "bg-emerald-500/20 text-emerald-400" : "hover:bg-black/10 opacity-85"
            }`}
          >
            {ttsEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setDrawerTab(drawerTab === "history" ? "none" : "history")}
            aria-label="Conversations"
            className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-black/10"
          >
            <History className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setDrawerTab(drawerTab === "menu" ? "none" : "menu")}
            aria-label="Chat options and wallpaper"
            className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-black/10"
          >
            <MoreVertical className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Banners */}
      {errorBanner && (
        <div className="shrink-0 bg-rose-500/20 px-4 py-1.5 text-xs font-medium text-rose-300 backdrop-blur">
          {errorBanner}
        </div>
      )}
      {statusFeedback && (
        <div className="shrink-0 bg-emerald-500/20 px-4 py-1.5 text-xs font-medium text-emerald-300 backdrop-blur">
          {statusFeedback}
        </div>
      )}

      {/* Quick Prompts Strip */}
      <div className={`flex shrink-0 items-center gap-1.5 overflow-x-auto border-b px-3 py-1.5 ${wp.composerBg}`}>
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp}
            type="button"
            disabled={sending}
            onClick={() => sendMessage(qp)}
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium transition active:scale-95 ${
              wp.isLight
                ? "border-amber-900/15 bg-white/80 text-stone-800 hover:bg-white"
                : "border-white/15 bg-white/10 text-slate-100 hover:bg-white/20"
            }`}
          >
            {qp}
          </button>
        ))}
      </div>

      {/* Scrollable Chat Message Feed (true 1-finger touch scroll) */}
      <div className="touch-scroll-y min-h-0 flex-1 space-y-3.5 px-3 py-3 sm:px-5 sm:py-4">
        {messages.length === 0 && (
          <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center space-y-3 py-4 text-center">
            <ShivMonkey state={monkeyState} size="lg" />
            <h2 className="text-base sm:text-lg font-bold">Kem cho Nitesh! SHIV ready chhe 👋</h2>
            <p className={`text-xs sm:text-sm leading-relaxed ${wp.mutedText}`}>
              Talk casually in Gujarati, Hinglish, or English — ask doubts, add LeetCode questions for tomorrow, or
              plan your day right here.
            </p>
          </div>
        )}

        {messages.map((m) => {
          const isUser = m.role === "user";
          const isThinkingRow = !isUser && m.streaming && !m.content;
          const cleanDisplay = isUser ? m.content : formatCleanMessage(m.content);
          return (
            <div
              key={m.id}
              className={`shiv-fade-up flex items-end gap-2 ${isUser ? "flex-row-reverse" : "flex-row"}`}
            >
              {isUser ? (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-white shadow">
                  <User className="h-4 w-4" />
                </div>
              ) : (
                <ShivMonkey
                  state={isThinkingRow ? "thinking" : m.streaming ? "talking" : "idle"}
                  size={isThinkingRow ? "sm" : "xs"}
                  portraitCrop
                  showBadge={isThinkingRow}
                />
              )}

              <div className={`flex max-w-[82%] sm:max-w-[74%] flex-col space-y-1 ${isUser ? "items-end" : "items-start"}`}>
                <div
                  className={`rounded-2xl px-3.5 py-2.5 text-[13.5px] sm:text-sm leading-relaxed whitespace-pre-wrap break-words ${
                    isUser ? `rounded-br-sm ${wp.userBubble}` : `rounded-bl-sm ${wp.botBubble}`
                  }`}
                >
                  {isThinkingRow ? (
                    <span className="inline-flex items-center gap-2 py-0.5 text-xs font-medium" aria-label="SHIV is thinking">
                      <span>SHIV thinking</span>
                      <span className="inline-flex gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80 animate-bounce [animation-delay:-0.25s]" />
                        <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80 animate-bounce [animation-delay:-0.12s]" />
                        <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80 animate-bounce" />
                      </span>
                    </span>
                  ) : (
                    <>
                      {cleanDisplay}
                      {m.streaming && (
                        <span className="ml-1 inline-block h-3.5 w-1.5 align-middle bg-current opacity-70 animate-pulse" />
                      )}
                    </>
                  )}
                </div>

                {/* Inline Tool Card */}
                {m.tool && (
                  <div className="w-full rounded-xl border border-emerald-400/25 bg-[var(--surface)]/95 px-3 py-2 text-xs text-[var(--text-primary)] space-y-1.5 backdrop-blur">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--accent)]">Action: {m.tool.toolName}</span>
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
                          <Button size="sm" onClick={() => handleConfirmOrCancel(m.tool!.actionLogId!, true)}>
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
                        <Button size="sm" variant="secondary" onClick={() => handleUndo(m.tool!.actionLogId!)}>
                          <Undo2 className="h-3.5 w-3.5" /> Undo
                        </Button>
                      )}
                    </div>
                  </div>
                )}

                <div className={`flex flex-wrap items-center gap-1.5 px-1 text-[10px] ${wp.mutedText}`}>
                  <span>{isUser ? "Nitesh" : "SHIV"}</span>
                  <span>•</span>
                  <span>
                    {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                  {!isUser && m.content && !m.streaming && (
                    <button
                      type="button"
                      onClick={() => speakText(m.content)}
                      title="Listen"
                      className="inline-flex items-center gap-0.5 hover:underline"
                    >
                      <Volume2 className="h-3 w-3" />
                    </button>
                  )}
                  {!isUser && m.providerUsed && <span>• {m.providerUsed}</span>}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={scrollAnchorRef} />
      </div>

      {/* Wallpaper-integrated Sticky Composer */}
      <form
        onSubmit={(e: React.FormEvent) => {
          e.preventDefault();
          sendMessage();
        }}
        className={`flex shrink-0 items-center gap-1.5 sm:gap-2 border-t px-2.5 py-2 sm:px-4 ${wp.composerBg}`}
      >
        <select
          aria-label="Voice language"
          className={`h-10 rounded-xl border px-2 text-xs outline-none ${wp.inputBg}`}
          value={voiceLang}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            setVoiceLang(e.target.value as "en" | "hi" | "gu")
          }
        >
          <option value="en">EN</option>
          <option value="hi">HI</option>
          <option value="gu">GU</option>
        </select>
        <button
          type="button"
          onClick={toggleVoiceInput}
          aria-label="Voice input"
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
            listening ? "border-rose-500 bg-rose-600 text-white" : wp.inputBg
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <input
          className={`h-10 min-w-0 flex-1 rounded-xl border px-3 text-sm outline-none focus:border-[var(--accent)] ${wp.inputBg}`}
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
        <Button type="submit" disabled={sending || !input.trim()} className="h-10 shrink-0 px-3 sm:px-4" aria-label="Send">
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">{sending ? "..." : "Send"}</span>
        </Button>
      </form>

      {/* Top-Level Full Modal Sheet (Rendered outside header so never clipped or overlapping!) */}
      {drawerTab !== "none" && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 backdrop-blur-[2px] md:items-center"
          onClick={() => setDrawerTab("none")}
        >
          <div
            className="touch-scroll-y max-h-[84dvh] w-full rounded-t-3xl border bg-[var(--surface)] p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[var(--text-primary)] shadow-2xl md:max-w-xl md:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2 border-b pb-2.5">
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant={drawerTab === "menu" ? "primary" : "secondary"} onClick={() => setDrawerTab("menu")}>
                  <Palette className="h-3.5 w-3.5" /> Themes
                </Button>
                <Button size="sm" variant={drawerTab === "history" ? "primary" : "secondary"} onClick={() => setDrawerTab("history")}>
                  <History className="h-3.5 w-3.5" /> Chats
                </Button>
                <Button size="sm" variant={drawerTab === "memory" ? "primary" : "secondary"} onClick={() => setDrawerTab("memory")}>
                  <Brain className="h-3.5 w-3.5" /> Memory ({memories.length})
                </Button>
                <Button size="sm" variant={drawerTab === "engine" ? "primary" : "secondary"} onClick={() => setDrawerTab("engine")}>
                  <ShieldCheck className="h-3.5 w-3.5" /> Engine
                </Button>
              </div>
              <button
                type="button"
                onClick={() => setDrawerTab("none")}
                aria-label="Close drawer"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl hover:bg-[var(--surface-elevated)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {drawerTab === "menu" && (
              <div className="space-y-4">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Chat Wallpaper Theme
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(Object.values(WALLPAPERS) as WallpaperTheme[]).map((theme) => (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => changeWallpaper(theme.id)}
                        className={`flex items-center gap-2.5 rounded-xl border p-3 text-left text-xs font-medium transition ${
                          wallpaper === theme.id
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                            : "hover:bg-[var(--surface-elevated)]"
                        }`}
                      >
                        <span className={`h-6 w-6 shrink-0 rounded-full border bg-gradient-to-br ${theme.swatch}`} />
                        <span className="truncate">{theme.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 border-t pt-3">
                  <Button size="sm" variant="secondary" onClick={handleNewConversation} className="flex-1">
                    <MessageSquarePlus className="h-4 w-4" /> New Chat
                  </Button>
                  <Button size="sm" variant="danger" onClick={handleClearCurrentConversation} className="flex-1">
                    <Eraser className="h-4 w-4" /> Clear Chat
                  </Button>
                </div>
              </div>
            )}

            {drawerTab === "history" && (
              <div className="space-y-3">
                <Button className="w-full" size="sm" onClick={handleNewConversation}>
                  <MessageSquarePlus className="h-4 w-4" /> Start New Conversation
                </Button>
                <div className="space-y-1.5">
                  {conversations.length === 0 && (
                    <p className="py-4 text-center text-xs text-[var(--text-muted)]">No saved chats yet.</p>
                  )}
                  {conversations.map((conv) => (
                    <div
                      key={conv.id}
                      onClick={() => selectConversation(conv.id)}
                      className={`flex cursor-pointer items-center justify-between rounded-xl border p-2.5 text-xs ${
                        activeConvId === conv.id ? "border-[var(--accent)] bg-[var(--accent-soft)]" : ""
                      }`}
                    >
                      <span className="flex-1 truncate font-medium">{conv.title || "Study Chat"}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteConversation(conv.id);
                        }}
                        className="p-1 text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {drawerTab === "memory" && (
              <div className="space-y-3">
                <form onSubmit={handleAddMemory} className="flex flex-col gap-2 sm:flex-row">
                  <select
                    className="rounded-xl border bg-[var(--surface-elevated)] px-2.5 py-2 text-xs"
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
                    className="min-w-0 flex-1 rounded-xl border bg-[var(--surface-elevated)] px-3 py-2 text-xs"
                    value={newMemoryContent}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewMemoryContent(e.target.value)}
                    placeholder="Add study preference..."
                  />
                  <Button size="sm" type="submit">
                    <Plus className="h-3.5 w-3.5" /> Save
                  </Button>
                </form>

                <div className="space-y-2">
                  {memories.map((mem) => (
                    <div key={mem.id} className="flex items-start justify-between gap-2 rounded-xl border p-2.5 text-xs">
                      <div className="min-w-0 flex-1 space-y-1">
                        <Badge variant="accent">{mem.category}</Badge>
                        {editingMemoryId === mem.id ? (
                          <div className="mt-1 flex gap-1.5">
                            <input
                              className="min-w-0 flex-1 rounded border bg-[var(--surface-elevated)] px-2 py-1 text-xs"
                              value={editingMemoryText}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                setEditingMemoryText(e.target.value)
                              }
                            />
                            <Button size="sm" onClick={() => handleSaveMemoryEdit(mem.id)}>
                              Save
                            </Button>
                          </div>
                        ) : (
                          <p className="break-words">{mem.content}</p>
                        )}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditingMemoryId(mem.id);
                            setEditingMemoryText(mem.content);
                          }}
                        >
                          <Pencil className="h-3 w-3" />
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleDeleteMemory(mem.id)}>
                          <Trash2 className="h-3 w-3 text-rose-500" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {drawerTab === "engine" && (
              <div className="space-y-4">
                <AIStatusWidget onSyncComplete={loadInitialData} />
                <Card className="space-y-2 p-3">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold">
                    <Cpu className="h-3.5 w-3.5 text-[var(--accent)]" /> Recent AI Action Audit Log ({auditLogs.length})
                  </h3>
                  {auditLogs.slice(0, 8).map((log) => (
                    <div key={log._id} className="flex items-center justify-between gap-2 rounded-xl border p-2 text-xs">
                      <div className="min-w-0">
                        <div className="flex flex-wrap gap-1">
                          <Badge variant="accent">{log.toolName}</Badge>
                          <Badge>{log.status}</Badge>
                        </div>
                        <p className="mt-0.5 truncate font-medium">{log.message}</p>
                      </div>
                      {log.status === "executed" && (
                        <Button size="sm" variant="secondary" onClick={() => handleUndo(log._id)}>
                          <Undo2 className="h-3 w-3" /> Undo
                        </Button>
                      )}
                    </div>
                  ))}
                </Card>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
