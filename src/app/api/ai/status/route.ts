import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { aiProviderManager } from "@/lib/ai/manager";
import { isPrivateOllamaUrl } from "@/lib/ai/ollama";
import { UserSettingsModel } from "@/lib/db/models";

const updateSchema = z.object({
  preferredAiProvider: z.enum(["auto", "offline", "ollama", "gemini"]).optional(),
  ollamaEndpoint: z.string().max(200).optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const liveGemini = req.nextUrl.searchParams.get("live") === "1";
  const settings = auth.databaseAvailable ? await UserSettingsModel.findOne({ key: "owner" }) : null;

  const health = await aiProviderManager.getHealthSnapshot({
    preference: settings?.preferredAiProvider || "auto",
    ollamaEndpoint: settings?.ollamaEndpoint || undefined,
    liveGeminiCheck: liveGemini,
  });

  return NextResponse.json({
    health,
    dbStatus: auth.databaseAvailable ? "DATABASE CONNECTED" : "OFFLINE MODE",
    databaseAvailable: auth.databaseAvailable,
  });
}

export async function PUT(req: NextRequest) {
  const auth = await requireAuthorizedDevice({ requireDatabase: true });
  if (!auth.ok) return auth.response;

  try {
    const body = updateSchema.parse(await req.json());
    if (body.ollamaEndpoint && body.ollamaEndpoint.trim() && !isPrivateOllamaUrl(body.ollamaEndpoint.trim())) {
      return NextResponse.json(
        {
          error:
            "Public internet Ollama endpoints are blocked for security. Use localhost or a private LAN/Tailscale IP.",
        },
        { status: 400 }
      );
    }

    const updated = await UserSettingsModel.findOneAndUpdate(
      { key: "owner" },
      {
        ...(body.preferredAiProvider ? { preferredAiProvider: body.preferredAiProvider } : {}),
        ...(body.ollamaEndpoint !== undefined ? { ollamaEndpoint: body.ollamaEndpoint.trim() } : {}),
      },
      { new: true, upsert: true }
    );

    const health = await aiProviderManager.getHealthSnapshot({
      preference: updated?.preferredAiProvider || "auto",
      ollamaEndpoint: updated?.ollamaEndpoint || undefined,
    });

    return NextResponse.json({ settings: updated, health });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update AI provider settings" },
      { status: 400 }
    );
  }
}
