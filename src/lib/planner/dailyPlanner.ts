import {
  AssignmentModel,
  ExamModel,
  LearningGapModel,
  NotificationItemModel,
  RoadmapTopicModel,
  TaskModel,
  UserSettingsModel,
} from "@/lib/db/models";
import { getDayNameFromDateString, getISTDateString } from "@/lib/utils";

export interface DailyPlanSummary {
  date: string;
  dayName: string;
  examMode: boolean;
  availableStudyMinutes: number;
  missions: Array<{
    id: string;
    title: string;
    category: string;
    priority: string;
    estimatedMinutes: number;
    timeSlot: string;
    subjectCode?: string;
    status: string;
  }>;
  createdCount: number;
  notes: string[];
}

export interface RescheduleResult {
  movedCount: number;
  dryRun: boolean;
  changes: Array<{
    taskId: string;
    title: string;
    fromDate: string;
    toDate: string;
    newPriority: string;
  }>;
}

function getDailyCapacityMinutes(dateStr: string, examMode: boolean): { maxMinutes: number; maxTasks: number } {
  const dayName = getDayNameFromDateString(dateStr);
  if (dayName === "Sunday") {
    return { maxMinutes: examMode ? 300 : 270, maxTasks: 3 };
  }
  if (dayName === "Saturday") {
    return { maxMinutes: 210, maxTasks: 3 };
  }
  // Weekday with 5:35-6:45 bus, 7:30-14:10 college, 14:25-16:00 bus, 4:30 wake & 22:00 sleep
  return { maxMinutes: examMode ? 180 : 150, maxTasks: 3 };
}

function scoreTask(
  task: {
    priority: string;
    dueDate?: string;
    category: string;
    rescheduleCount?: number;
  },
  today: string,
  examMode: boolean
): number {
  let score = 0;
  if (task.priority === "critical") score += 100;
  else if (task.priority === "high") score += 70;
  else if (task.priority === "medium") score += 40;
  else score += 15;

  if (task.dueDate) {
    if (task.dueDate <= today) score += 85;
    else {
      const diffDays = Math.ceil(
        (new Date(task.dueDate).getTime() - new Date(today).getTime()) / 86_400_000
      );
      if (diffDays <= 2) score += 65;
      else if (diffDays <= 5) score += 40;
    }
  }

  if (examMode) {
    if (task.category === "college" || task.category === "revision") score += 55;
    if (task.category === "dsa" || task.category === "codechef") score -= 25;
  } else {
    if (task.category === "dsa" || task.category === "leetcode") score += 20;
  }

  score += Math.min(30, (task.rescheduleCount ?? 0) * 10);
  return score;
}

