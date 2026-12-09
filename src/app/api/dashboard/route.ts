import { NextResponse } from "next/server";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { getAIProviderStatus } from "@/lib/ai/provider";
import { buildOfflineDashboardFallback } from "@/lib/db/academicDefaults";
import {
  AssignmentModel,
  CodeChefProgressModel,
  DropZoneItemModel,
  ExamModel,
  LearningGapModel,
  LeetCodeProblemModel,
  NotificationItemModel,
  ProjectModel,
  RoadmapTopicModel,
  StudySessionModel,
  TaskModel,
  UserSettingsModel,
} from "@/lib/db/models";
import { formatDisplayDate, getDayNameFromDateString, getISTDateString, getISTGreeting } from "@/lib/utils";

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({
      ...buildOfflineDashboardFallback(),
      device: auth.device,
      aiStatus: getAIProviderStatus(),
      offlineMode: true,
    });
  }

  const today = getISTDateString(0);
  const dayName = getDayNameFromDateString(today);
  const weekAhead = getISTDateString(7);

  const [
    settings,
    todayTasks,
    pendingTasks,
    completedTasks,
    overdueCount,
    upcomingAssignments,
    upcomingExams,
    dsaTopics,
    pythonTopics,
    javaTopics,
    leetcodeAll,
    codechefAll,
    activeProjects,
    openGaps,
    unreadNotifications,
    recentDrops,
    todaySessions,
  ] = await Promise.all([
    UserSettingsModel.findOne({ key: "owner" }),
    TaskModel.find({ scheduledDate: today }).sort({ isDailyMission: -1, priority: -1, createdAt: 1 }),
    TaskModel.find({ status: { $in: ["pending", "in_progress"] } })
      .sort({ scheduledDate: 1, priority: -1 })
      .limit(12),
    TaskModel.find({ status: "completed" }).sort({ completedAt: -1 }).limit(8),
    TaskModel.countDocuments({
      scheduledDate: { $lt: today },
      status: { $in: ["pending", "in_progress", "missed"] },
    }),
    AssignmentModel.find({ status: { $ne: "submitted" } }).sort({ dueDate: 1 }).limit(6),
    ExamModel.find({ examDate: { $gte: today, $lte: getISTDateString(30) } })
      .sort({ examDate: 1 })
      .limit(5),
    RoadmapTopicModel.find({ track: "dsa" }).sort({ order: 1 }),
    RoadmapTopicModel.find({ track: "python" }).sort({ order: 1 }),
    RoadmapTopicModel.find({ track: "java" }).sort({ order: 1 }),
    LeetCodeProblemModel.find(),
    CodeChefProgressModel.find().sort({ sessionDate: -1 }).limit(30),
    ProjectModel.find({ status: { $in: ["active", "idea"] } }).sort({ updatedAt: -1 }).limit(5),
    LearningGapModel.find({ status: { $in: ["open", "revising"] } }).sort({ severity: -1 }).limit(6),
    NotificationItemModel.find({ read: false }).sort({ createdAt: -1 }).limit(6),
    DropZoneItemModel.find().sort({ createdAt: -1 }).limit(5),
    StudySessionModel.find({ date: today }),
  ]);

  const missions = todayTasks.filter((t) => t.isDailyMission).slice(0, 3);
  const completedToday = todayTasks.filter((t) => t.status === "completed").length;
  const totalToday = Math.max(todayTasks.length, missions.length);
  const dailyProgressPercent = totalToday > 0 ? Math.round((completedToday / totalToday) * 100) : 0;

  const dsaImplemented = dsaTopics.filter((t) => t.implementationDone).length;
  const pythonDone = pythonTopics.filter((t) => t.theoryDone || t.implementationDone).length;
  const javaDone = javaTopics.filter((t) => t.theoryDone || t.implementationDone).length;

  const lcSolved = leetcodeAll.filter((p) => p.status === "solved").length;
  const lcAttempted = leetcodeAll.filter((p) => p.status === "attempted").length;
  const lcRevision = leetcodeAll.filter((p) => p.status === "needs_revision").length;

  const ccSolved = codechefAll.filter((c) => c.status === "solved").length;
  const latestRating = codechefAll.find((c) => typeof c.rating === "number")?.rating ?? null;

  const todayTimetable =
    settings?.timetable?.find((d) => d.day === dayName)?.slots ?? [];

  // Build real, grounded AI recommendations (never fabricated)
  const recommendations: string[] = [];
  if (settings?.examModeEnabled) {
    recommendations.push("Exam Mode is active: prioritize college syllabus units and upcoming exam revision.");
  }
  if (overdueCount > 0) {
    recommendations.push(
      `You have ${overdueCount} overdue task(s). Run Intelligent Rescheduler to move them cleanly into upcoming slots.`
    );
  }
  if (openGaps.length > 0) {
    recommendations.push(
      `Open learning gap: ${openGaps[0].area} — ${openGaps[0].topic}. Schedule 30–45m focused practice.`
    );
  }
  if (upcomingAssignments.some((a) => a.dueDate && a.dueDate <= weekAhead)) {
    const nextA = upcomingAssignments[0];
    recommendations.push(`Upcoming assignment: ${nextA.subjectCode} (${nextA.title}) due ${nextA.dueDate || "soon"}.`);
  }
  if (missions.length === 0) {
    recommendations.push("Click 'Generate Today's Missions' to pick 2–3 focused tasks aligned with your routine.");
  }
  if (lcSolved === 0) {
    recommendations.push("LeetCode target: 500+ this semester. Start with foundational Java Linked List or Array problems.");
  }

  const focusMinutesToday = todaySessions.reduce((acc, s) => acc + (s.durationMinutes || 0), 0);

  return NextResponse.json({
    today,
    displayDate: formatDisplayDate(today),
    dayName,
    greeting: getISTGreeting(),
    databaseAvailable: true,
    dbStatus: "DATABASE CONNECTED",
    device: auth.device,
    aiStatus: getAIProviderStatus(),
    settings,
    dailyProgress: {
      completedToday,
      totalToday,
      percent: dailyProgressPercent,
      focusMinutesToday,
      overdueCount,
    },
    missions,
    todayTasks,
    pendingTasks,
    completedTasks,
    upcomingDeadlines: {
      assignments: upcomingAssignments,
      exams: upcomingExams,
    },
    todayTimetable,
    progress: {
      dsa: {
        implemented: dsaImplemented,
        total: dsaTopics.length,
        percent: dsaTopics.length ? Math.round((dsaImplemented / dsaTopics.length) * 100) : 0,
      },
      leetcode: {
        solved: lcSolved,
        attempted: lcAttempted,
        revision: lcRevision,
        target: settings?.leetcodeTarget ?? 500,
      },
      codechef: {
        solved: ccSolved,
        sessions: codechefAll.length,
        latestRating,
      },
      python: {
        completed: pythonDone,
        total: pythonTopics.length,
        percent: pythonTopics.length ? Math.round((pythonDone / pythonTopics.length) * 100) : 0,
      },
      java: {
        completed: javaDone,
        total: javaTopics.length,
        percent: javaTopics.length ? Math.round((javaDone / javaTopics.length) * 100) : 0,
      },
    },
    activeProjects,
    openGaps,
    unreadNotifications,
    recentDrops,
    recommendations,
  });
}
