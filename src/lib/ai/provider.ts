import { getGeminiKeys, getGeminiModel, isGeminiConfigured } from "./gemini";
import { detectLanguage, parseLayer1Offline } from "./layer1RuleEngine";
import { aiProviderManager } from "./manager";
import { getDefaultOllamaBaseUrl, getDefaultOllamaModel } from "./ollama";
import type { AIProviderPreference, ParsedIntent } from "./types";

export type { ParsedIntent, SupportedLanguage, ToolName } from "./types";
export { detectLanguage };

export interface AIProviderStatus {
  mode: "llm" | "rule-based-fallback";
  providerName: string;
  connected: boolean;
  model: string;
  ollamaEndpoint: string;
  ollamaModel: string;
  geminiConfigured: boolean;
  geminiKeyCount: number;
}

export function getAIProviderStatus(): AIProviderStatus {
  const geminiConfigured = isGeminiConfigured();
  const geminiKeyCount = getGeminiKeys().length;
  if (geminiConfigured) {
    return {
      mode: "llm",
      providerName: "Hybrid AI (Rule + Ollama + Gemini)",
      connected: true,
      model: getGeminiModel(),
      ollamaEndpoint: getDefaultOllamaBaseUrl(),
      ollamaModel: getDefaultOllamaModel(),
      geminiConfigured: true,
      geminiKeyCount,
    };
  }
  return {
    mode: "rule-based-fallback",
    providerName: "Built-in Multilingual Rule Engine",
    connected: false,
    model: "layer1-rule-nlp-v2 (EN/GU/Hinglish)",
    ollamaEndpoint: getDefaultOllamaBaseUrl(),
    ollamaModel: getDefaultOllamaModel(),
    geminiConfigured: false,
    geminiKeyCount: 0,
  };
}

export function parseRuleBasedInstruction(rawInstruction: string): ParsedIntent {
  return parseLayer1Offline(rawInstruction);
}

export async function parseInstructionWithProvider(
  rawInstruction: string,
  options?: {
    preference?: AIProviderPreference;
    ollamaEndpoint?: string;
    contextSummary?: string;
  }
): Promise<ParsedIntent> {
  return aiProviderManager.parseInstruction(rawInstruction, options);
}