export async function generateDailyPlan(options?: { date?: string }): Promise<DailyPlanSummary> {
  const targetDate = options?.date || getISTDateString(0);
  const dayName = getDayNameFromDateString(targetDate);
  const settings = await UserSettingsModel.findOne({ key: "owner" });
  const examMode = Boolean(settings?.examModeEnabled);
  const configuredLimit = Math.min(3, Math.max(2, settings?.dailyMissionLimit ?? 3));
  const capacity = getDailyCapacityMinutes(targetDate, examMode);
  const missionLimit = Math.min(configuredLimit, capacity.maxTasks);

  const notes: string[] = [];
  if (examMode) {
    notes.push("Exam Mode active: prioritizing college subjects and exam revision while reducing optional DSA load.");
  } else if (dayName === "Sunday") {
    notes.push("Sunday Deep Work mode: balanced deep DSA, CodeChef, and project blocks with rest breaks.");
  } else {
    notes.push("College weekday schedule (4:30 AM wake, 22:00 sleep protected): focused on 2–3 meaningful missions.");
  }

  // Check existing tasks already scheduled for targetDate
  const existingToday = await TaskModel.find({
    scheduledDate: targetDate,
    status: { $in: ["pending", "in_progress"] },
  });

  // Also check upcoming exams & assignments within 7 days
  const sevenDaysOut = getISTDateString(7, new Date(targetDate));
  const upcomingExams = await ExamModel.find({
    examDate: { $gte: targetDate, $lte: sevenDaysOut },
  }).sort({ examDate: 1 });

  const upcomingAssignments = await AssignmentModel.find({
    status: { $in: ["pending", "in_progress"] },
    dueDate: { $gte: targetDate, $lte: sevenDaysOut },
  }).sort({ dueDate: 1 });

  const openGaps = await LearningGapModel.find({
    status: { $in: ["open", "revising"] },
  }).sort({ severity: -1, createdAt: 1 });

  let createdCount = 0;

  // Ensure critical assignment or exam revision missions exist if nothing covers them
  if (upcomingExams.length > 0 && existingToday.length < missionLimit) {
    const topExam = upcomingExams[0];
    const hasExamTask = existingToday.some(
      (t) => t.subjectCode === topExam.subjectCode && t.category === "revision"
    );
    if (!hasExamTask) {
      await TaskModel.create({
        title: `Revise ${topExam.subjectCode}: ${topExam.title}`,
        description: `Focused preparation for ${topExam.examType} exam on ${topExam.examDate}.`,
        category: "revision",
        subjectCode: topExam.subjectCode,
        priority: "high",
        status: "pending",
        scope: "daily",
        scheduledDate: targetDate,
        dueDate: topExam.examDate,
        timeSlot: "evening",
        estimatedMinutes: 60,
        isDailyMission: true,
        source: "planner",
      });
      createdCount++;
    }
  }

  if (upcomingAssignments.length > 0 && existingToday.length + createdCount < missionLimit) {
    const topAssign = upcomingAssignments[0];
    const hasAssignTask = existingToday.some((t) =>
      t.title.toLowerCase().includes(topAssign.title.toLowerCase().slice(0, 15))
    );
    if (!hasAssignTask) {
      await TaskModel.create({
        title: `Complete ${topAssign.subjectCode} Assignment: ${topAssign.title}`,
        description: topAssign.description || `Due on ${topAssign.dueDate}`,
        category: "college",
        subjectCode: topAssign.subjectCode,
        priority: "high",
        status: "pending",
        scope: "daily",
        scheduledDate: targetDate,
        dueDate: topAssign.dueDate,
        timeSlot: "evening",
        estimatedMinutes: 50,
        isDailyMission: true,
        source: "planner",
      });
      createdCount++;
    }
  }

  // On non-exam days, ensure 1 meaningful DSA/Python/CodeChef mission if slots remain
  const refreshedToday = await TaskModel.find({
    scheduledDate: targetDate,
    status: { $in: ["pending", "in_progress"] },
  });

  if (refreshedToday.length < 2) {
    if (!examMode) {
      // Pick next foundational DSA topic or open learning gap
      if (openGaps.length > 0) {
        const gap = openGaps[0];
        const exists = refreshedToday.some((t) => t.title.includes(gap.topic));
        if (!exists) {
          await TaskModel.create({
            title: `Close Learning Gap: ${gap.area} — ${gap.topic}`,
            description: gap.description || `Revisit concept and write clean examples.`,
            category: gap.area === "Python" ? "python" : gap.area === "Java" ? "java" : "dsa",
            priority: gap.severity === "high" ? "high" : "medium",
            status: "pending",
            scope: "daily",
            scheduledDate: targetDate,
            timeSlot: dayName === "Sunday" ? "sunday_deep" : "evening",
            estimatedMinutes: 45,
            isDailyMission: true,
            source: "planner",
          });
          createdCount++;
        }
      } else {
        const nextDsa = await RoadmapTopicModel.findOne({
          track: "dsa",
          implementationDone: false,
        }).sort({ order: 1 });
        if (nextDsa) {
          await TaskModel.create({
            title: `DSA in Java: ${nextDsa.topic} implementation & practice`,
            description:
              nextDsa.notes || "Study core mechanics and write clean Java implementation + 2 starter problems.",
            category: "dsa",
            priority: "medium",
            status: "pending",
            scope: "daily",
            scheduledDate: targetDate,
            timeSlot: dayName === "Sunday" ? "sunday_deep" : "evening",
            estimatedMinutes: 60,
            isDailyMission: true,
            source: "planner",
          });
          createdCount++;
        }
      }
    }

    // If Sunday, also add CodeChef or Python/Project deep work if < 3 missions
    if (dayName === "Sunday") {
      const countNow = await TaskModel.countDocuments({
        scheduledDate: targetDate,
        status: { $in: ["pending", "in_progress"] },
      });
      if (countNow < 2) {
        await TaskModel.create({
          title: "Sunday Deep Work: CodeChef Practice & Weekly Review",
          description: "Solve 2–3 rated practice problems and review weekly learning gaps.",
          category: "codechef",
          priority: "medium",
          status: "pending",
          scope: "daily",
          scheduledDate: targetDate,
          timeSlot: "sunday_deep",
          estimatedMinutes: 90,
          isDailyMission: true,
          source: "planner",
        });
        createdCount++;
      }
    }
  }

  // Rank and select top 2-3 daily missions within time budget
  const allToday = await TaskModel.find({
    scheduledDate: targetDate,
    status: { $in: ["pending", "in_progress"] },
  });

  const sorted = [...allToday].sort(
    (a, b) => scoreTask(b, targetDate, examMode) - scoreTask(a, targetDate, examMode)
  );

  let usedMinutes = 0;
  const selectedIds = new Set<string>();

  for (const task of sorted) {
    if (selectedIds.size >= missionLimit) break;
    if (usedMinutes + task.estimatedMinutes > capacity.maxMinutes && selectedIds.size >= 1) {
      continue;
    }
    selectedIds.add(String(task._id));
    usedMinutes += task.estimatedMinutes;
  }

  await Promise.all(
    allToday.map((t) => {
      const shouldBeMission = selectedIds.has(String(t._id));
      if (t.isDailyMission !== shouldBeMission) {
        t.isDailyMission = shouldBeMission;
        return t.save();
      }
      return Promise.resolve();
    })
  );

  const finalMissions = sorted.filter((t) => selectedIds.has(String(t._id)));

  return {
    date: targetDate,
    dayName,
    examMode,
    availableStudyMinutes: capacity.maxMinutes,
    missions: finalMissions.map((t) => ({
      id: String(t._id),
      title: t.title,
      category: t.category,
      priority: t.priority,
      estimatedMinutes: t.estimatedMinutes,
      timeSlot: t.timeSlot,
      subjectCode: t.subjectCode,
      status: t.status,
    })),
    createdCount,
    notes,
  };
}

