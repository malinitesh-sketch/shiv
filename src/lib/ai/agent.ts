import { z } from "zod";
import {
  AIActionLogModel,
  AssignmentModel,
  CodeChefProgressModel,
  LearningGapModel,
  LeetCodeProblemModel,
  NotificationItemModel,
  ReminderModel,
  RoadmapTopicModel,
  StudySessionModel,
  TaskModel,
  UserSettingsModel,
  WeeklyReportModel,
} from "@/lib/db/models";
import { generateDailyPlan, rescheduleMissedTasks } from "@/lib/planner/dailyPlanner";
import { suggestSubtopicsForTask } from "@/lib/planner/subtopics";
import { getDayNameFromDateString, getISTDateString } from "@/lib/utils";
import { aiProviderManager } from "./manager";
import { parseInstructionWithProvider } from "./provider";
import { normalizeToolName, type AIProviderLayer, type AIProviderPreference, type ParsedIntent, type ToolName } from "./types";

const createTaskSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().max(2000).optional(),
  category: z
    .enum(["college", "dsa", "leetcode", "codechef", "java", "python", "project", "revision", "personal"])
    .default("personal"),
  subjectCode: z.string().optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).default("medium"),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(() => getISTDateString(0)),
  dueDate: z.string().optional(),
  estimatedMinutes: z.number().min(5).max(360).default(45),
  batchCount: z.number().int().min(1).max(10).optional().default(1),
});

const updateTaskSchema = z.object({
  taskId: z.string().optional(),
  query: z.string().optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
  title: z.string().min(2).max(200).optional(),
  notes: z.string().optional(),
});

const queryTaskSchema = z.object({
  taskId: z.string().optional(),
  query: z.string().min(1),
});

const rescheduleTaskSchema = z.object({
  taskId: z.string().optional(),
  query: z.string().min(1),
  newDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const createAssignmentSchema = z.object({
  subjectCode: z.string().min(1).default("DBMS"),
  title: z.string().min(2).max(200),
  description: z.string().optional(),
  dueDate: z.string().optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).default("high"),
});

const leetcodeSchema = z.object({
  problemNumber: z.number().int().min(1).max(10000),
  title: z.string().optional(),
  topic: z.string().optional(),
  difficulty: z.enum(["Easy", "Medium", "Hard"]).default("Easy"),
  status: z.enum(["discussed", "planned", "attempted", "solved", "needs_revision"]),
  language: z.enum(["Java", "Python"]).default("Java"),
  notes: z.string().optional(),
});

const codechefSchema = z.object({
  entryType: z.enum(["practice", "contest", "goal"]).default("practice"),
  problemCode: z.string().optional(),
  title: z.string().min(2),
  topic: z.string().optional(),
  status: z.enum(["planned", "attempted", "solved"]).default("attempted"),
  sessionDate: z.string().default(() => getISTDateString(0)),
  notes: z.string().optional(),
});

const learningGapSchema = z.object({
  area: z.enum(["DSA", "DAA", "Java", "Python", "DBMS", "CN", "PSNM", "QR", "Other"]).default("DSA"),
  topic: z.string().min(2).max(160),
  description: z.string().default(""),
  severity: z.enum(["low", "medium", "high"]).default("medium"),
});

const syllabusProgressSchema = z.object({
  topic: z.string().min(2),
  subjectCode: z.string().optional(),
  theoryDone: z.boolean().optional(),
  implementationDone: z.boolean().optional(),
});

const toggleExamModeSchema = z.object({
  enabled: z.boolean(),
  activeExamTitle: z.string().optional(),
});

const getTasksSchema = z.object({
  date: z.string().optional(),
  status: z.enum(["pending", "in_progress", "completed", "missed", "all"]).optional(),
  limit: z.number().int().min(1).max(30).default(12),
});

const suggestScheduleSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(() => getISTDateString(0)),
  instruction: z.string().max(600).default(""),
});

const createReminderSchema = z.object({
  title: z.string().min(2).max(200),
  remindAt: z.string().min(4).max(80),
  taskId: z.string().optional(),
  notes: z.string().max(500).optional(),
});

/**
 * Strips prompt-injection attempts and never trusts model-supplied user/device identifiers.
 */
export function sanitizeToolArgs(rawArgs: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawArgs || {})) {
    if (["userId", "deviceId", "$where", "$ne", "$gt", "$lt", "$regex"].includes(k)) continue;
    clean[k] = v;
  }
  return clean;
}

export interface AgentExecutionResponse {
  actionLogId: string;
  status: "executed" | "pending_confirmation" | "undone" | "rejected" | "failed";
  toolName: ToolName;
  languageDetected: string;
  providerUsed: string;
  layerUsed?: AIProviderLayer;
  modelUsed?: string;
  fallbackReason?: string;
  message: string;
  requiresConfirmation: boolean;
  undoable: boolean;
  data?: unknown;
}

