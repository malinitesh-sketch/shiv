import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { DSA_TOPICS, JAVA_TOPICS, PYTHON_TOPICS } from "@/lib/db/academicDefaults";
import { RoadmapTopicModel } from "@/lib/db/models";

const addTopicSchema = z.object({
  track: z.enum(["dsa", "python", "java"]),
  topic: z.string().min(2).max(120),
  category: z.string().max(60).default("Custom"),
  notes: z.string().max(1000).optional(),
});

const patchSchema = z.object({
  id: z.string(),
  theoryDone: z.boolean().optional(),
  implementationDone: z.boolean().optional(),
  questionsAttempted: z.number().int().min(0).optional(),
  questionsSolved: z.number().int().min(0).optional(),
  revisionNeeded: z.boolean().optional(),
  notes: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const track = req.nextUrl.searchParams.get("track");
  if (!auth.databaseAvailable) {
    const all = [
      ...DSA_TOPICS.map((t, i) => ({
        _id: `dsa_${i}`,
        track: "dsa",
        order: t.order,
        topic: t.topic,
        category: t.category,
        theoryDone: t.theoryDone,
        implementationDone: false,
        questionsAttempted: 0,
        questionsSolved: 0,
        revisionNeeded: Boolean(t.revisionNeeded),
        notes: t.notes || "",
      })),
      ...PYTHON_TOPICS.map((topic, i) => ({
        _id: `py_${i}`,
        track: "python",
        order: i + 1,
        topic,
        category: "Python & FastAPI",
        theoryDone: false,
        implementationDone: false,
        questionsAttempted: 0,
        questionsSolved: 0,
        revisionNeeded: false,
        notes: "",
      })),
      ...JAVA_TOPICS.map((topic, i) => ({
        _id: `java_${i}`,
        track: "java",
        order: i + 1,
        topic,
        category: "Advanced Java",
        theoryDone: false,
        implementationDone: false,
        questionsAttempted: 0,
        questionsSolved: 0,
        revisionNeeded: false,
        notes: "",
      })),
    ];
    return NextResponse.json({
      topics: track ? all.filter((t) => t.track === track) : all,
      offlineMode: true,
    });
  }

  const filter = track ? { track } : {};
  const topics = await RoadmapTopicModel.find(filter).sort({ track: 1, order: 1 });
  return NextResponse.json({ topics });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = addTopicSchema.parse(await req.json());
    const maxOrder = await RoadmapTopicModel.countDocuments({ track: body.track });
    const topic = await RoadmapTopicModel.create({
      ...body,
      order: maxOrder + 1,
    });
    return NextResponse.json({ topic }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add roadmap topic" },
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
    const topic = await RoadmapTopicModel.findByIdAndUpdate(id, rest, { new: true });
    if (!topic) return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    return NextResponse.json({ topic });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 400 }
    );
  }
}
