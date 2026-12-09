import { z } from "zod";
import { getISTDateString } from "@/lib/utils";
import type { AnalyzedDropItem } from "./dropZone";
import { detectLanguage } from "./layer1RuleEngine";
import type { ParsedIntent, ToolName } from "./types";

const DEFAULT_GEMINI_MODEL = "gemini-3-flash-preview";

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL || process.env.AI_MODEL || DEFAULT_GEMINI_MODEL;
}

export function getGeminiKeys(): string[] {
  const list = (process.env.GEMINI_API_KEYS || "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  const primary = (process.env.GEMINI_API_KEY || "").trim();
  if (primary && !list.includes(primary)) {
    list.unshift(primary);
  }
  return list;
}

export function isGeminiConfigured(): boolean {
  return getGeminiKeys().length > 0;
}

const geminiIntentSchema = z.object({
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

const geminiDropSchema = z.object({
  classification: z.enum([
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
  ]),
  confidence: z.number().min(0).max(1),
  summary: z.string().min(1).max(300),
  extractedData: z.record(z.unknown()).default({}),
  missingInfo: z.array(z.string()).default([]),
  needsReview: z.boolean().default(true),
});

async function callGeminiWithRotation(
  parts: Array<Record<string, unknown>>,
  options?: { jsonMode?: boolean; timeoutMs?: number }
): Promise<{ text: string; model: string } | { error: string }> {
  const keys = getGeminiKeys();
  if (keys.length === 0) return { error: "GEMINI_API_KEY is not configured." };

  const model = getGeminiModel();
  let lastError = "Gemini request failed";

  for (const key of keys) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 15_000);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key,
          },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ role: "user", parts }],
            generationConfig: {
              temperature: 0.1,
              ...(options?.jsonMode ? { responseMimeType: "application/json" } : {}),
            },
          }),
        }
      );

      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        error?: { message?: string; code?: number };
      };

      if (res.ok) {
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) return { text, model };
        lastError = "Empty Gemini response";
      } else {
        lastError = `HTTP ${res.status}: ${json.error?.message || "Provider error"}`;
        // Rotate to next key on quota/rate/auth error
        if ([401, 403, 429, 500, 503].includes(res.status)) continue;
        break;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Network error";
    } finally {
      clearTimeout(timer);
    }
  }

  return { error: lastError };
}

export async function checkGeminiHealth(): Promise<{
  available: boolean;
  configured: boolean;
  model: string;
  keyCount: number;
  error?: string;
}> {
  const keys = getGeminiKeys();
  const model = getGeminiModel();
  if (keys.length === 0) {
    return { available: false, configured: false, model, keyCount: 0 };
  }

  const res = await callGeminiWithRotation([{ text: "Reply with OK" }], { timeoutMs: 5000 });
  if ("error" in res) {
    return {
      available: false,
      configured: true,
      model,
      keyCount: keys.length,
      error: res.error,
    };
  }
  return {
    available: true,
    configured: true,
    model: res.model,
    keyCount: keys.length,
  };
}

export async function runGeminiIntentParse(rawInstruction: string): Promise<ParsedIntent | null> {
  if (!isGeminiConfigured()) return null;

  const prompt = `You are SHIV's intent parser for a BTech CS student (English/Gujarati/Hinglish).
Map the user instruction to one JSON object:
{"languageDetected":"English|Gujarati|Hinglish|Mixed","toolName":"createTask|updateTask|completeTask|rescheduleTask|rescheduleAllPending|deleteTask|createAssignment|recordLeetCodeProgress|recordCodeChefProgress|createLearningGap|updateSyllabusProgress|generateDailyPlan|generateWeeklyReport|toggleExamMode|analyzeProductivity","args":{...},"explanation":"..."}
Today in IST is ${getISTDateString(0)}.
Rules: Never mark LeetCode solved unless explicitly solved/accepted/completed. Never invent dates.
Instruction: ${rawInstruction}`;

  const res = await callGeminiWithRotation([{ text: prompt }], { jsonMode: true, timeoutMs: 12_000 });
  if ("error" in res) return null;

  try {
    const parsed = geminiIntentSchema.safeParse(JSON.parse(res.text));
    if (!parsed.success) return null;
    return {
      languageDetected: parsed.data.languageDetected ?? detectLanguage(rawInstruction),
      providerUsed: "llm",
      layerUsed: "layer3_gemini",
      modelUsed: res.model,
      toolName: parsed.data.toolName as ToolName,
      args: parsed.data.args,
      explanation: parsed.data.explanation,
    };
  } catch {
    return null;
  }
}

export async function analyzeDropWithGemini(params: {
  inputType: "text" | "image" | "pdf" | "link" | "code";
  rawContent: string;
  fileName?: string;
  inlineFile?: { mimeType: string; base64Data: string };
}): Promise<AnalyzedDropItem | null> {
  if (!isGeminiConfigured()) return null;

  const prompt = `Analyze this student Drop Zone submission and classify it strictly into ONE of:
"Completed Work", "New Task", "Learning Gap", "Revision Requirement", "Assignment", "Project Idea", "Reference Material", "LeetCode Progress", "CodeChef Progress", "General Note".
Rules:
- Distinguish solved, attempted, planned, and discussed problems; NEVER mark solved without clear evidence.
- Never invent missing due dates or subjects; list missing details in "missingInfo" and set "needsReview": true.
- If this is a syllabus PDF/image, set extractedData.isSyllabus=true, extractedData.subjectCode, and extractedData.units=[{unitNumber,title,topics:[{title,subtopics}]}].
Return JSON: {"classification":"...","confidence":0.0-1.0,"summary":"...","extractedData":{...},"missingInfo":[],"needsReview":true|false}.
File: ${params.fileName || "none"} (${params.inputType}).
Text context: ${(params.rawContent || "").slice(0, 12000)}`;

  const parts: Array<Record<string, unknown>> = [{ text: prompt }];
  if (params.inlineFile && params.inlineFile.base64Data.length < 6_000_000) {
    parts.push({
      inlineData: {
        mimeType: params.inlineFile.mimeType,
        data: params.inlineFile.base64Data,
      },
    });
  }

  const res = await callGeminiWithRotation(parts, { jsonMode: true, timeoutMs: 20_000 });
  if ("error" in res) return null;

  try {
    const parsed = geminiDropSchema.safeParse(JSON.parse(res.text));
    if (!parsed.success) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export async function runGeminiDeepAnalysis(prompt: string): Promise<{ text: string; model: string } | null> {
  if (!isGeminiConfigured()) return null;
  const res = await callGeminiWithRotation(
    [
      {
        text: `You are SHIV, a concise CS academic & DSA mentor. Use only facts in the prompt; do not fabricate stats.\n\n${prompt}`,
      },
    ],
    { timeoutMs: 15_000 }
  );
  if ("error" in res) return null;
  return res;
}
