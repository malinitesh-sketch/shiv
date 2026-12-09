import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { SyllabusUnitModel } from "@/lib/db/models";

const unitSchema = z.object({
  subjectCode: z.string().min(1),
  unitNumber: z.number().int().min(1).max(20),
  title: z.string().min(2).max(200),
  topics: z
    .array(
      z.object({
        title: z.string().min(1),
        subtopics: z.array(z.string()).default([]),
        status: z.enum(["not_started", "in_progress", "completed", "needs_revision"]).default("not_started"),
        notes: z.string().optional(),
      })
    )
    .default([]),
});

const patchTopicSchema = z.object({
  unitId: z.string(),
  topicIndex: z.number().int().min(0),
  status: z.enum(["not_started", "in_progress", "completed", "needs_revision"]),
  notes: z.string().optional(),
});

function computeCompletion(topics: Array<{ status: string }>): number {
  if (topics.length === 0) return 0;
  const done = topics.filter((t) => t.status === "completed").length;
  return Math.round((done / topics.length) * 100);
}

export async function GET(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({ units: [], offlineMode: true });
  }

  const subjectCode = req.nextUrl.searchParams.get("subjectCode");
  const filter = subjectCode ? { subjectCode: subjectCode.toUpperCase() } : {};
  const units = await SyllabusUnitModel.find(filter).sort({ subjectCode: 1, unitNumber: 1 });
  return NextResponse.json({ units });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = unitSchema.parse(await req.json());
    const unit = await SyllabusUnitModel.findOneAndUpdate(
      { subjectCode: body.subjectCode.toUpperCase(), unitNumber: body.unitNumber },
      {
        subjectCode: body.subjectCode.toUpperCase(),
        unitNumber: body.unitNumber,
        title: body.title,
        topics: body.topics,
        completionPercent: computeCompletion(body.topics),
        source: "manual",
      },
      { upsert: true, new: true }
    );
    return NextResponse.json({ unit }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid syllabus unit" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = patchTopicSchema.parse(await req.json());
    const unit = await SyllabusUnitModel.findById(body.unitId);
    if (!unit || !unit.topics[body.topicIndex]) {
      return NextResponse.json({ error: "Unit or topic not found" }, { status: 404 });
    }
    unit.topics[body.topicIndex].status = body.status;
    if (body.notes !== undefined) unit.topics[body.topicIndex].notes = body.notes;
    unit.completionPercent = computeCompletion(unit.topics);
    await unit.save();
    return NextResponse.json({ unit });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update topic" },
      { status: 400 }
    );
  }
}
