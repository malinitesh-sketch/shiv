import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqualStr } from "@/lib/auth/crypto";
import { connectDB } from "@/lib/db/connect";
import {
  AssignmentModel,
  LearningGapModel,
  NotificationItemModel,
  ReminderModel,
  TaskModel,
  UserSettingsModel,
} from "@/lib/db/models";
import { sendWebPushToAllDevices } from "@/lib/notifications/push";
import { generateDailyPlan, rescheduleMissedTasks } from "@/lib/planner/dailyPlanner";
import { getISTDateString, getISTHourMinute } from "@/lib/utils";

/**
 * Cloud-schedulable notification & daily automation endpoint.
 * Runs independently of whether the owner's laptop is powered on.
 */
export async function GET(req: NextRequest) {
  return POST(req);
}

export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";

  if (!cronSecret || !token || !timingSafeEqualStr(token, cronSecret)) {
    return NextResponse.json({ error: "Unauthorized cron trigger" }, { status: 401 });
  }

  await connectDB();
  const settings = await UserSettingsModel.findOne({ key: "owner" });
  const prefs = settings?.notificationPrefs;
  const today = getISTDateString(0);
  const tomorrow = getISTDateString(1);
  const { hour, dayOfWeek } = getISTHourMinute();

  const dispatched: string[] = [];

  // 1. Morning daily plan (4:30 - 6:00 IST)
  if (prefs?.dailyPlan !== false && hour >= 4 && hour <= 7) {
    const plan = await generateDailyPlan({ date: today });
    const title = `SHIV Daily Missions (${today})`;
    const body = plan.missions.map((m, i) => `${i + 1}. ${m.title}`).join(" | ");
    await NotificationItemModel.create({
      type: "daily_plan",
      title,
      body: body || "Ready to generate today's focused study missions.",
      actionUrl: "/",
      sentAt: new Date(),
    });
    await sendWebPushToAllDevices({ title, body, url: "/" });
    dispatched.push("daily_plan");
  }

  // 2. Missed task auto-rescheduler
  if (prefs?.missedTaskAlerts !== false) {
    const res = await rescheduleMissedTasks({ dryRun: false });
    if (res.movedCount > 0) {
      await sendWebPushToAllDevices({
        title: `SHIV Rescheduled ${res.movedCount} Missed Task(s)`,
        body: res.changes.slice(0, 2).map((c) => `${c.title} -> ${c.toDate}`).join("; "),
        url: "/tasks",
      });
      dispatched.push("missed_tasks");
    }
  }

  // 3. Upcoming deadlines within 24h
  if (prefs?.deadlineAlerts !== false) {
    const dueSoon = await AssignmentModel.find({
      status: { $ne: "submitted" },
      dueDate: { $in: [today, tomorrow] },
    });
    if (dueSoon.length > 0) {
      const title = `Deadline Alert: ${dueSoon[0].subjectCode} ${dueSoon[0].title}`;
      const body = `Due ${dueSoon[0].dueDate}. ${dueSoon.length} urgent assignment(s) pending.`;
      await NotificationItemModel.create({
        type: "deadline",
        title,
        body,
        actionUrl: "/college",
        sentAt: new Date(),
      });
      await sendWebPushToAllDevices({ title, body, url: "/college" });
      dispatched.push("deadline_alerts");
    }
  }

  // 4. Open learning gaps reminder
  if (prefs?.learningGapReminders !== false) {
    const gapCount = await LearningGapModel.countDocuments({ status: "open" });
    if (gapCount > 0 && (hour === 16 || hour === 17)) {
      const topGap = await LearningGapModel.findOne({ status: "open" });
      if (topGap) {
        await NotificationItemModel.create({
          type: "learning_gap",
          title: `Learning Gap Reminder: ${topGap.area}`,
          body: `Revisit "${topGap.topic}" (${gapCount} open gap(s)).`,
          actionUrl: "/dsa",
          sentAt: new Date(),
        });
        dispatched.push("learning_gap");
      }
    }
  }

  // 5. Sunday Weekly Report
  if (prefs?.weeklyReport !== false && dayOfWeek === 0 && hour >= 19) {
    const completedWeek = await TaskModel.countDocuments({ status: "completed" });
    await NotificationItemModel.create({
      type: "weekly_report",
      title: "Sunday Weekly Review Ready",
      body: `Review your weekly study analytics (${completedWeek} total tasks completed).`,
      actionUrl: "/labs",
      sentAt: new Date(),
    });
    dispatched.push("weekly_report");
  }

  // 6. Due Reminders created by AI Companion
  const { minute } = getISTHourMinute();
  const nowStamp = `${today} ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  const dueReminders = await ReminderModel.find({
    status: "scheduled",
    remindAt: { $lte: nowStamp },
  }).limit(10);
  for (const rem of dueReminders) {
    await NotificationItemModel.create({
      type: "task_reminder",
      title: `Reminder: ${rem.title}`,
      body: rem.notes || `Scheduled for ${rem.remindAt}`,
      actionUrl: "/ai",
      sentAt: new Date(),
    });
    await sendWebPushToAllDevices({
      title: `SHIV Reminder: ${rem.title}`,
      body: rem.notes || "Check SHIV AI Companion",
      url: "/ai",
    });
    rem.status = "triggered";
    await rem.save();
    dispatched.push("ai_reminder");
  }

  return NextResponse.json({ ok: true, dispatched, timestamp: new Date().toISOString() });
}
