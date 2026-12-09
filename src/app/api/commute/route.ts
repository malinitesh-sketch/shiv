import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { STARTER_COMMUTE_CARDS } from "@/lib/db/academicDefaults";
import { CommuteCardModel, LearningGapModel } from "@/lib/db/models";

const createCardSchema = z.object({
  area: z.string().min(1).max(40),
  topic: z.string().min(1).max(100),
  front: z.string().min(2).max(500),
  back: z.string().min(2).max(1500),
  kind: z.enum(["flashcard", "concept", "quiz"]).default("flashcard"),
  quizOptions: z.array(z.string()).default([]),
  correctOptionIndex: z.number().int().min(0).max(5).optional(),
});

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({ cards: STARTER_COMMUTE_CARDS, gaps: [], offlineMode: true });
  }

  const [cards, gaps] = await Promise.all([
    CommuteCardModel.find().sort({ reviewCount: 1, createdAt: -1 }),
    LearningGapModel.find({ status: { $in: ["open", "revising"] } }).limit(10),
  ]);

  return NextResponse.json({ cards, gaps });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = createCardSchema.parse(await req.json());
    const card = await CommuteCardModel.create({ ...body, offlineReady: true });
    return NextResponse.json({ card }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid card" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const { id } = (await req.json()) as { id?: string };
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  const card = await CommuteCardModel.findByIdAndUpdate(
    id,
    { $inc: { reviewCount: 1 }, lastReviewedAt: new Date() },
    { new: true }
  );
  return NextResponse.json({ card });
}
