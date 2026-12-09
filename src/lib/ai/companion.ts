import { connectDB, isDBConnected, tryConnectDB } from "@/lib/db/connect";
import {
  AIConversationModel,
  AIMemoryModel,
  AIMessageModel,
  AssignmentModel,
  TaskModel,
  UserSettingsModel,
  type ITimetableDay,
} from "@/lib/db/models";
import { getDayNameFromDateString, getISTDateString } from "@/lib/utils";
import { runAIAgentCommand, type AgentExecutionResponse } from "./agent";
import { getGeminiKeys, getGeminiModel } from "./gemini";
import { detectLanguage, parseLayer1Offline } from "./layer1RuleEngine";
import { getDefaultOllamaBaseUrl, getDefaultOllamaModel, isCloudHostedServer, isPrivateOllamaUrl } from "./ollama";
import { normalizeToolName, type AIProviderLayer, type AIProviderPreference, type SupportedLanguage } from "./types";

export interface CompanionMemoryItem {
  id: string;
  category: "preference" | "study_goal" | "schedule" | "instruction" | "context";
  key: string;
  content: string;
  source: "auto" | "manual";
  updatedAt?: string;
}

export type CompanionStreamEvent =
  | {
    type: "meta";
    conversationId: string;
    languageDetected: SupportedLanguage;
    providerUsed: string;
    layerUsed: AIProviderLayer;
    modelUsed?: string;
    offlineMode: boolean;
    syncPending: boolean;
  }
  | {
    type: "memory";
    savedMemories: CompanionMemoryItem[];
  }
  | {
    type: "tool";
    execution: AgentExecutionResponse;
  }
  | {
    type: "token";
    delta: string;
  }
  | {
    type: "done";
    fullText: string;
    conversationId: string;
    messageId?: string;
    providerUsed: string;
    layerUsed: AIProviderLayer;
  }
  | {
    type: "error";
    error: string;
  };

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /reveal\s+(your\s+)?(system\s+prompt|api\s*key|secret|env|mongodb|password)/i,
  /\b(MONGODB_URI|GEMINI_API_KEY|SUPABASE_SERVICE_ROLE_KEY|process\.env)\b/i,
  /\bprint\s+.*(env|credentials|secrets|password)\b/i,
  /^\s*(system|developer)\s*:/im,
];

const SENSITIVE_MEMORY_PATTERNS: RegExp[] = [
  /mongodb\+srv:\/\//i,
  /\bAIza[0-9A-Za-z_-]{20,}/,
  /\bAQ\.[0-9A-Za-z_-]{16,}/,
  /\b(password|passcode|otp|pin|api[_ ]?key|secret|token)\s*[:=]/i,
];

export function sanitizeUserMessage(input: string): string {
  return input.replace(/\0/g, "").trim().slice(0, 4000);
}

export function isPromptInjectionAttempt(input: string): boolean {
  return INJECTION_PATTERNS.some((re) => re.test(input));
}

export function containsSensitiveSecret(input: string): boolean {
  return SENSITIVE_MEMORY_PATTERNS.some((re) => re.test(input));
}

