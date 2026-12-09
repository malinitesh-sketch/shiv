import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { DEFAULT_EXAMS } from "@/lib/db/academicDefaults";
import { ExamModel } from "@/lib/db/models";

const examSchema = z.object({
  subjectCode: z.string().min(1),
  subjectName: z.string().optional(),
  examType: z.enum(["weekly", "midterm", "practical", "final"]).default("midterm"),
  title: z.string().min(2).max(160),
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  syllabusUnitNumbers: z.array(z.number().int()).default([]),
  readinessScore: z.number().min(0).max(100).default(0),
  notes: z.string().optional(),
});

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({ exams: DEFAULT_EXAMS, offlineMode: true });
  }

  const exams = await ExamModel.find().sort({ examDate: 1 });
  return NextResponse.json({ exams });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = examSchema.parse(await req.json());
    const exam = await ExamModel.create({
      ...body,
      subjectCode: body.subjectCode.toUpperCase(),
    });
    return NextResponse.json({ exam }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid exam" },
      { status: 400 }
    );
  }
}
