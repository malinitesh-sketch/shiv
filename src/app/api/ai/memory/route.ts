import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { containsSensitiveSecret } from "@/lib/ai/companion";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { connectDB } from "@/lib/db/connect";
import { AIMemoryModel } from "@/lib/db/models";
import { checkRateLimit } from "@/lib/security/rateLimit";

const memoryCreateSchema = z.object({
  category: z.enum(["preference", "study_goal", "schedule", "instruction", "context"]).default("preference"),
  key: z.string().min(2).max(100).optional(),
  content: z.string().min(2).max(600),
});

const memoryPatchSchema = z.object({
  id: z.string().min(1),
  category: z.enum(["preference", "study_goal", "schedule", "instruction", "context"]).optional(),
  content: z.string().min(2).max(600),
});

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({ offlineMode: true, memories: [] });
  }

  await connectDB();
  const docs = await AIMemoryModel.find({ active: { $ne: false } }).sort({ updatedAt: -1 }).limit(50).lean();
  return NextResponse.json({
    offlineMode: false,
    memories: docs.map((m) => {
      const updatedAt = (m as { updatedAt?: Date }).updatedAt;
      return {
        id: String(m._id),
        category: m.category,
        key: m.key,
        content: m.content,
        source: m.source,
        updatedAt: updatedAt ? new Date(updatedAt).toISOString() : undefined,
      };
    }),
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const rate = checkRateLimit(`ai-memory:${auth.device.deviceId}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const parsed = memoryCreateSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid memory payload" }, { status: 400 });
  }

  if (containsSensitiveSecret(parsed.data.content)) {
    return NextResponse.json({ error: "Do not store passwords, API keys, or secrets in AI memory." }, { status: 400 });
  }

  const key =
    parsed.data.key ||
    `${parsed.data.category}_${parsed.data.content.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 28)}_${Date.now().toString(36)}`;

  if (!auth.databaseAvailable) {
    return NextResponse.json({
      offlineMode: true,
      memory: {
        id: `local_mem_${Date.now().toString(36)}`,
        category: parsed.data.category,
        key,
        content: parsed.data.content,
        source: "manual",
        updatedAt: new Date().toISOString(),
      },
    });
  }

  await connectDB();
  const doc = await AIMemoryModel.findOneAndUpdate(
    { key },
    { $set: { category: parsed.data.category, content: parsed.data.content, source: "manual", active: true } },
    { upsert: true, new: true }
  );
  const updatedAt = (doc as { updatedAt?: Date }).updatedAt;

  return NextResponse.json({
    offlineMode: false,
    memory: {
      id: String(doc._id),
      category: doc.category,
      key: doc.key,
      content: doc.content,
      source: doc.source,
      updatedAt: updatedAt ? new Date(updatedAt).toISOString() : undefined,
    },
  });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const parsed = memoryPatchSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });
  }
  if (containsSensitiveSecret(parsed.data.content)) {
    return NextResponse.json({ error: "Sensitive secrets cannot be stored in AI memory." }, { status: 400 });
  }

  if (!auth.databaseAvailable) {
    return NextResponse.json({ offlineMode: true, updated: true });
  }

  await connectDB();
  const update: Record<string, unknown> = { content: parsed.data.content };
  if (parsed.data.category) update.category = parsed.data.category;

  const doc = await AIMemoryModel.findByIdAndUpdate(parsed.data.id, { $set: update }, { new: true });
  if (!doc) {
    return NextResponse.json({ error: "Memory item not found" }, { status: 404 });
  }
  const updatedAt = (doc as { updatedAt?: Date }).updatedAt;

  return NextResponse.json({
    offlineMode: false,
    memory: {
      id: String(doc._id),
      category: doc.category,
      key: doc.key,
      content: doc.content,
      source: doc.source,
      updatedAt: updatedAt ? new Date(updatedAt).toISOString() : undefined,
    },
  });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const id = request.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Memory id required" }, { status: 400 });
  }

  if (!auth.databaseAvailable) {
    return NextResponse.json({ offlineMode: true, deleted: true });
  }

  await connectDB();
  await AIMemoryModel.findByIdAndDelete(id);
  return NextResponse.json({ offlineMode: false, deleted: true });
}