export async function rescheduleMissedTasks(options?: { dryRun?: boolean }): Promise<RescheduleResult> {
  const dryRun = Boolean(options?.dryRun);
  const today = getISTDateString(0);
  const settings = await UserSettingsModel.findOne({ key: "owner" });
  const examMode = Boolean(settings?.examModeEnabled);

  const overdueTasks = await TaskModel.find({
    scheduledDate: { $lt: today },
    status: { $in: ["pending", "in_progress", "missed"] },
  }).sort({ dueDate: 1, priority: -1, scheduledDate: 1 });

  if (overdueTasks.length === 0) {
    return { movedCount: 0, dryRun, changes: [] };
  }

  // Compute current workload for today through next 10 days
  const horizonDates = Array.from({ length: 11 }, (_, i) => getISTDateString(i));
  const futureTasks = await TaskModel.find({
    scheduledDate: { $in: horizonDates },
    status: { $in: ["pending", "in_progress"] },
  });

  const dayLoad = new Map<string, { count: number; minutes: number }>();
  for (const d of horizonDates) {
    dayLoad.set(d, { count: 0, minutes: 0 });
  }
  for (const t of futureTasks) {
    const cur = dayLoad.get(t.scheduledDate) ?? { count: 0, minutes: 0 };
    cur.count += 1;
    cur.minutes += t.estimatedMinutes;
    dayLoad.set(t.scheduledDate, cur);
  }

  const changes: RescheduleResult["changes"] = [];

  for (const task of overdueTasks) {
    let targetDate = horizonDates[horizonDates.length - 1];
    for (const candidate of horizonDates) {
      const cap = getDailyCapacityMinutes(candidate, examMode);
      const load = dayLoad.get(candidate) ?? { count: 0, minutes: 0 };
      if (load.count < cap.maxTasks && load.minutes + task.estimatedMinutes <= cap.maxMinutes + 20) {
        targetDate = candidate;
        load.count += 1;
        load.minutes += task.estimatedMinutes;
        dayLoad.set(candidate, load);
        break;
      }
    }

    let newPriority = task.priority;
    if (task.dueDate && task.dueDate <= getISTDateString(2) && task.priority !== "critical") {
      newPriority = "high";
    } else if ((task.rescheduleCount ?? 0) >= 2 && task.priority === "low") {
      newPriority = "medium";
    }

    changes.push({
      taskId: String(task._id),
      title: task.title,
      fromDate: task.scheduledDate,
      toDate: targetDate,
      newPriority,
    });

    if (!dryRun) {
      task.scheduledDate = targetDate;
      task.status = "pending";
      task.priority = newPriority;
      task.rescheduleCount = (task.rescheduleCount ?? 0) + 1;
      task.source = "rescheduler";
      await task.save();
    }
  }

  if (!dryRun && changes.length > 0) {
    await NotificationItemModel.create({
      type: "missed_task",
      title: `Rescheduled ${changes.length} missed task${changes.length > 1 ? "s" : ""}`,
      body: changes
        .slice(0, 3)
        .map((c) => `${c.title} -> ${c.toDate}`)
        .join("; "),
      actionUrl: "/tasks",
      sentAt: new Date(),
    });
  }

  return {
    movedCount: changes.length,
    dryRun,
    changes,
  };
}
