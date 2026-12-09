export type SupportedLanguage = "English" | "Gujarati" | "Hinglish" | "Mixed";

export type AIProviderPreference = "auto" | "offline" | "ollama" | "gemini";

export type AIProviderLayer = "layer1_offline" | "layer2_ollama" | "layer3_gemini";

export type AIStatusState =
  | "OFFLINE ENGINE ACTIVE"
  | "OLLAMA CONNECTED"
  | "GEMINI AVAILABLE"
  | "FALLBACK MODE"
  | "SYNC PENDING"
  | "PROVIDER ERROR";

export type ToolName =
  | "createTask"
  | "updateTask"
  | "completeTask"
  | "rescheduleTask"
  | "rescheduleAllPending"
  | "deleteTask"
  | "getTasks"
  | "getPendingTasks"
  | "getDailyPlan"
  | "getProgress"
  | "suggestSchedule"
  | "createReminder"
  | "createAssignment"
  | "recordLeetCodeProgress"
  | "recordCodeChefProgress"
  | "createLearningGap"
  | "updateSyllabusProgress"
  | "generateDailyPlan"
  | "generateWeeklyReport"
  | "toggleExamMode"
  | "analyzeProductivity";

const TOOL_ALIASES: Record<string, ToolName> = {
  create_task: "createTask",
  update_task: "updateTask",
  complete_task: "completeTask",
  reschedule_task: "rescheduleTask",
  reschedule_all_pending: "rescheduleAllPending",
  delete_task: "deleteTask",
  get_tasks: "getTasks",
  get_pending_tasks: "getPendingTasks",
  get_daily_plan: "getDailyPlan",
  create_daily_plan: "generateDailyPlan",
  generate_daily_plan: "generateDailyPlan",
  get_progress: "getProgress",
  suggest_schedule: "suggestSchedule",
  create_reminder: "createReminder",
};

export function normalizeToolName(raw: string): ToolName | null {
  const trimmed = raw.trim();
  if (trimmed in TOOL_ALIASES) return TOOL_ALIASES[trimmed];
  const valid: Set<string> = new Set([
    "createTask",
    "updateTask",
    "completeTask",
    "rescheduleTask",
    "rescheduleAllPending",
    "deleteTask",
    "getTasks",
    "getPendingTasks",
    "getDailyPlan",
    "getProgress",
    "suggestSchedule",
    "createReminder",
    "createAssignment",
    "recordLeetCodeProgress",
    "recordCodeChefProgress",
    "createLearningGap",
    "updateSyllabusProgress",
    "generateDailyPlan",
    "generateWeeklyReport",
    "toggleExamMode",
    "analyzeProductivity",
  ]);
  return valid.has(trimmed) ? (trimmed as ToolName) : null;
}

export interface ParsedIntent {
  languageDetected: SupportedLanguage;
  providerUsed: "llm" | "rule-based-fallback";
  layerUsed: AIProviderLayer;
  modelUsed: string;
  fallbackReason?: string;
  toolName: ToolName;
  args: Record<string, unknown>;
  explanation: string;
}

export interface ProviderHealthSnapshot {
  overallState: AIStatusState;
  activePreference: AIProviderPreference;
  layer1: {
    available: boolean;
    label: string;
  };
  layer2Ollama: {
    available: boolean;
    endpoint: string;
    model: string;
    configured: boolean;
    modelsFound: string[];
    error?: string;
  };
  layer3Gemini: {
    available: boolean;
    configured: boolean;
    model: string;
    keyCount: number;
    error?: string;
  };
  checkedAt: string;
}
