import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { StudySessionModel } from "@/lib/db/models";
import { getISTDateString } from "@/lib/utils";

const sessionSchema = z.object({
  taskId: z.string().optional(),
  taskTitle: z.string().min(1).max(200),
  subjectCode: z.string().optional(),
  mode: z.enum(["focus", "bus", "sunday_deep", "normal"]).default("focus"),
  durationMinutes: z.number().int().min(1).max(360),
  completed: z.boolean().default(true),
  notes: z.string().max(1000).optional(),
});

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({ sessions: [], todayMinutes: 0, todaySessionCount: 0, offlineMode: true });
  }

  const today = getISTDateString(0);
  const [sessions, todaySessions] = await Promise.all([
    StudySessionModel.find().sort({ startedAt: -1 }).limit(30),
    StudySessionModel.find({ date: today }),
  ]);

  const todayMinutes = todaySessions.reduce((acc, s) => acc + (s.durationMinutes || 0), 0);
  return NextResponse.json({
    sessions,
    todayMinutes,
    todaySessionCount: todaySessions.length,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = sessionSchema.parse(await req.json());
    const now = new Date();
    const startedAt = new Date(now.getTime() - body.durationMinutes * 60_000);
    const session = await StudySessionModel.create({
      ...body,
      startedAt,
      endedAt: now,
      date: getISTDateString(0),
    });
    return NextResponse.json({ session }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid study session" },
      { status: 400 }
    );
  }
}