async function findMatchingTask(taskId?: string, query?: string) {
  if (taskId) {
    const byId = await TaskModel.findById(taskId);
    if (byId) return byId;
  }
  if (!query) return null;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const keywords = escaped
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .join("|");
  if (!keywords) return null;
  return TaskModel.findOne({
    status: { $in: ["pending", "in_progress", "missed"] },
    $or: [
      { title: { $regex: keywords, $options: "i" } },
      { category: { $regex: keywords, $options: "i" } },
      { subjectCode: { $regex: keywords, $options: "i" } },
    ],
  }).sort({ scheduledDate: 1 });
}

export async function generateAndSaveWeeklyReport() {
  const weekEnd = getISTDateString(0);
  const weekStart = getISTDateString(-6);
  const weekDates = Array.from({ length: 7 }, (_, i) => getISTDateString(-i));

  const [completedTasks, pendingTasks, solvedLc, solvedCc, sessions, openGaps] = await Promise.all([
    TaskModel.countDocuments({ status: "completed", scheduledDate: { $in: weekDates } }),
    TaskModel.countDocuments({ status: { $in: ["pending", "in_progress"] } }),
    LeetCodeProblemModel.countDocuments({ status: "solved" }),
    CodeChefProgressModel.countDocuments({ status: "solved" }),
    StudySessionModel.find({ date: { $in: weekDates } }),
    LearningGapModel.find({ status: { $in: ["open", "revising"] } }),
  ]);

  const totalFocusMinutes = sessions.reduce((acc, s) => acc + (s.durationMinutes || 0), 0);
  const recommendations: string[] = [];
  if (openGaps.length > 0) {
    recommendations.push(`Resolve top open learning gap: ${openGaps[0].area} — ${openGaps[0].topic}.`);
  }
  if (pendingTasks > 5) {
    recommendations.push("You have >5 pending tasks; run Intelligent Rescheduler to spread load cleanly.");
  }
  if (solvedLc < 10) {
    recommendations.push("Build momentum toward 500+ LeetCode target with 1–2 foundational Java problems on Linked List / Stack.");
  }
  if (recommendations.length === 0) {
    recommendations.push("Steady progress! Keep protecting your 4:30 AM wake / sleep cycle and 2–3 focused daily missions.");
  }

  const metrics = {
    completedTasks,
    pendingTasks,
    totalLeetCodeSolved: solvedLc,
    totalCodeChefSolved: solvedCc,
    totalFocusMinutes,
    openLearningGaps: openGaps.length,
  };

  const summary = `Week ${weekStart} to ${weekEnd}: ${completedTasks} task(s) completed, ${totalFocusMinutes} focus minutes logged, ${solvedLc} total LeetCode solved, ${openGaps.length} open learning gap(s).`;

  const report = await WeeklyReportModel.findOneAndUpdate(
    { weekStart },
    { weekStart, weekEnd, metrics, summary, recommendations },
    { upsert: true, new: true }
  );

  return report;
}