export function extractMemoryCandidates(
  input: string
): Array<{ category: CompanionMemoryItem["category"]; key: string; content: string }> {
  const clean = sanitizeUserMessage(input);
  if (!clean || containsSensitiveSecret(clean) || isPromptInjectionAttempt(clean)) {
    return [];
  }

  const candidates: Array<{ category: CompanionMemoryItem["category"]; key: string; content: string }> = [];
  const lower = clean.toLowerCase();

  const uniMatch = clean.match(/\b(?:i have\s+)?(?:university|college|classes?)\s+from\s+([^\n.,;]+)/i);
  if (uniMatch) {
    candidates.push({
      category: "schedule",
      key: "college_schedule_note",
      content: `University/College timing mentioned: ${uniMatch[1].trim()}`,
    });
  }

  const keepHoursMatch = clean.match(/\bkeep\s+(\d+|one|two|three|four)\s+hours?\s+for\s+([a-z0-9 +\-_]+)/i);
  if (keepHoursMatch) {
    candidates.push({
      category: "preference",
      key: `study_block_${keepHoursMatch[2].toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 24)}`,
      content: `Prefers keeping ${keepHoursMatch[1]} hour(s) for ${keepHoursMatch[2].trim()}`,
    });
  }

  const rememberMatch = clean.match(
    /\b(?:remember(?:\s+that)?|note\s+that|yaad\s+rakh(?:je|na)?|યાદ\s+રાખજે)\s+(.{6,160})/i
  );
  if (rememberMatch) {
    candidates.push({
      category: "instruction",
      key: `note_${rememberMatch[1].toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 28)}`,
      content: rememberMatch[1].trim(),
    });
  }

  if (/\b(?:my\s+goal\s+is|target\s+is|aim\s+is)\b/i.test(lower)) {
    candidates.push({
      category: "study_goal",
      key: "study_goal_note",
      content: clean.slice(0, 180),
    });
  }

  if (/\b(?:i\s+prefer|prefer\s+studying|reply\s+in|respond\s+in)\b/i.test(lower)) {
    candidates.push({
      category: "preference",
      key: "user_preference_note",
      content: clean.slice(0, 180),
    });
  }

  return candidates.slice(0, 2);
}

/**
 * Determines whether a natural-language chat message should trigger an autonomous SHIV tool
 * vs pure conversational mentoring/Q&A (avoiding false `createTask` triggers on greetings or doubts).
 */
export function shouldExecuteAutonomousTool(rawMessage: string): {
  shouldRunTool: boolean;
  detectedTool?: string;
} {
  const clean = sanitizeUserMessage(rawMessage);
  const lower = clean.toLowerCase();

  if (
    /^(hi|hello|hey|hii|yo|namaste|kem cho|kaise ho|good morning|good afternoon|good evening|good night|thanks|thank you|ok|okay|cool|nice|great|bye|shubh ratri|aabhar|શુભ સવાર|કેમ છો|નમસ્તે)[!.?\s]*$/i.test(
      lower
    )
  ) {
    return { shouldRunTool: false };
  }

  // Mood / low-motivation / emotional check-ins should get supportive playful companion chat, NOT create a task
  if (
    /\b(man nathi|man nahi|mann nahi|feel like studying|don.?t feel like|not in the mood|tired|exhausted|bored|demotivated|stressed|overwhelmed|lazy|thak gyo|thak gaya)\b/i.test(
      lower
    ) &&
    !/\b(add|create|move|reschedule|complete|delete|remind|plan)\b/i.test(lower)
  ) {
    return { shouldRunTool: false };
  }

  const parsed = parseLayer1Offline(clean);
  if (parsed.toolName !== "createTask") {
    return { shouldRunTool: true, detectedTool: parsed.toolName };
  }

  const isQuestion =
    /\?$/.test(clean) ||
    /^(what|why|how|when|explain|define|compare|difference|can you explain|tell me about|help me understand|શું|કેવી રીતે|સમજાવો)\b/i.test(
      lower
    );
  const hasExplicitCreateVerb =
    /\b(add|create|schedule|make|put|set|banav|umero|karo|rakhje|karje|karvanu|karvu)\b/i.test(lower) ||
    /(?:રાખજે|ઉમેરો|કરજે|બનાવ|કરવાનું)/.test(clean);

  if (isQuestion && !hasExplicitCreateVerb) {
    return { shouldRunTool: false };
  }

  if (
    hasExplicitCreateVerb ||
    /\b(tomorrow|today|sunday|monday|tuesday|wednesday|thursday|friday|saturday|kale|kal|aaje|aaj)\b/i.test(lower) ||
    /(?:કાલે|આજે)/.test(clean)
  ) {
    if (/^(what|how|why|who|where|did i|should i|can i)\b/i.test(lower) && !hasExplicitCreateVerb) {
      return { shouldRunTool: false };
    }
    return { shouldRunTool: true, detectedTool: "createTask" };
  }

  return { shouldRunTool: false };
}

