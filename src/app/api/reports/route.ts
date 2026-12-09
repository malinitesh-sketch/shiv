import { NextResponse } from "next/server";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { generateAndSaveWeeklyReport } from "@/lib/ai/agent";
import {
  StudySessionModel,
  TaskModel,
  WeeklyReportModel,
} from "@/lib/db/models";
import { getISTDateString } from "@/lib/utils";

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    const last7Days = Array.from({ length: 7 }, (_, i) => getISTDateString(-6 + i));
    return NextResponse.json({
      reports: [],
      dailySeries: last7Days.map((date) => ({ date, completed: 0, pending: 0, focusMinutes: 0 })),
      offlineMode: true,
    });
  }

  const last7Days = Array.from({ length: 7 }, (_, i) => getISTDateString(-6 + i));
  const [reports, tasks7, sessions7] = await Promise.all([
    WeeklyReportModel.find().sort({ weekStart: -1 }).limit(6),
    TaskModel.find({ scheduledDate: { $in: last7Days } }),
    StudySessionModel.find({ date: { $in: last7Days } }),
  ]);

  const dailySeries = last7Days.map((date) => ({
    date,
    completed: tasks7.filter((t) => t.scheduledDate === date && t.status === "completed").length,
    pending: tasks7.filter((t) => t.scheduledDate === date && t.status !== "completed").length,
    focusMinutes: sessions7
      .filter((s) => s.date === date)
      .reduce((sum, s) => sum + (s.durationMinutes || 0), 0),
  }));

  return NextResponse.json({ reports, dailySeries });
}

export async function POST() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const report = await generateAndSaveWeeklyReport();
  return NextResponse.json({ report });
}