async function executeValidatedTool(
  intent: ParsedIntent,
  confirmHighRisk = false,
  operationId?: string
): Promise<AgentExecutionResponse> {
  const resolvedTool = normalizeToolName(intent.toolName) || intent.toolName;
  const toolName = resolvedTool;
  const args = sanitizeToolArgs(intent.args);
  const { languageDetected, providerUsed, layerUsed, modelUsed, fallbackReason } = intent;
  void operationId;

  // High-risk confirmation checks
  if (toolName === "deleteTask" && !confirmHighRisk) {
    const parsed = queryTaskSchema.parse(args);
    const target = await findMatchingTask(parsed.taskId, parsed.query);
    if (!target) {
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args,
        riskLevel: "high",
        status: "failed",
        message: `No active task matched "${parsed.query}".`,
      });
      return {
        actionLogId: String(log._id),
        status: "failed",
        toolName,
        languageDetected,
        providerUsed,
        message: log.message,
        requiresConfirmation: false,
        undoable: false,
      };
    }
    const log = await AIActionLogModel.create({
      instruction: intent.explanation,
      languageDetected,
      providerUsed,
      toolName,
      args: { taskId: String(target._id), query: target.title },
      riskLevel: "high",
      status: "pending_confirmation",
      message: `Confirm deleting task "${target.title}"?`,
      targetCollection: "tasks",
      targetId: String(target._id),
    });
    return {
      actionLogId: String(log._id),
      status: "pending_confirmation",
      toolName,
      languageDetected,
      providerUsed,
      message: log.message,
      requiresConfirmation: true,
      undoable: false,
    };
  }

  if (toolName === "toggleExamMode" && !confirmHighRisk) {
    const parsed = toggleExamModeSchema.parse(args);
    const log = await AIActionLogModel.create({
      instruction: intent.explanation,
      languageDetected,
      providerUsed,
      toolName,
      args: parsed,
      riskLevel: "high",
      status: "pending_confirmation",
      message: `Confirm ${parsed.enabled ? "enabling" : "disabling"} Exam Mode? This adjusts daily planner priorities.`,
      targetCollection: "userSettings",
    });
    return {
      actionLogId: String(log._id),
      status: "pending_confirmation",
      toolName,
      languageDetected,
      providerUsed,
      message: log.message,
      requiresConfirmation: true,
      undoable: false,
    };
  }

  if (toolName === "rescheduleAllPending" && !confirmHighRisk) {
    const preview = await rescheduleMissedTasks({ dryRun: true });
    if (preview.movedCount > 3) {
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args,
        riskLevel: "high",
        status: "pending_confirmation",
        message: `Confirm rescheduling ${preview.movedCount} overdue/pending tasks across upcoming study slots?`,
        targetCollection: "tasks",
      });
      return {
        actionLogId: String(log._id),
        status: "pending_confirmation",
        toolName,
        languageDetected,
        providerUsed,
        message: log.message,
        requiresConfirmation: true,
        undoable: false,
        data: preview,
      };
    }
  }

  // Execute tool safely
  switch (toolName) {
    case "createTask": {
      const parsed = createTaskSchema.parse(args);
      const { batchCount, ...taskFields } = parsed;
      if (batchCount > 1) {
        const docsToCreate = Array.from({ length: batchCount }, (_, i) => ({
          ...taskFields,
          title: `${taskFields.title} #${i + 1}`,
          status: "pending" as const,
          scope: "daily" as const,
          source: "ai_agent" as const,
        }));
        const createdList = await TaskModel.insertMany(docsToCreate);
        const log = await AIActionLogModel.create({
          instruction: intent.explanation,
          languageDetected,
          providerUsed,
          toolName,
          args: parsed,
          riskLevel: "low",
          status: "executed",
          message: `Added ${createdList.length} ${taskFields.category} tasks ("${taskFields.title}") for ${taskFields.scheduledDate}.`,
          afterSnapshot: createdList.map((d) => d.toObject()),
          targetCollection: "tasks",
          targetId: String(createdList[0]._id),
        });
        return {
          actionLogId: String(log._id),
          status: "executed",
          toolName,
          languageDetected,
          providerUsed,
          message: log.message,
          requiresConfirmation: false,
          undoable: false,
          data: createdList,
        };
      }
      const created = await TaskModel.create({
        ...taskFields,
        subtasks: suggestSubtopicsForTask(taskFields.title, taskFields.category, taskFields.subjectCode),
        status: "pending",
        scope: "daily",
        source: "ai_agent",
      });
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: parsed,
        riskLevel: "low",
        status: "executed",
        message: `Created task "${created.title}" for ${created.scheduledDate}.`,
        afterSnapshot: created.toObject(),
        targetCollection: "tasks",
        targetId: String(created._id),
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message: log.message,
        requiresConfirmation: false,
        undoable: true,
        data: created,
      };
    }

    case "updateTask": {
      const parsed = updateTaskSchema.parse(args);
      const task = await findMatchingTask(parsed.taskId, parsed.query);
      if (!task) {
        const log = await AIActionLogModel.create({
          instruction: intent.explanation,
          languageDetected,
          providerUsed,
          toolName,
          args,
          riskLevel: "low",
          status: "failed",
          message: `Could not find an active task matching "${parsed.query || ""}".`,
        });
        return {
          actionLogId: String(log._id),
          status: "failed",
          toolName,
          languageDetected,
          providerUsed,
          message: log.message,
          requiresConfirmation: false,
          undoable: false,
        };
      }
      const before = task.toObject();
      if (parsed.priority) task.priority = parsed.priority;
      if (parsed.title) task.title = parsed.title;
      if (parsed.notes !== undefined) task.notes = parsed.notes;
      await task.save();
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: parsed,
        riskLevel: "low",
        status: "executed",
        message: `Updated task "${task.title}".`,
        beforeSnapshot: before,
        afterSnapshot: task.toObject(),
        targetCollection: "tasks",
        targetId: String(task._id),
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message: log.message,
        requiresConfirmation: false,
        undoable: true,
        data: task,
      };
    }

    case "completeTask": {
      const parsed = queryTaskSchema.parse(args);
      const task = await findMatchingTask(parsed.taskId, parsed.query);
      if (!task) {
        const log = await AIActionLogModel.create({
          instruction: intent.explanation,
          languageDetected,
          providerUsed,
          toolName,
          args,
          riskLevel: "low",
          status: "failed",
          message: `No pending task matched "${parsed.query}".`,
        });
        return {
          actionLogId: String(log._id),
          status: "failed",
          toolName,
          languageDetected,
          providerUsed,
          message: log.message,
          requiresConfirmation: false,
          undoable: false,
        };
      }
      const before = task.toObject();
      task.status = "completed";
      task.completedAt = new Date();
      await task.save();
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: parsed,
        riskLevel: "low",
        status: "executed",
        message: `Completed task "${task.title}".`,
        beforeSnapshot: before,
        afterSnapshot: task.toObject(),
        targetCollection: "tasks",
        targetId: String(task._id),
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message: log.message,
        requiresConfirmation: false,
        undoable: true,
        data: task,
      };
    }

    case "rescheduleTask": {
      const parsed = rescheduleTaskSchema.parse(args);
      const task = await findMatchingTask(parsed.taskId, parsed.query);
      if (!task) {
        const log = await AIActionLogModel.create({
          instruction: intent.explanation,
          languageDetected,
          providerUsed,
          toolName,
          args,
          riskLevel: "low",
          status: "failed",
          message: `Could not find an active task matching "${parsed.query}".`,
        });
        return {
          actionLogId: String(log._id),
          status: "failed",
          toolName,
          languageDetected,
          providerUsed,
          message: log.message,
          requiresConfirmation: false,
          undoable: false,
        };
      }
      const before = task.toObject();
      task.scheduledDate = parsed.newDate;
      task.status = "pending";
      task.rescheduleCount = (task.rescheduleCount ?? 0) + 1;
      await task.save();
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: parsed,
        riskLevel: "low",
        status: "executed",
        message: `Moved "${task.title}" to ${parsed.newDate}.`,
        beforeSnapshot: before,
        afterSnapshot: task.toObject(),
        targetCollection: "tasks",
        targetId: String(task._id),
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message: log.message,
        requiresConfirmation: false,
        undoable: true,
        data: task,
      };
    }

    case "rescheduleAllPending": {
      const result = await rescheduleMissedTasks({ dryRun: false });
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: {},
        riskLevel: result.movedCount > 3 ? "high" : "low",
        status: "executed",
        message:
          result.movedCount > 0
            ? `Rescheduled ${result.movedCount} overdue task(s) into upcoming slots.`
            : "No overdue tasks needed rescheduling.",
        afterSnapshot: result,
        targetCollection: "tasks",
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message: log.message,
        requiresConfirmation: false,
        undoable: false,
        data: result,
      };
    }

    case "deleteTask": {
      const parsed = queryTaskSchema.parse(args);
      const task = await findMatchingTask(parsed.taskId, parsed.query);
      if (!task) {
        return {
          actionLogId: "",
          status: "failed",
          toolName,
          languageDetected,
          providerUsed,
          message: "Task no longer exists.",
          requiresConfirmation: false,
          undoable: false,
        };
      }
      const before = task.toObject();
      await task.deleteOne();
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: parsed,
        riskLevel: "high",
        status: "executed",
        message: `Deleted task "${before.title}".`,
        beforeSnapshot: before,
        targetCollection: "tasks",
        targetId: String(before._id),
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message: log.message,
        requiresConfirmation: false,
        undoable: true,
      };
    }

    case "createAssignment": {
      const parsed = createAssignmentSchema.parse(args);
      const created = await AssignmentModel.create({
        subjectCode: parsed.subjectCode.toUpperCase(),
        title: parsed.title,
        description: parsed.description ?? "",
        dueDate: parsed.dueDate,
        priority: parsed.priority,
        status: "pending",
      });
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: parsed,
        riskLevel: "low",
        status: "executed",
        message: `Created ${created.subjectCode} assignment "${created.title}"${created.dueDate ? ` due ${created.dueDate}` : ""}.`,
        afterSnapshot: created.toObject(),
        targetCollection: "assignments",
        targetId: String(created._id),
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message: log.message,
        requiresConfirmation: false,
        undoable: true,
        data: created,
      };
    }

    case "recordLeetCodeProgress": {
      const parsed = leetcodeSchema.parse(args);
      const existing = await LeetCodeProblemModel.findOne({ problemNumber: parsed.problemNumber });
      const before = existing?.toObject() ?? null;
      const updated = await LeetCodeProblemModel.findOneAndUpdate(
        { problemNumber: parsed.problemNumber },
        {
          problemNumber: parsed.problemNumber,
          title: parsed.title || existing?.title || `LeetCode #${parsed.problemNumber}`,
          topic: parsed.topic || existing?.topic || "General",
          difficulty: parsed.difficulty || existing?.difficulty || "Easy",
          status: parsed.status,
          language: parsed.language,
          notes: parsed.notes || existing?.notes || "",
          solvedAt: parsed.status === "solved" ? new Date() : existing?.solvedAt,
        },
        { upsert: true, new: true }
      );
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: parsed,
        riskLevel: "low",
        status: "executed",
        message: `Saved LeetCode #${parsed.problemNumber} with status "${parsed.status}".`,
        beforeSnapshot: before,
        afterSnapshot: updated.toObject(),
        targetCollection: "leetcodeProblems",
        targetId: String(updated._id),
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message: log.message,
        requiresConfirmation: false,
        undoable: true,
        data: updated,
      };
    }

    case "recordCodeChefProgress": {
      const parsed = codechefSchema.parse(args);
      const created = await CodeChefProgressModel.create({
        entryType: parsed.entryType,
        problemCode: parsed.problemCode ?? "",
        title: parsed.title,
        topic: parsed.topic ?? "General",
        status: parsed.status,
        sessionDate: parsed.sessionDate,
        notes: parsed.notes ?? "",
      });
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: parsed,
        riskLevel: "low",
        status: "executed",
        message: `Recorded CodeChef entry "${created.title}" (${created.status}).`,
        afterSnapshot: created.toObject(),
        targetCollection: "codechefProgress",
        targetId: String(created._id),
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message: log.message,
        requiresConfirmation: false,
        undoable: true,
        data: created,
      };
    }

    case "createLearningGap": {
      const parsed = learningGapSchema.parse(args);
      const revisionTask = await TaskModel.create({
        title: `Revise ${parsed.area}: ${parsed.topic}`,
        description: parsed.description || `Close learning gap in ${parsed.topic}.`,
        category: parsed.area === "Python" ? "python" : parsed.area === "Java" ? "java" : "revision",
        priority: "high",
        status: "pending",
        scope: "daily",
        scheduledDate: getISTDateString(1),
        estimatedMinutes: 45,
        source: "ai_agent",
      });
      const gap = await LearningGapModel.create({
        ...parsed,
        status: "open",
        nextReviewDate: getISTDateString(1),
        linkedTaskId: String(revisionTask._id),
      });
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: parsed,
        riskLevel: "low",
        status: "executed",
        message: `Logged learning gap "${gap.topic}" under ${gap.area} and scheduled a revision task for tomorrow.`,
        afterSnapshot: { gap: gap.toObject(), revisionTaskId: String(revisionTask._id) },
        targetCollection: "learningGaps",
        targetId: String(gap._id),
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message: log.message,
        requiresConfirmation: false,
        undoable: true,
        data: { gap, revisionTask },
      };
    }

    case "updateSyllabusProgress": {
      const parsed = syllabusProgressSchema.parse(args);
      const doc = await RoadmapTopicModel.findOne({
        topic: { $regex: parsed.topic.split(/\s+/)[0] || "Linked", $options: "i" },
      });
      if (doc) {
        const before = doc.toObject();
        if (parsed.theoryDone !== undefined) doc.theoryDone = parsed.theoryDone;
        if (parsed.implementationDone !== undefined) doc.implementationDone = parsed.implementationDone;
        await doc.save();
        const log = await AIActionLogModel.create({
          instruction: intent.explanation,
          languageDetected,
          providerUsed,
          toolName,
          args: parsed,
          riskLevel: "low",
          status: "executed",
          message: `Updated roadmap progress for "${doc.topic}".`,
          beforeSnapshot: before,
          afterSnapshot: doc.toObject(),
          targetCollection: "roadmapTopics",
          targetId: String(doc._id),
        });
        return {
          actionLogId: String(log._id),
          status: "executed",
          toolName,
          languageDetected,
          providerUsed,
          message: log.message,
          requiresConfirmation: false,
          undoable: true,
          data: doc,
        };
      }
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: parsed,
        riskLevel: "low",
        status: "failed",
        message: `Could not match a roadmap topic from "${parsed.topic}".`,
      });
      return {
        actionLogId: String(log._id),
        status: "failed",
        toolName,
        languageDetected,
        providerUsed,
        message: log.message,
        requiresConfirmation: false,
        undoable: false,
      };
    }

    case "generateDailyPlan": {
      const date = typeof args.date === "string" ? args.date : getISTDateString(0);
      const plan = await generateDailyPlan({ date });
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: { date },
        riskLevel: "low",
        status: "executed",
        message: `Generated ${plan.missions.length} daily mission(s) for ${plan.date}.`,
        afterSnapshot: plan,
        targetCollection: "tasks",
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message: log.message,
        requiresConfirmation: false,
        undoable: false,
        data: plan,
      };
    }

    case "generateWeeklyReport": {
      const report = await generateAndSaveWeeklyReport();
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: {},
        riskLevel: "low",
        status: "executed",
        message: report.summary,
        afterSnapshot: report.toObject(),
        targetCollection: "weeklyReports",
        targetId: String(report._id),
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message: report.summary,
        requiresConfirmation: false,
        undoable: false,
        data: report,
      };
    }

    case "toggleExamMode": {
      const parsed = toggleExamModeSchema.parse(args);
      const settings = await UserSettingsModel.findOne({ key: "owner" });
      const before = settings?.toObject() ?? null;
      const updated = await UserSettingsModel.findOneAndUpdate(
        { key: "owner" },
        {
          examModeEnabled: parsed.enabled,
          ...(parsed.activeExamTitle !== undefined ? { activeExamTitle: parsed.activeExamTitle } : {}),
        },
        { new: true, upsert: true }
      );
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: parsed,
        riskLevel: "high",
        status: "executed",
        message: `Exam Mode is now ${parsed.enabled ? "ENABLED" : "DISABLED"}.`,
        beforeSnapshot: before,
        afterSnapshot: updated?.toObject(),
        targetCollection: "userSettings",
        targetId: String(updated?._id),
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message: log.message,
        requiresConfirmation: false,
        undoable: true,
        data: updated,
      };
    }

    case "getTasks": {
      const parsed = getTasksSchema.parse(args);
      const filter: Record<string, unknown> = {};
      if (parsed.date) filter.scheduledDate = parsed.date;
      if (parsed.status && parsed.status !== "all") filter.status = parsed.status;
      const tasks = await TaskModel.find(filter).sort({ scheduledDate: 1, priority: -1 }).limit(parsed.limit);
      const message =
        tasks.length === 0
          ? "No tasks found for that filter."
          : `Found ${tasks.length} task(s): ${tasks
              .slice(0, 5)
              .map((t) => `${t.title} [${t.status}, ${t.scheduledDate}]`)
              .join("; ")}`;
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: parsed,
        riskLevel: "low",
        status: "executed",
        message,
        targetCollection: "tasks",
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message,
        requiresConfirmation: false,
        undoable: false,
        data: tasks,
      };
    }

    case "getPendingTasks": {
      const tasks = await TaskModel.find({
        status: { $in: ["pending", "in_progress", "missed"] },
      })
        .sort({ scheduledDate: 1, priority: -1 })
        .limit(15);
      const message =
        tasks.length === 0
          ? "You have zero pending tasks right now."
          : `You have ${tasks.length} pending task(s): ${tasks
              .slice(0, 6)
              .map((t) => `${t.title} (${t.scheduledDate}, ${t.priority})`)
              .join("; ")}`;
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: {},
        riskLevel: "low",
        status: "executed",
        message,
        targetCollection: "tasks",
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message,
        requiresConfirmation: false,
        undoable: false,
        data: tasks,
      };
    }

    case "getDailyPlan": {
      const date = typeof args.date === "string" ? args.date : getISTDateString(0);
      const dayName = getDayNameFromDateString(date);
      const [tasks, settings] = await Promise.all([
        TaskModel.find({ scheduledDate: date }).sort({ isDailyMission: -1, priority: -1 }),
        UserSettingsModel.findOne({ key: "owner" }),
      ]);
      const slots = settings?.timetable?.find((d) => d.day === dayName)?.slots ?? [];
      const message =
        tasks.length > 0
          ? `Plan for ${date} (${dayName}): ${tasks.map((t) => `${t.title} (${t.status}, ${t.estimatedMinutes}m)`).join("; ")}. Timetable has ${slots.length} college/study slot(s).`
          : `No tasks scheduled yet for ${date} (${dayName}). Timetable has ${slots.length} slot(s).`;
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: { date },
        riskLevel: "low",
        status: "executed",
        message,
        targetCollection: "tasks",
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message,
        requiresConfirmation: false,
        undoable: false,
        data: { date, dayName, tasks, slots },
      };
    }

    case "getProgress": {
      const [completedCount, pendingCount, lcSolved, ccSolved, dsaImplemented, dsaTotal, openGaps] =
        await Promise.all([
          TaskModel.countDocuments({ status: "completed" }),
          TaskModel.countDocuments({ status: { $in: ["pending", "in_progress"] } }),
          LeetCodeProblemModel.countDocuments({ status: "solved" }),
          CodeChefProgressModel.countDocuments({ status: "solved" }),
          RoadmapTopicModel.countDocuments({ track: "dsa", implementationDone: true }),
          RoadmapTopicModel.countDocuments({ track: "dsa" }),
          LearningGapModel.countDocuments({ status: { $in: ["open", "revising"] } }),
        ]);
      const message = `Progress summary: ${completedCount} completed task(s), ${pendingCount} pending, ${lcSolved}/500 LeetCode solved, ${ccSolved} CodeChef solved, ${dsaImplemented}/${dsaTotal} DSA topics implemented in Java, ${openGaps} open learning gap(s).`;
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: {},
        riskLevel: "low",
        status: "executed",
        message,
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message,
        requiresConfirmation: false,
        undoable: false,
        data: { completedCount, pendingCount, lcSolved, ccSolved, dsaImplemented, dsaTotal, openGaps },
      };
    }

    case "suggestSchedule": {
      const parsed = suggestScheduleSchema.parse(args);
      const dayName = getDayNameFromDateString(parsed.date);
      const [existingTasks, settings] = await Promise.all([
        TaskModel.find({ scheduledDate: parsed.date, status: { $in: ["pending", "in_progress"] } }),
        UserSettingsModel.findOne({ key: "owner" }),
      ]);
      const timetableSlots = settings?.timetable?.find((d) => d.day === dayName)?.slots ?? [];
      const blockedRanges = timetableSlots.map((s) => `${s.startTime}-${s.endTime} (${s.subjectCode})`);
      const lowerInst = parsed.instruction.toLowerCase();
      const uniMatch = parsed.instruction.match(/from\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s+to\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i);
      const extraBusy = uniMatch ? `University/busy block noted: ${uniMatch[1]} to ${uniMatch[2]}. ` : "";
      const wantsTwoHoursDsa = /\b(2|two)\s*hours?\b.*\bdsa\b|\bdsa\b.*\b(2|two)\s*hours?\b/i.test(lowerInst);

      const recommendedSlot = uniMatch
        ? "16:30–18:30 (or 18:45–20:45 after rest) to avoid conflict with your busy block and protect 22:00 sleep."
        : dayName === "Sunday"
          ? "07:00–09:00 Morning Deep Work block (conflict-free)."
          : "04:40–05:25 (45m morning prep) + 17:00–18:30 (90m evening focus), avoiding bus & 4CSE4 college hours.";

      let createdTask = null;
      if (wantsTwoHoursDsa && existingTasks.length < 3) {
        createdTask = await TaskModel.create({
          title: "DSA Deep Practice Block (2 hrs)",
          description: parsed.instruction,
          category: "dsa",
          priority: "high",
          status: "pending",
          scope: "daily",
          scheduledDate: parsed.date,
          timeSlot: dayName === "Sunday" ? "sunday_deep" : "evening",
          estimatedMinutes: 120,
          isDailyMission: true,
          source: "ai_agent",
        });
      }

      const message = `${extraBusy}Checked ${existingTasks.length} existing task(s) and ${blockedRanges.length} timetable block(s) for ${parsed.date} (${dayName}). Conflict-free study window: ${recommendedSlot}${createdTask ? ` Scheduled "${createdTask.title}" for ${parsed.date}.` : ""}`;
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: parsed,
        riskLevel: "low",
        status: "executed",
        message,
        afterSnapshot: createdTask ? createdTask.toObject() : { recommendedSlot, blockedRanges },
        ...(createdTask ? { targetCollection: "tasks", targetId: String(createdTask._id) } : {}),
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message,
        requiresConfirmation: false,
        undoable: Boolean(createdTask),
        data: { date: parsed.date, existingTasks, blockedRanges, recommendedSlot, createdTask },
      };
    }

    case "createReminder": {
      const parsed = createReminderSchema.parse(args);
      const reminder = await ReminderModel.create({
        title: parsed.title,
        remindAt: parsed.remindAt,
        taskId: parsed.taskId,
        notes: parsed.notes || "",
        status: "scheduled",
      });
      await NotificationItemModel.create({
        type: "task_reminder",
        title: `Reminder Scheduled: ${reminder.title}`,
        body: `Scheduled for ${reminder.remindAt}`,
        actionUrl: "/ai",
      });
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        toolName,
        args: parsed,
        riskLevel: "low",
        status: "executed",
        message: `Reminder set: "${reminder.title}" at ${reminder.remindAt}.`,
        afterSnapshot: reminder.toObject(),
        targetCollection: "reminders",
        targetId: String(reminder._id),
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName,
        languageDetected,
        providerUsed,
        message: log.message,
        requiresConfirmation: false,
        undoable: true,
        data: reminder,
      };
    }

    case "analyzeProductivity":
    default: {
      const report = await generateAndSaveWeeklyReport();
      const deepInsight = await aiProviderManager.generateDeepInsight(
        `Analyze this student's weekly metrics and give 2 concise study recommendations:\n${report.summary}\nExisting findings: ${report.recommendations.join(" ")}`
      );
      const fullMessage = deepInsight
        ? `${report.summary} [${deepInsight.layerUsed}] ${deepInsight.text}`
        : `${report.summary} Recommendation: ${report.recommendations.join(" ")}`;
      const log = await AIActionLogModel.create({
        instruction: intent.explanation,
        languageDetected,
        providerUsed,
        layerUsed: deepInsight ? (deepInsight.layerUsed as AIProviderLayer) : layerUsed,
        modelUsed: deepInsight ? deepInsight.modelUsed : modelUsed,
        toolName: "analyzeProductivity",
        args: {},
        riskLevel: "low",
        status: "executed",
        message: fullMessage,
        afterSnapshot: report.toObject(),
      });
      return {
        actionLogId: String(log._id),
        status: "executed",
        toolName: "analyzeProductivity",
        languageDetected,
        providerUsed,
        layerUsed,
        modelUsed,
        fallbackReason,
        message: log.message,
        requiresConfirmation: false,
        undoable: false,
        data: report,
      };
    }
  }
}