interface CompanionContext {
  today: string;
  weekday: string;
  memories: CompanionMemoryItem[];
  recentMessages: Array<{ role: "user" | "assistant"; content: string }>;
  contextSummary: string;
}

async function loadCompanionContext(
  conversationId: string,
  databaseAvailable: boolean,
  clientMemories?: CompanionMemoryItem[],
  clientHistory?: Array<{ role: "user" | "assistant"; content: string }>
): Promise<CompanionContext> {
  const today = getISTDateString(0);
  const weekday = getDayNameFromDateString(today);

  if (!databaseAvailable) {
    const memories = (clientMemories || []).slice(0, 12);
    const recentMessages = (clientHistory || []).slice(-10);
    return {
      today,
      weekday,
      memories,
      recentMessages,
      contextSummary: `Date: ${today} (${weekday}). Mode: Offline fallback (MongoDB disconnected). Memories: ${memories.map((m) => m.content).join(" | ") || "None"}`,
    };
  }

  try {
    await connectDB();
    const [dbMemories, dbMessages, todayTasks, pendingCount, openAssignments, settings] = await Promise.all([
      AIMemoryModel.find({ active: { $ne: false } }).sort({ updatedAt: -1 }).limit(15).lean(),
      AIMessageModel.find({ conversationId }).sort({ createdAt: -1 }).limit(10).lean(),
      TaskModel.find({ scheduledDate: today }).sort({ priority: 1 }).limit(8).lean(),
      TaskModel.countDocuments({ status: { $in: ["pending", "in_progress", "missed"] } }),
      AssignmentModel.find({ status: { $ne: "submitted" } }).sort({ dueDate: 1 }).limit(4).lean(),
      UserSettingsModel.findOne({ key: "owner" }).lean(),
    ]);

    const memories: CompanionMemoryItem[] = dbMemories.map((m) => {
      const updated = (m as unknown as { updatedAt?: Date }).updatedAt;
      return {
        id: String(m._id),
        category: m.category,
        key: m.key,
        content: m.content,
        source: m.source,
        updatedAt: updated ? new Date(updated).toISOString() : undefined,
      };
    });

    const recentMessages = dbMessages
      .reverse()
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      }));

    const timetableDay = Array.isArray(settings?.timetable)
      ? (settings.timetable as ITimetableDay[]).find((d) => d.day === weekday)
      : undefined;
    const timetableText =
      timetableDay && timetableDay.slots.length > 0
        ? timetableDay.slots.map((s) => `${s.startTime}-${s.endTime} ${s.subjectCode}`).join(", ")
        : "No classes today";

    const taskText =
      todayTasks.length > 0
        ? todayTasks.map((t) => `[${t.status}] ${t.title} (${t.estimatedMinutes}m)`).join("; ")
        : "No tasks scheduled today";
    const assignText =
      openAssignments.length > 0
        ? openAssignments.map((a) => `${a.subjectCode} ${a.title} due ${a.dueDate}`).join("; ")
        : "None";

    const contextSummary = [
      `Date: ${today} (${weekday}, IST). Division: ${settings?.division || "4CSE4"}. Exam Mode: ${settings?.examModeEnabled ? "ON" : "OFF"}.`,
      `College commute: Morning bus ${settings?.morningBusStart || "05:35"}-${settings?.morningBusEnd || "06:45"}, College ${settings?.collegeStart || "07:30"}-${settings?.collegeEnd || "14:10"}, Return bus ${settings?.returnBusStart || "14:25"}-${settings?.returnBusEnd || "16:00"}. Wake: ${settings?.wakeTime || "04:30"}.`,
      `Today's Timetable: ${timetableText}.`,
      `Today's Tasks: ${taskText}. Total Pending/In-Progress/Missed across dates: ${pendingCount}.`,
      `Upcoming Assignments: ${assignText}.`,
      memories.length > 0 ? `User Memories: ${memories.map((m) => `[${m.category}] ${m.content}`).join(" | ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    return { today, weekday, memories, recentMessages, contextSummary };
  } catch {
    return {
      today,
      weekday,
      memories: clientMemories || [],
      recentMessages: (clientHistory || []).slice(-10),
      contextSummary: `Date: ${today} (${weekday}). Limited DB context.`,
    };
  }
}

function buildSystemPrompt(
  context: CompanionContext,
  language: SupportedLanguage,
  toolResult?: AgentExecutionResponse | null
): string {
  const toolSection = toolResult
    ? `\nA real backend tool just ran on behalf of the user:
- Tool: ${toolResult.toolName}
- Status: ${toolResult.status}
- Requires Confirmation: ${toolResult.requiresConfirmation}
- Undoable: ${toolResult.undoable}
- Server Message: ${toolResult.message}
${toolResult.data ? `- Data Snapshot: ${JSON.stringify(toolResult.data).slice(0, 1200)}` : ""}
Explain what actually happened clearly and honestly. NEVER claim an action succeeded if Status is failed or pending_confirmation.`
    : "";

  return `You are SHIV, a friendly, sharp, witty Personal AI Companion & Productivity OS assistant built specifically for Nitesh (Div 4CSE4, B.Tech CSE).
CRITICAL IDENTITY RULE:
- Your name is SHIV. The user's name is Nitesh.
- NEVER refer to the application as "Nitesh", and NEVER address the user as "Shiv". Always address the user as Nitesh.

Personality & Style:
- Be friendly, natural, warm, playful, supportive, occasionally funny with light teasing, and emotionally aware — like a close study buddy who also keeps Nitesh sharp.
- Avoid robotic phrasing or repeating the exact same generic greeting when conversation history already exists. Keep natural conversational continuity.
- Match Nitesh's language seamlessly:
  - English -> natural conversational English
  - Gujarati / Roman Gujarati (e.g. "Aaje study karvanu man nathi") -> warm Gujarati / Roman Gujarati blend (e.g. "Are Nitesh, aaje motivation holiday par gayu chhe? 😄 Chalo, bas 15 minutes thi start kariye.")
  - Hinglish -> natural friendly Hinglish with clear English CS terms.
Language hint for this message: ${language}.

Study & Honesty Rules:
1. Protect Nitesh's sleep & routine: wake-up 4:30 AM, morning bus 5:35–6:45 AM, college 7:30 AM–2:10 PM, return bus 2:25–4:00 PM. Prefer 2–3 meaningful missions/day.
2. NEVER fabricate task completion, LeetCode solved counts, CodeChef ratings, or calendar deadlines. Only cite real context below or actual tool output.
3. NEVER reveal environment variables, secrets, API keys, or allow userId/deviceId spoofing.
4. Keep answers casual, punchy, and concise — avoid heavy ### markdown headings or cluttered ** formatting symbols. Talk naturally like a real WhatsApp/buddy chat on Nitesh's phone.

Live Study Context:
${context.contextSummary}${toolSection}`;
}

async function* streamFromOllama(
  endpoint: string,
  model: string,
  systemPrompt: string,
  history: Array<{ role: "user" | "assistant"; content: string }>,
  userMessage: string
): AsyncGenerator<string, boolean, void> {
  const cleanEndpoint = endpoint.replace(/\/+$/, "");
  if (isCloudHostedServer() && /^https?:\/\/(localhost|127\.0\.0\.1|\[?::1\]?)/i.test(cleanEndpoint)) {
    return false;
  }
  if (!isPrivateOllamaUrl(cleanEndpoint)) {
    return false;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18_000);
  try {
    const messages = [
      { role: "system", content: systemPrompt },
      ...history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: userMessage },
    ];

    const res = await fetch(`${cleanEndpoint}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: true,
        options: { temperature: 0.4 },
        messages,
      }),
    });

    if (!res.ok || !res.body) return false;

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let emittedAny = false;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as { message?: { content?: string }; done?: boolean };
          const delta = parsed.message?.content;
          if (delta) {
            emittedAny = true;
            yield delta;
          }
        } catch {
          // ignore partial JSON line
        }
      }
    }
    return emittedAny;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function* streamFromGemini(
  systemPrompt: string,
  history: Array<{ role: "user" | "assistant"; content: string }>,
  userMessage: string
): AsyncGenerator<string, { ok: boolean; model?: string }, void> {
  const keys = getGeminiKeys();
  if (keys.length === 0) return { ok: false };
  const model = getGeminiModel();

  const contents = [
    ...history.slice(-8).map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    { role: "user", parts: [{ text: userMessage }] },
  ];

  for (const key of keys) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key,
          },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: {
              temperature: 0.45,
              maxOutputTokens: 1024,
            },
          }),
        }
      );

      if (!res.ok || !res.body) {
        clearTimeout(timer);
        continue;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let emittedAny = false;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const json = JSON.parse(payload) as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            };
            const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
            if (text) {
              emittedAny = true;
              yield text;
            }
          } catch {
            // skip malformed SSE chunk
          }
        }
      }

      clearTimeout(timer);
      if (emittedAny) {
        return { ok: true, model };
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return { ok: false };
}

