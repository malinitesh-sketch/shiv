import { NextRequest, NextResponse } from "next/server";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { generateDailyPlan } from "@/lib/planner/dailyPlanner";
import { getDayNameFromDateString, getISTDateString } from "@/lib/utils";

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const body = (await req.json().catch(() => ({}))) as { date?: string };
  const targetDate = body.date || getISTDateString(0);

  if (!auth.databaseAvailable) {
    const dayName = getDayNameFromDateString(targetDate);
    const isSunday = dayName === "Sunday";
    const offlineMissions = isSunday
      ? [
          {
            title: "Sunday Deep Work: DSA in Java (Linked List & HashMap)",
            category: "dsa",
            priority: "high" as const,
            estimatedMinutes: 90,
          },
          {
            title: "CodeChef Practice & Weekly Gap Review",
            category: "codechef",
            priority: "medium" as const,
            estimatedMinutes: 60,
          },
          {
            title: "Python / FastAPI Creative Lab Sprint",
            category: "python",
            priority: "medium" as const,
            estimatedMinutes: 60,
          },
        ]
      : [
          {
            title: "DSA in Java: Linked Lists implementation & 2 practice problems",
            category: "dsa",
            priority: "high" as const,
            estimatedMinutes: 60,
          },
          {
            title: "4CSE4 College Revision: DAA & DBMS core concepts",
            category: "college",
            priority: "medium" as const,
            estimatedMinutes: 45,
          },
        ];

    return NextResponse.json({
      offlineMode: true,
      plan: {
        date: targetDate,
        dayName,
        examMode: false,
        availableStudyMinutes: isSunday ? 270 : 150,
        missions: offlineMissions,
        createdCount: offlineMissions.length,
        notes: ["Generated offline mission blueprint (saved to IndexedDB for sync)."],
      },
    });
  }

  const plan = await generateDailyPlan({ date: targetDate });
  return NextResponse.json({ plan });
}
