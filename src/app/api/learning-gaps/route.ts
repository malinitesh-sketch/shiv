import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { LearningGapModel, TaskModel } from "@/lib/db/models";
import { getISTDateString } from "@/lib/utils";

const gapSchema = z.object({
  area: z.enum(["DSA", "DAA", "Java", "Python", "DBMS", "CN", "PSNM", "QR", "Other"]).default("DSA"),
  topic: z.string().min(2).max(160),
  description: z.string().max(1500).default(""),
  severity: z.enum(["low", "medium", "high"]).default("medium"),
  createRevisionTask: z.boolean().default(true),
});

const patchSchema = z.object({
  id: z.string(),
  status: z.enum(["open", "revising", "resolved"]).optional(),
  revisionCount: z.number().int().min(0).optional(),
  severity: z.enum(["low", "medium", "high"]).optional(),
});

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({ gaps: [], offlineMode: true });
  }

  const gaps = await LearningGapModel.find().sort({ status: 1, severity: -1, createdAt: -1 });
  return NextResponse.json({ gaps });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = gapSchema.parse(await req.json());
    let linkedTaskId: string | undefined;
    if (body.createRevisionTask) {
      const task = await TaskModel.create({
        title: `Revise ${body.area}: ${body.topic}`,
        description: body.description,
        category: "revision",
        priority: body.severity === "high" ? "high" : "medium",
        status: "pending",
        scheduledDate: getISTDateString(1),
        estimatedMinutes: 45,
        source: "manual",
      });
      linkedTaskId = String(task._id);
    }

    const gap = await LearningGapModel.create({
      area: body.area,
      topic: body.topic,
      description: body.description,
      severity: body.severity,
      status: "open",
      nextReviewDate: getISTDateString(1),
      linkedTaskId,
    });
    return NextResponse.json({ gap }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid learning gap" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = patchSchema.parse(await req.json());
    const { id, ...rest } = body;
    const gap = await LearningGapModel.findByIdAndUpdate(id, rest, { new: true });
    if (!gap) return NextResponse.json({ error: "Learning gap not found" }, { status: 404 });
    return NextResponse.json({ gap });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 400 }
    );
  }
}