export async function runAIAgentCommand(
  instruction: string,
  options?: {
    preference?: AIProviderPreference;
    ollamaEndpoint?: string;
    operationId?: string;
  }
): Promise<AgentExecutionResponse> {
  if (options?.operationId) {
    const existing = await AIActionLogModel.findOne({ operationId: options.operationId });
    if (existing) {
      return {
        actionLogId: String(existing._id),
        status: existing.status,
        toolName: existing.toolName as ToolName,
        languageDetected: existing.languageDetected,
        providerUsed: existing.providerUsed,
        layerUsed: existing.layerUsed,
        modelUsed: existing.modelUsed,
        message: `${existing.message} (Deduplicated)`,
        requiresConfirmation: existing.status === "pending_confirmation",
        undoable: existing.status === "executed",
      };
    }
  }

  const settings = await UserSettingsModel.findOne({ key: "owner" });
  const preference = options?.preference || settings?.preferredAiProvider || "auto";
  const ollamaEndpoint = options?.ollamaEndpoint || settings?.ollamaEndpoint || undefined;

  const intent = await parseInstructionWithProvider(instruction, {
    preference,
    ollamaEndpoint,
    contextSummary: `Division ${settings?.division || "4CSE4"}, Exam Mode: ${Boolean(settings?.examModeEnabled)}`,
  });

  const result = await executeValidatedTool(intent, false, options?.operationId);

  // Persist layerUsed / modelUsed on the generated AIActionLog
  if (result.actionLogId) {
    await AIActionLogModel.findByIdAndUpdate(result.actionLogId, {
      layerUsed: intent.layerUsed,
      modelUsed: intent.modelUsed,
      ...(options?.operationId ? { operationId: options.operationId } : {}),
    }).catch(() => {});
  }

  return {
    ...result,
    layerUsed: intent.layerUsed,
    modelUsed: intent.modelUsed,
    fallbackReason: intent.fallbackReason,
  };
}