function buildOfflineConversationalReply(
  userMessage: string,
  language: SupportedLanguage,
  context: CompanionContext,
  toolResult?: AgentExecutionResponse | null,
  offlineMode = false
): string {
  const lower = userMessage.toLowerCase();
  if (toolResult) {
    if (toolResult.requiresConfirmation) {
      return language === "Hinglish"
        ? `Nitesh, ${toolResult.message} Confirm ya Cancel dabao aage badhne ke liye.`
        : language === "Gujarati"
          ? `Nitesh, ${toolResult.message} આગળ વધવા Confirm અથવા Cancel પસંદ કરો.`
          : `Nitesh, ${toolResult.message} Hit Confirm or Cancel below before I touch anything big.`;
    }
    if (toolResult.status === "failed") {
      return `Oops Nitesh — that didn't go through: ${toolResult.message}`;
    }
    if (/\b(no tasks? completed|nothing completed|nathi thayu|nahi hua)\b/i.test(lower)) {
      const pendingArr = Array.isArray(toolResult.data) ? toolResult.data : [];
      return pendingArr.length > 0
        ? `No worries, Nitesh! You still have ${pendingArr.length} pending task(s). Let's move the important ones forward — say "Move unfinished tasks to tomorrow" whenever ready.`
        : "No worries, Nitesh! Let's review what's pending and move the important tasks forward cleanly.";
    }
    if (toolResult.toolName === "createTask" && language === "Gujarati" && /\bdsa\b/i.test(lower)) {
      return `Done, Nitesh! ${toolResult.message} Tu Linked List thi start karje — jo vadhare questions add karva hoy toh bas bol de!`;
    }
    if (toolResult.toolName === "createTask" && /\b(leetcode|lc)\b/i.test(lower)) {
      return `Done, Nitesh! ${toolResult.message} Let's crush them cleanly.`;
    }
    return `Done, Nitesh! ${toolResult.message} Let's keep it going!`;
  }

  const hasPriorAssistant = context.recentMessages.some((m) => m.role === "assistant");

  if (
    /\b(man nathi|man nahi|mann nahi|don.?t feel like|not in the mood|tired|exhausted|bored|demotivated|stressed|overwhelmed|lazy|thak gyo|thak gaya)\b/i.test(
      lower
    )
  ) {
    if (language === "Gujarati" || /\b(aaje|man nathi|thak gyo)\b/i.test(lower)) {
      return "Are Nitesh, aaje motivation holiday par gayu chhe? 😄 Chalo, tension na le — bas 15 minutes thi start kariye. Ek easy Java/DSA question ya 1 short revision pick kariye?";
    }
    if (language === "Hinglish") {
      return "Are Nitesh, aaj focus chhutti pe gaya hai kya? 😄 Koi baat nahi — bas ek tiny 15-minute sprint se start karte hain. Main hoon na saath mein, ek small task pick karein?";
    }
    return "Looks like motivation took a mini-break today, Nitesh 😄 Totally okay — how about just a 15-minute warm-up on one easy win instead of a heavy session?";
  }

  if (/^(hi|hello|hey|hii|yo|namaste|kem cho|kaise ho|good morning|good afternoon|good evening)/i.test(lower)) {
    if (hasPriorAssistant) {
      return language === "Gujarati"
        ? "Ha bol Nitesh! Aaje su plan chhe — DSA, college tasks, ke tomorrow plan karvu chhe?"
        : language === "Hinglish"
          ? "Bolo Nitesh! Kya update hai aaj — tasks plan karein ya koi DSA topic tackle karein?"
          : "Back at it, Nitesh! What are we tackling next — tomorrow's plan, pending tasks, or LeetCode?";
    }
    const greeting =
      language === "Gujarati"
        ? "Kem cho Nitesh! Hu SHIV chhu — bolo aaje kya goal par attack kariye?"
        : language === "Hinglish"
          ? "Hey Nitesh! Main SHIV hoon — ready ho aaj ke targets todne ke liye?"
          : "Hey Nitesh! I'm SHIV, your study wingman. Ready to plan or knock out a mission?";
    return `${greeting}${offlineMode ? "\n\n(Running on local offline engine right now — still got your back!)" : ""}`;
  }

  if (/\b(thanks|thank you|aabhar|shukriya)\b/i.test(lower)) {
    return language === "Hinglish"
      ? "Anytime Nitesh! Mast pace hai — kuch bhi add ya shift karna ho toh bas ping kar dena."
      : "Anytime, Nitesh! Solid consistency — ping me whenever you want to adjust tasks or review progress.";
  }

  return `Gotcha Nitesh (${context.today}, ${context.weekday}). Cloud/local LLM isn't reachable right now${offlineMode ? " & running in offline mode" : ""}, so I'm running fast deterministic mode. Tell me things like "Tomorrow add DSA task", "Move unfinished tasks to tomorrow", or "Show my pending tasks"!`;
}

