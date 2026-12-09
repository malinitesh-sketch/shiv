import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { connectDB } from "@/lib/db/connect";
import { AIConversationModel, AIMessageModel } from "@/lib/db/models";
import { checkRateLimit } from "@/lib/security/rateLimit";

const createConvSchema = z.object({
  title: z.string().min(1).max(140).optional(),
});

export async function GET(request: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({
      offlineMode: true,
      conversations: [],
      messages: [],
    });
  }

  await connectDB();
  const conversationId = request.nextUrl.searchParams.get("conversationId");

  if (conversationId) {
    const messages = await AIMessageModel.find({ conversationId }).sort({ createdAt: 1 }).limit(120).lean();
    return NextResponse.json({
      offlineMode: false,
      conversationId,
      messages: messages.map((m) => {
        const firstTool = Array.isArray(m.toolCalls) && m.toolCalls.length > 0 ? m.toolCalls[0] : undefined;
        const createdAt = (m as { createdAt?: Date }).createdAt;
        return {
          id: String(m._id),
          conversationId: m.conversationId,
          role: m.role,
          content: m.content,
          languageDetected: m.languageDetected,
          layerUsed: m.layerUsed,
          modelUsed: m.modelUsed,
          tool: firstTool
            ? {
                toolName: firstTool.toolName,
                status: firstTool.status,
                actionLogId: firstTool.actionLogId,
                message: firstTool.message,
                undoable: firstTool.undoable,
                requiresConfirmation: firstTool.requiresConfirmation,
              }
            : undefined,
          createdAt: createdAt ? new Date(createdAt).toISOString() : new Date().toISOString(),
        };
      }),
    });
  }

  const conversations = await AIConversationModel.find({})
    .sort({ lastMessageAt: -1 })
    .limit(40)
    .lean();

  return NextResponse.json({
    offlineMode: false,
    conversations: conversations.map((c) => ({
      id: c.conversationId,
      title: c.title,
      summary: c.summary,
      lastMessageAt: c.lastMessageAt,
    })),
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const rate = checkRateLimit(`ai-conv:${auth.device.deviceId}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const parsed = createConvSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid conversation payload" }, { status: 400 });
  }

  const conversationId = `conv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  if (!auth.databaseAvailable) {
    return NextResponse.json({
      offlineMode: true,
      conversation: {
        id: conversationId,
        title: parsed.data.title || "New Study Chat",
        lastMessageAt: new Date().toISOString(),
      },
    });
  }

  await connectDB();
  const conv = await AIConversationModel.create({
    conversationId,
    deviceId: auth.device.deviceId,
    title: parsed.data.title || "New Study Chat",
    lastMessageAt: new Date(),
  });

  return NextResponse.json({
    offlineMode: false,
    conversation: {
      id: conv.conversationId,
      title: conv.title,
      lastMessageAt: conv.lastMessageAt,
    },
  });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const id = request.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Conversation id required" }, { status: 400 });
  }

  if (!auth.databaseAvailable) {
    return NextResponse.json({ offlineMode: true, deleted: true });
  }

  await connectDB();
  await Promise.all([
    AIConversationModel.findOneAndDelete({ conversationId: id }),
    AIMessageModel.deleteMany({ conversationId: id }),
  ]);

  return NextResponse.json({ offlineMode: false, deleted: true });
}
