import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { streamCompanionReply } from "@/lib/ai/companion";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { checkRateLimit } from "@/lib/security/rateLimit";

const chatSchema = z.object({
  message: z.string().min(1).max(4000),
  conversationId: z.string().max(100).optional(),
  preference: z.enum(["auto", "offline", "ollama", "gemini"]).optional(),
  ollamaEndpoint: z.string().max(200).optional(),
  operationId: z.string().max(120).optional(),
  stream: z.boolean().optional().default(true),
  clientMemories: z
    .array(
      z.object({
        id: z.string(),
        category: z.enum(["preference", "study_goal", "schedule", "instruction", "context"]),
        key: z.string(),
        content: z.string(),
        source: z.enum(["auto", "manual"]),
      })
    )
    .optional(),
  clientHistory: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(4000),
      })
    )
    .optional(),
});

export async function POST(request: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const rate = checkRateLimit(`ai-chat:${auth.device.deviceId}`, 45, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many AI chat messages. Please slow down.", retryAfterSeconds: rate.retryAfterSeconds },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid chat payload", details: parsed.error.flatten() }, { status: 400 });
  }

  const {
    message,
    conversationId,
    preference,
    ollamaEndpoint,
    operationId,
    stream,
    clientMemories,
    clientHistory,
  } = parsed.data;

  // Non-streaming JSON mode (helpful for simple clients/scripts)
  if (!stream) {
    const events: unknown[] = [];
    let fullText = "";
    let finalMeta: Record<string, unknown> = {};
    for await (const ev of streamCompanionReply({
      message,
      conversationId,
      preference,
      ollamaEndpoint,
      operationId,
      clientMemories,
      clientHistory,
    })) {
      if (ev.type === "token") {
        fullText += ev.delta;
      } else {
        events.push(ev);
        if (ev.type === "meta" || ev.type === "done") {
          finalMeta = { ...finalMeta, ...ev };
        }
      }
    }
    return NextResponse.json({ ok: true, reply: fullText, ...finalMeta, events });
  }

  const encoder = new TextEncoder();
  const readable = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of streamCompanionReply({
          message,
          conversationId,
          preference,
          ollamaEndpoint,
          operationId,
          deviceId: auth.device.deviceId,
          clientMemories,
          clientHistory,
        })) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        }
      } catch (err) {
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              type: "error",
              error: err instanceof Error ? err.message : "Stream error",
            })}\n\n`
          )
        );
      } finally {
        controller.close();
      }
    },
  });

  return new NextResponse(readable, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