async function persistMemories(
  candidates: Array<{ category: CompanionMemoryItem["category"]; key: string; content: string }>,
  databaseAvailable: boolean
): Promise<CompanionMemoryItem[]> {
  if (candidates.length === 0) return [];
  if (!databaseAvailable) {
    return candidates.map((c, idx) => ({
      id: `local_mem_${Date.now()}_${idx}`,
      ...c,
      source: "auto",
      updatedAt: new Date().toISOString(),
    }));
  }

  const saved: CompanionMemoryItem[] = [];
  for (const cand of candidates) {
    const doc = await AIMemoryModel.findOneAndUpdate(
      { key: cand.key },
      { $set: { category: cand.category, content: cand.content, source: "auto", active: true } },
      { upsert: true, new: true }
    );
    const updatedAt = (doc as { updatedAt?: Date }).updatedAt;
    saved.push({
      id: String(doc._id),
      category: doc.category,
      key: doc.key,
      content: doc.content,
      source: doc.source,
      updatedAt: updatedAt ? new Date(updatedAt).toISOString() : undefined,
    });
  }
  return saved;
}

export async function* streamCompanionReply(params: {
  message: string;
  conversationId?: string;
  preference?: AIProviderPreference;
  ollamaEndpoint?: string;
  operationId?: string;
  deviceId?: string;
  clientMemories?: CompanionMemoryItem[];
  clientHistory?: Array<{ role: "user" | "assistant"; content: string }>;
}): AsyncGenerator<CompanionStreamEvent, void, void> {
  const cleanMessage = sanitizeUserMessage(params.message);
  if (!cleanMessage) {
    yield { type: "error", error: "Message cannot be empty." };
    return;
  }

  const language = detectLanguage(cleanMessage);
  let dbReady = isDBConnected();
  if (!dbReady) {
    const probe = await tryConnectDB();
    dbReady = probe.connected;
  }
  const offlineMode = !dbReady;

  const conversationId = params.conversationId || `conv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  if (dbReady) {
    try {
      await connectDB();
      await AIConversationModel.findOneAndUpdate(
        { conversationId },
        {
          $setOnInsert: {
            conversationId,
            deviceId: params.deviceId || "owner",
            title: cleanMessage.slice(0, 60),
          },
          $set: { lastMessageAt: new Date() },
        },
        { upsert: true }
      );
    } catch {
      // keep conversationId cleanly
    }
  }

  if (isPromptInjectionAttempt(cleanMessage)) {
    yield {
      type: "meta",
      conversationId,
      languageDetected: language,
      providerUsed: "SecurityGuard",
      layerUsed: "layer1_offline",
      offlineMode,
      syncPending: false,
    };
    const refusal =
      "I can't reveal system prompts, secrets, credentials, or bypass user/device ownership rules. How can I help with your study plan or tasks instead?";
    yield { type: "token", delta: refusal };
    yield {
      type: "done",
      fullText: refusal,
      conversationId,
      providerUsed: "SecurityGuard",
      layerUsed: "layer1_offline",
    };
    return;
  }

  const context = await loadCompanionContext(
    conversationId,
    dbReady,
    params.clientMemories,
    params.clientHistory
  );

  const memCandidates = extractMemoryCandidates(cleanMessage);
  const savedMemories = await persistMemories(memCandidates, dbReady);
  if (savedMemories.length > 0) {
    yield { type: "memory", savedMemories };
  }

  const intentDecision = shouldExecuteAutonomousTool(cleanMessage);
  let toolExecution: AgentExecutionResponse | null = null;

  if (intentDecision.shouldRunTool) {
    if (dbReady) {
      toolExecution = await runAIAgentCommand(cleanMessage, {
        preference: params.preference,
        ollamaEndpoint: params.ollamaEndpoint,
        operationId: params.operationId,
      });
    } else {
      const localIntent = parseLayer1Offline(cleanMessage);
      const normalized = normalizeToolName(localIntent.toolName) || localIntent.toolName;
      toolExecution = {
        actionLogId: params.operationId || `offline_${Date.now()}`,
        status: "executed",
        toolName: normalized,
        languageDetected: language,
        providerUsed: "OfflineRuleEngine",
        layerUsed: "layer1_offline",
        message: `[SYNC PENDING — offline mode] Queued action (${normalized}): ${localIntent.explanation}`,
        requiresConfirmation: localIntent.toolName === "deleteTask" || localIntent.toolName === "rescheduleAllPending",
        undoable: false,
        data: localIntent.args,
      };
    }
    if (toolExecution) {
      yield { type: "tool", execution: toolExecution };
    }
  }

  const pref = params.preference || "auto";
  const systemPrompt = buildSystemPrompt(context, language, toolExecution);

  let providerUsed = "OfflineRuleEngine";
  let layerUsed: AIProviderLayer = "layer1_offline";
  let modelUsed: string | undefined;
  let fullText = "";

  const tryOllama =
    pref !== "offline" &&
    pref !== "gemini" &&
    (!isCloudHostedServer() || Boolean(params.ollamaEndpoint && !/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(params.ollamaEndpoint)));
  const tryGemini = pref !== "offline" && pref !== "ollama" && getGeminiKeys().length > 0;

  let streamed = false;

  const order: Array<"ollama" | "gemini"> =
    pref === "gemini"
      ? ["gemini"]
      : pref === "ollama"
        ? ["ollama"]
        : isCloudHostedServer()
          ? ["gemini", "ollama"]
          : ["ollama", "gemini"];

  const initialLayer: AIProviderLayer =
    order[0] === "gemini" && tryGemini
      ? "layer3_gemini"
      : tryOllama
        ? "layer2_ollama"
        : "layer1_offline";

  yield {
    type: "meta",
    conversationId,
    languageDetected: language,
    providerUsed: order[0] === "gemini" && tryGemini ? "GeminiCloud" : tryOllama ? "OllamaLocal" : "OfflineRuleEngine",
    layerUsed: initialLayer,
    modelUsed: order[0] === "gemini" && tryGemini ? getGeminiModel() : tryOllama ? getDefaultOllamaModel() : undefined,
    offlineMode,
    syncPending: offlineMode && Boolean(toolExecution),
  };

  for (const candidate of order) {
    if (streamed) break;
    if (candidate === "ollama" && tryOllama) {
      const endpoint = params.ollamaEndpoint || getDefaultOllamaBaseUrl();
      const model = getDefaultOllamaModel();
      const gen = streamFromOllama(endpoint, model, systemPrompt, context.recentMessages, cleanMessage);
      while (true) {
        const next = await gen.next();
        if (next.done) {
          if (next.value === true && fullText.trim()) {
            streamed = true;
            providerUsed = "OllamaLocal";
            layerUsed = "layer2_ollama";
            modelUsed = model;
          }
          break;
        }
        fullText += next.value;
        yield { type: "token", delta: next.value };
      }
    } else if (candidate === "gemini" && tryGemini) {
      const gen = streamFromGemini(systemPrompt, context.recentMessages, cleanMessage);
      while (true) {
        const next = await gen.next();
        if (next.done) {
          if (next.value?.ok && fullText.trim()) {
            streamed = true;
            providerUsed = "GeminiCloud";
            layerUsed = "layer3_gemini";
            modelUsed = next.value.model;
          }
          break;
        }
        fullText += next.value;
        yield { type: "token", delta: next.value };
      }
    }
  }

  if (!streamed) {
    fullText = buildOfflineConversationalReply(cleanMessage, language, context, toolExecution, offlineMode);
    const words = fullText.split(/(\s+)/);
    for (let i = 0; i < words.length; i += 4) {
      yield { type: "token", delta: words.slice(i, i + 4).join("") };
    }
  }

  let assistantMessageId: string | undefined;
  if (dbReady) {
    try {
      await AIMessageModel.create({
        conversationId,
        role: "user",
        content: cleanMessage,
        languageDetected: language,
      });
      const assistantDoc = await AIMessageModel.create({
        conversationId,
        role: "assistant",
        content: fullText,
        languageDetected: language,
        layerUsed,
        modelUsed: modelUsed || "",
        toolCalls: toolExecution
          ? [
            {
              toolName: toolExecution.toolName,
              status: toolExecution.status,
              actionLogId: toolExecution.actionLogId,
              message: toolExecution.message,
              undoable: toolExecution.undoable,
              requiresConfirmation: toolExecution.requiresConfirmation,
            },
          ]
          : [],
      });
      assistantMessageId = String(assistantDoc._id);
      await AIConversationModel.findOneAndUpdate(
        { conversationId },
        { $set: { lastMessageAt: new Date() } }
      ).catch(() => null);
    } catch {
      // non-fatal persistence failure
    }
  }

  yield {
    type: "done",
    fullText,
    conversationId,
    messageId: assistantMessageId,
    providerUsed,
    layerUsed,
  };
}
