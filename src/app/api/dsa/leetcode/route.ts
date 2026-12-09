import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { LeetCodeProblemModel } from "@/lib/db/models";

const lcSchema = z.object({
  problemNumber: z.number().int().min(1).max(10000),
  title: z.string().max(150).optional(),
  topic: z.string().max(80).default("General"),
  difficulty: z.enum(["Easy", "Medium", "Hard"]).default("Easy"),
  status: z.enum(["discussed", "planned", "attempted", "solved", "needs_revision"]).default("planned"),
  language: z.enum(["Java", "Python"]).default("Java"),
  timeTakenMinutes: z.number().int().min(1).max(300).optional(),
  mistakes: z.string().max(500).optional(),
  notes: z.string().max(1500).optional(),
  url: z.string().max(300).optional(),
});

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({ problems: [], offlineMode: true });
  }

  const problems = await LeetCodeProblemModel.find().sort({ updatedAt: -1 });
  return NextResponse.json({ problems });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = lcSchema.parse(await req.json());
    const problem = await LeetCodeProblemModel.findOneAndUpdate(
      { problemNumber: body.problemNumber },
      {
        ...body,
        title: body.title?.trim() || `LeetCode #${body.problemNumber}`,
        solvedAt: body.status === "solved" ? new Date() : undefined,
      },
      { upsert: true, new: true }
    );
    return NextResponse.json({ problem }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid LeetCode entry" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
  await LeetCodeProblemModel.findByIdAndDelete(id);
  return NextResponse.json({ ok: true });
}