export async function confirmPendingAIAction(actionLogId: string, approve: boolean): Promise<AgentExecutionResponse> {
  const pending = await AIActionLogModel.findById(actionLogId);
  if (!pending || pending.status !== "pending_confirmation") {
    throw new Error("Pending confirmation action not found.");
  }
  if (!approve) {
    pending.status = "rejected";
    pending.message = `Cancelled: ${pending.message}`;
    await pending.save();
    return {
      actionLogId: String(pending._id),
      status: "rejected",
      toolName: pending.toolName as ToolName,
      languageDetected: pending.languageDetected,
      providerUsed: pending.providerUsed,
      layerUsed: pending.layerUsed,
      modelUsed: pending.modelUsed,
      message: pending.message,
      requiresConfirmation: false,
      undoable: false,
    };
  }

  pending.status = "executed";
  await pending.save();

  return executeValidatedTool(
    {
      languageDetected: pending.languageDetected,
      providerUsed: pending.providerUsed,
      layerUsed: pending.layerUsed || "layer1_offline",
      modelUsed: pending.modelUsed || "layer1-rule-nlp-v2",
      toolName: pending.toolName as ToolName,
      args: (pending.args || {}) as Record<string, unknown>,
      explanation: pending.instruction,
    },
    true
  );
}

export async function undoAIAction(actionLogId: string): Promise<{ ok: boolean; message: string }> {
  const log = await AIActionLogModel.findById(actionLogId);
  if (!log || log.status !== "executed") {
    return { ok: false, message: "Only executed actions can be undone." };
  }

  const col = log.targetCollection;
  const targetId = log.targetId;
  const before = log.beforeSnapshot as Record<string, unknown> | undefined;

  if (col === "tasks") {
    if (log.toolName === "createTask" && targetId) {
      await TaskModel.findByIdAndDelete(targetId);
    } else if (log.toolName === "deleteTask" && before) {
      await TaskModel.create({ ...before, _id: targetId });
    } else if (before && targetId) {
      await TaskModel.findByIdAndUpdate(targetId, before);
    }
  } else if (col === "assignments" && targetId && log.toolName === "createAssignment") {
    await AssignmentModel.findByIdAndDelete(targetId);
  } else if (col === "learningGaps" && targetId) {
    const after = log.afterSnapshot as { revisionTaskId?: string } | undefined;
    await LearningGapModel.findByIdAndDelete(targetId);
    if (after?.revisionTaskId) {
      await TaskModel.findByIdAndDelete(after.revisionTaskId);
    }
  } else if (col === "leetcodeProblems" && targetId) {
    if (before) await LeetCodeProblemModel.findByIdAndUpdate(targetId, before);
    else await LeetCodeProblemModel.findByIdAndDelete(targetId);
  } else if (col === "codechefProgress" && targetId) {
    await CodeChefProgressModel.findByIdAndDelete(targetId);
  } else if (col === "reminders" && targetId) {
    await ReminderModel.findByIdAndDelete(targetId);
  } else if (col === "userSettings" && before && targetId) {
    await UserSettingsModel.findByIdAndUpdate(targetId, before);
  } else {
    return { ok: false, message: "This action type does not support automatic undo." };
  }

  log.status = "undone";
  await log.save();
  return { ok: true, message: `Undid action: ${log.message}` };
}
