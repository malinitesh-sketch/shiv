import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { runAIAgentCommand } from "@/lib/ai/agent";
import { aiProviderManager } from "@/lib/ai/manager";
import { getAIProviderStatus } from "@/lib/ai/provider";
import { AIActionLogModel, UserSettingsModel } from "@/lib/db/models";
import { checkRateLimit } from "@/lib/security/rateLimit";

const commandSchema = z.object({
  instruction: z.string().min(1).max(1500),
  preference: z.enum(["auto", "offline", "ollama", "gemini"]).optional(),
  ollamaEndpoint: z.string().max(200).optional(),
  operationId: z.string().max(120).optional(),
});

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    const health = await aiProviderManager.getHealthSnapshot({ preference: "auto" });
    return NextResponse.json({
      provider: getAIProviderStatus(),
      health,
      logs: [],
      offlineMode: true,
    });
  }

  const [logs, settings] = await Promise.all([
    AIActionLogModel.find().sort({ createdAt: -1 }).limit(30),
    UserSettingsModel.findOne({ key: "owner" }),
  ]);
  const health = await aiProviderManager.getHealthSnapshot({
    preference: settings?.preferredAiProvider || "auto",
    ollamaEndpoint: settings?.ollamaEndpoint || undefined,
  });

  return NextResponse.json({
    provider: getAIProviderStatus(),
    health,
    logs,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const rl = checkRateLimit(`ai:${auth.device.deviceId}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "AI rate limit exceeded. Wait a moment." }, { status: 429 });
  }

  try {
    const body = commandSchema.parse(await req.json());
    if (!auth.databaseAvailable) {
      return NextResponse.json({
        offlineMode: true,
        dbStatus: "OFFLINE MODE",
      });
    }
    const result = await runAIAgentCommand(body.instruction, {
      preference: body.preference,
      ollamaEndpoint: body.ollamaEndpoint,
      operationId: body.operationId,
    });
    return NextResponse.json({ result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Agent execution failed" },
      { status: 400 }
    );
  }
}
