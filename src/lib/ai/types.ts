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
  | "createAssignment"
  | "recordLeetCodeProgress"
  | "recordCodeChefProgress"
  | "createLearningGap"
  | "updateSyllabusProgress"
  | "generateDailyPlan"
  | "generateWeeklyReport"
  | "toggleExamMode"
  | "analyzeProductivity";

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
