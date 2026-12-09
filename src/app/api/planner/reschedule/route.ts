import { NextRequest, NextResponse } from "next/server";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { rescheduleMissedTasks } from "@/lib/planner/dailyPlanner";

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const body = (await req.json().catch(() => ({}))) as { dryRun?: boolean };
  if (!auth.databaseAvailable) {
    return NextResponse.json({
      offlineMode: true,
      result: { movedCount: 0, dryRun: Boolean(body.dryRun), changes: [] },
    });
  }

  const result = await rescheduleMissedTasks({ dryRun: Boolean(body.dryRun) });
  return NextResponse.json({ result });
}
