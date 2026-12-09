import { z } from "zod";
import { getISTDateString } from "@/lib/utils";
import type { ParsedIntent, ToolName } from "./types";
import { detectLanguage } from "./layer1RuleEngine";

export function getDefaultOllamaBaseUrl(): string {
  return process.env.OLLAMA_BASE_URL || "http://localhost:11434";
}

export function getDefaultOllamaModel(): string {
  return process.env.OLLAMA_MODEL || "qwen2.5:7b";
}

/**
 * Ensures Ollama endpoints remain private (loopback, LAN RFC1918, or Tailscale CGNAT).
 */
export function isPrivateOllamaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") return true;
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    return false;
  } catch {
    return false;
  }
}

const ollamaIntentSchema = z.object({
  languageDetected: z.enum(["English", "Gujarati", "Hinglish", "Mixed"]).optional(),
  toolName: z.enum([
    "createTask",
    "updateTask",
    "completeTask",
    "rescheduleTask",
    "rescheduleAllPending",
    "deleteTask",
    "createAssignment",
    "recordLeetCodeProgress",
    "recordCodeChefProgress",
    "createLearningGap",
    "updateSyllabusProgress",
    "generateDailyPlan",
    "generateWeeklyReport",
    "toggleExamMode",
    "analyzeProductivity",
  ]),
  args: z.record(z.unknown()).default({}),
  explanation: z.string().min(1).max(400),
});

export interface OllamaHealthResult {
  available: boolean;
  endpoint: string;
  model: string;
  modelsFound: string[];
  error?: string;
}

export function isCloudHostedServer(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.RAILWAY_ENVIRONMENT ||
      process.env.FLY_APP_NAME ||
      process.env.RENDER
  );
}

function isLoopbackOllamaUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

export async function checkOllamaHealth(customEndpoint?: string): Promise<OllamaHealthResult> {
  const endpoint = (customEndpoint || getDefaultOllamaBaseUrl()).replace(/\/+$/, "");
  const model = getDefaultOllamaModel();

  if (isCloudHostedServer() && isLoopbackOllamaUrl(endpoint)) {
    return {
      available: false,
      endpoint,
      model,
      modelsFound: [],
      error: "Local laptop Ollama is not reachable from cloud hosting; remote requests route to Gemini / Offline Rule Engine.",
    };
  }

  if (!isPrivateOllamaUrl(endpoint)) {
    return {
      available: false,
      endpoint,
      model,
      modelsFound: [],
      error: "Blocked non-private Ollama endpoint. Only localhost or private LAN/Tailscale IPs are permitted.",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${endpoint}/api/tags`, {
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      return {
        available: false,
        endpoint,
        model,
        modelsFound: [],
        error: `Ollama HTTP ${res.status}`,
      };
    }
    const json = (await res.json()) as { models?: Array<{ name: string }> };
    const modelsFound = (json.models || []).map((m) => m.name);
    return {
      available: true,
      endpoint,
      model,
      modelsFound,
    };
  } catch (err) {
    return {
      available: false,
      endpoint,
      model,
      modelsFound: [],
      error: err instanceof Error ? err.message : "Ollama unreachable",
    };
  } finally {
    clearTimeout(timer);
  }
}

const OLLAMA_TOOLS = [
  {
    type: "function",
    function: {
      name: "shiv_dispatch_action",
      description: "Dispatch a single validated study or productivity action in SHIV.",
      parameters: {
        type: "object",
        properties: {
          languageDetected: { type: "string", enum: ["English", "Gujarati", "Hinglish", "Mixed"] },
          toolName: {
            type: "string",
            enum: [
              "createTask",
              "updateTask",
              "completeTask",
              "rescheduleTask",
              "rescheduleAllPending",
              "deleteTask",
              "createAssignment",
              "recordLeetCodeProgress",
              "recordCodeChefProgress",
              "createLearningGap",
              "updateSyllabusProgress",
              "generateDailyPlan",
              "generateWeeklyReport",
              "toggleExamMode",
              "analyzeProductivity",
            ],
          },
          args: { type: "object" },
          explanation: { type: "string" },
        },
        required: ["toolName", "args", "explanation"],
      },
    },
  },
];

export async function runOllamaIntentParse(
  rawInstruction: string,
  options?: { endpoint?: string; model?: string; contextSummary?: string }
): Promise<ParsedIntent | null> {
  const endpoint = (options?.endpoint || getDefaultOllamaBaseUrl()).replace(/\/+$/, "");
  const model = options?.model || getDefaultOllamaModel();
  if (isCloudHostedServer() && isLoopbackOllamaUrl(endpoint)) return null;
  if (!isPrivateOllamaUrl(endpoint)) return null;

  const systemPrompt = `You are SHIV's local AI Study Manager for Div 4CSE4.
Convert the user's English, Gujarati, or Hinglish instruction into a single structured tool invocation.
Today in IST is ${getISTDateString(0)}.
Rules:
- Never mark LeetCode solved unless explicitly stated as solved/accepted/completed.
- Never invent deadlines or fabricated progress.
- Return ONLY JSON matching: {"languageDetected":"English|Gujarati|Hinglish|Mixed","toolName":"...","args":{...},"explanation":"..."}.
${options?.contextSummary ? `Study Context: ${options.contextSummary}` : ""}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);

  try {
    const res = await fetch(`${endpoint}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        format: "json",
        tools: OLLAMA_TOOLS,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: rawInstruction },
        ],
        options: { temperature: 0.1 },
      }),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      message?: {
        content?: string;
        tool_calls?: Array<{ function?: { name?: string; arguments?: Record<string, unknown> } }>;
      };
    };

    const toolArgs = data.message?.tool_calls?.[0]?.function?.arguments;
    const rawCandidate = toolArgs
      ? toolArgs
      : data.message?.content
        ? (JSON.parse(data.message.content) as unknown)
        : null;

    const validated = ollamaIntentSchema.safeParse(rawCandidate);
    if (!validated.success) return null;

    return {
      languageDetected: validated.data.languageDetected ?? detectLanguage(rawInstruction),
      providerUsed: "llm",
      layerUsed: "layer2_ollama",
      modelUsed: model,
      toolName: validated.data.toolName as ToolName,
      args: validated.data.args,
      explanation: validated.data.explanation,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function runOllamaDeepAnalysis(
  prompt: string,
  options?: { endpoint?: string; model?: string }
): Promise<{ text: string; model: string } | null> {
  const endpoint = (options?.endpoint || getDefaultOllamaBaseUrl()).replace(/\/+$/, "");
  const model = options?.model || getDefaultOllamaModel();
  if (isCloudHostedServer() && isLoopbackOllamaUrl(endpoint)) return null;
  if (!isPrivateOllamaUrl(endpoint)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18_000);
  try {
    const res = await fetch(`${endpoint}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          {
            role: "system",
            content:
              "You are SHIV, a focused CS academic & DSA mentor. Be concise, grounded strictly in provided facts, never invent stats, and protect healthy sleep (4:30 AM wake / 22:00 sleep).",
          },
          { role: "user", content: prompt },
        ],
        options: { temperature: 0.2 },
      }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { message?: { content?: string } };
    const text = json.message?.content?.trim();
    return text ? { text, model } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
