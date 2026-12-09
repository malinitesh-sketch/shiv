import { classifyDropContent, type AnalyzedDropItem } from "./dropZone";
import {
  analyzeDropWithGemini,
  checkGeminiHealth,
  getGeminiKeys,
  getGeminiModel,
  isGeminiConfigured,
  runGeminiDeepAnalysis,
  runGeminiIntentParse,
} from "./gemini";
import {
  isBasicDeterministicCommand,
  parseLayer1Offline,
} from "./layer1RuleEngine";
import {
  checkOllamaHealth,
  getDefaultOllamaBaseUrl,
  getDefaultOllamaModel,
  runOllamaDeepAnalysis,
  runOllamaIntentParse,
} from "./ollama";
import type {
  AIProviderPreference,
  AIStatusState,
  ParsedIntent,
  ProviderHealthSnapshot,
} from "./types";

export class AIProviderManager {
  async getHealthSnapshot(options?: {
    ollamaEndpoint?: string;
    preference?: AIProviderPreference;
    liveGeminiCheck?: boolean;
  }): Promise<ProviderHealthSnapshot> {
    const preference = options?.preference || "auto";
    const endpoint = options?.ollamaEndpoint || getDefaultOllamaBaseUrl();

    const [ollamaHealth, geminiHealth] = await Promise.all([
      checkOllamaHealth(endpoint),
      options?.liveGeminiCheck
        ? checkGeminiHealth()
        : Promise.resolve({
            available: isGeminiConfigured(),
            configured: isGeminiConfigured(),
            model: getGeminiModel(),
            keyCount: getGeminiKeys().length,
          }),
    ]);

    let overallState: AIStatusState = "FALLBACK MODE";
    if (preference === "offline") {
      overallState = "OFFLINE ENGINE ACTIVE";
    } else if (preference === "ollama") {
      overallState = ollamaHealth.available ? "OLLAMA CONNECTED" : "PROVIDER ERROR";
    } else if (preference === "gemini") {
      overallState = geminiHealth.available ? "GEMINI AVAILABLE" : "PROVIDER ERROR";
    } else {
      if (ollamaHealth.available) overallState = "OLLAMA CONNECTED";
      else if (geminiHealth.available) overallState = "GEMINI AVAILABLE";
      else overallState = "OFFLINE ENGINE ACTIVE";
    }

    return {
      overallState,
      activePreference: preference,
      layer1: {
        available: true,
        label: "Offline Multilingual Rule Engine (EN/GU/Hinglish)",
      },
      layer2Ollama: {
        available: ollamaHealth.available,
        endpoint: ollamaHealth.endpoint,
        model: ollamaHealth.model,
        configured: Boolean(endpoint),
        modelsFound: ollamaHealth.modelsFound,
        error: ollamaHealth.error,
      },
      layer3Gemini: geminiHealth,
      checkedAt: new Date().toISOString(),
    };
  }

  async parseInstruction(
    rawInstruction: string,
    options?: {
      preference?: AIProviderPreference;
      ollamaEndpoint?: string;
      ollamaModel?: string;
      contextSummary?: string;
    }
  ): Promise<ParsedIntent> {
    const preference = options?.preference || "auto";

    if (preference === "offline") {
      return parseLayer1Offline(rawInstruction);
    }

    if (preference === "ollama") {
      const ollamaRes = await runOllamaIntentParse(rawInstruction, {
        endpoint: options?.ollamaEndpoint,
        model: options?.ollamaModel,
        contextSummary: options?.contextSummary,
      });
      if (ollamaRes) return ollamaRes;
      const fallback = parseLayer1Offline(rawInstruction);
      fallback.fallbackReason = "Local Ollama unreachable; fell back to Layer 1 Offline Engine.";
      return fallback;
    }

    if (preference === "gemini") {
      const geminiRes = await runGeminiIntentParse(rawInstruction);
      if (geminiRes) return geminiRes;
      const fallback = parseLayer1Offline(rawInstruction);
      fallback.fallbackReason = "Gemini unavailable or unconfigured; fell back to Layer 1 Offline Engine.";
      return fallback;
    }

    // Automatic routing:
    // Basic deterministic commands -> Layer 1 first (fast, offline-capable, predictable)
    if (isBasicDeterministicCommand(rawInstruction)) {
      return parseLayer1Offline(rawInstruction);
    }

    // Deep reasoning / complex instructions -> Layer 2 Ollama first, Layer 3 Gemini fallback, Layer 1 final fallback
    const ollamaRes = await runOllamaIntentParse(rawInstruction, {
      endpoint: options?.ollamaEndpoint,
      model: options?.ollamaModel,
      contextSummary: options?.contextSummary,
    });
    if (ollamaRes) return ollamaRes;

    const geminiRes = await runGeminiIntentParse(rawInstruction);
    if (geminiRes) {
      geminiRes.fallbackReason = "Ollama unreachable; routed to Gemini Layer 3.";
      return geminiRes;
    }

    const fallback = parseLayer1Offline(rawInstruction);
    fallback.fallbackReason = "Ollama and Gemini unavailable; executed with Layer 1 Rule Engine.";
    return fallback;
  }

  async analyzeDropZone(params: {
    inputType: "text" | "image" | "pdf" | "link" | "code";
    rawContent: string;
    fileName?: string;
    inlineFile?: { mimeType: string; base64Data: string };
    preference?: AIProviderPreference;
  }): Promise<{
    analysis: AnalyzedDropItem;
    layerUsed: "layer1_offline" | "layer3_gemini";
    modelUsed: string;
  }> {
    const preference = params.preference || "auto";

    // Route image, PDF, or complex Drop Zone inputs to Gemini Layer 3 when available and permitted
    const shouldTryGemini =
      preference !== "offline" &&
      preference !== "ollama" &&
      isGeminiConfigured() &&
      (params.inputType === "image" ||
        params.inputType === "pdf" ||
        params.rawContent.length > 300 ||
        preference === "gemini");

    if (shouldTryGemini) {
      const geminiResult = await analyzeDropWithGemini({
        inputType: params.inputType,
        rawContent: params.rawContent,
        fileName: params.fileName,
        inlineFile: params.inlineFile,
      });
      if (geminiResult) {
        return {
          analysis: geminiResult,
          layerUsed: "layer3_gemini",
          modelUsed: getGeminiModel(),
        };
      }
    }

    return {
      analysis: classifyDropContent({
        inputType: params.inputType,
        rawContent: params.rawContent,
        fileName: params.fileName,
      }),
      layerUsed: "layer1_offline",
      modelUsed: "layer1-drop-classifier",
    };
  }

  async generateDeepInsight(
    prompt: string,
    options?: {
      preference?: AIProviderPreference;
      ollamaEndpoint?: string;
      ollamaModel?: string;
    }
  ): Promise<{ text: string; layerUsed: string; modelUsed: string } | null> {
    const preference = options?.preference || "auto";
    if (preference === "offline") return null;

    if (preference === "auto" || preference === "ollama") {
      const ollama = await runOllamaDeepAnalysis(prompt, {
        endpoint: options?.ollamaEndpoint,
        model: options?.ollamaModel,
      });
      if (ollama) {
        return { text: ollama.text, layerUsed: "layer2_ollama", modelUsed: ollama.model };
      }
    }

    if (preference === "auto" || preference === "gemini") {
      const gemini = await runGeminiDeepAnalysis(prompt);
      if (gemini) {
        return { text: gemini.text, layerUsed: "layer3_gemini", modelUsed: gemini.model };
      }
    }

    return null;
  }
}

export const aiProviderManager = new AIProviderManager();
