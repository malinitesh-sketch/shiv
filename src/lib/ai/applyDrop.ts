import {
  AssignmentModel,
  CodeChefProgressModel,
  DropZoneItemModel,
  LearningGapModel,
  LeetCodeProblemModel,
  ProjectModel,
  StudySessionModel,
  SyllabusUnitModel,
  TaskModel,
  TechRadarItemModel,
} from "@/lib/db/models";
import { getISTDateString } from "@/lib/utils";

export async function applyDropZoneItem(
  itemId: string,
  overrides?: {
    classification?: string;
    subjectCode?: string;
    dueDate?: string;
    title?: string;
    status?: string;
  }
): Promise<{ applied: boolean; message: string; ref?: string }> {
  const item = await DropZoneItemModel.findById(itemId);
  if (!item) return { applied: false, message: "Drop item not found." };

  const classification = overrides?.classification || item.classification;
  const data = { ...(item.extractedData || {}) } as Record<string, unknown>;
  const subjectCode = (overrides?.subjectCode || String(data.subjectCode || "")).toUpperCase();
  const dueDate = overrides?.dueDate || (typeof data.dueDate === "string" ? data.dueDate : "");
  const title = overrides?.title || String(data.title || item.summary || item.rawContent.slice(0, 80));

  let ref = "";
  let message = "";

  if (classification === "LeetCode Progress") {
    const num = Number(data.problemNumber);
    const lcStatus = (overrides?.status || String(data.status || "planned")) as
      | "discussed"
      | "planned"
      | "attempted"
      | "solved"
      | "needs_revision";
    if (!num) return { applied: false, message: "Valid LeetCode problem number is required." };
    const doc = await LeetCodeProblemModel.findOneAndUpdate(
      { problemNumber: num },
      {
        problemNumber: num,
        title: title || `LeetCode #${num}`,
        status: lcStatus,
        language: data.language === "Python" ? "Python" : "Java",
        notes: item.rawContent.slice(0, 500),
        solvedAt: lcStatus === "solved" ? new Date() : undefined,
      },
      { upsert: true, new: true }
    );
    ref = `leetcodeProblems:${doc._id}`;
    message = `Saved LeetCode #${num} as "${lcStatus}".`;
  } else if (classification === "CodeChef Progress") {
    const ccStatus = (overrides?.status || String(data.status || "attempted")) as
      | "planned"
      | "attempted"
      | "solved";
    const doc = await CodeChefProgressModel.create({
      entryType: "practice",
      problemCode: String(data.problemCode || ""),
      title,
      status: ccStatus,
      sessionDate: getISTDateString(0),
      notes: item.rawContent.slice(0, 500),
    });
    ref = `codechefProgress:${doc._id}`;
    message = `Recorded CodeChef entry (${ccStatus}).`;
  } else if (classification === "Learning Gap") {
    const area = (String(data.area || "DSA") as "DSA" | "DAA" | "Java" | "Python" | "DBMS" | "CN" | "PSNM" | "QR" | "Other");
    const task = await TaskModel.create({
      title: `Revise ${area}: ${title}`,
      description: item.rawContent.slice(0, 500),
      category: "revision",
      subjectCode: subjectCode || undefined,
      priority: "high",
      status: "pending",
      scheduledDate: getISTDateString(1),
      estimatedMinutes: 45,
      source: "drop_zone",
    });
    const gap = await LearningGapModel.create({
      area,
      topic: title,
      description: item.rawContent.slice(0, 600),
      severity: "medium",
      status: "open",
      nextReviewDate: getISTDateString(1),
      linkedTaskId: String(task._id),
    });
    ref = `learningGaps:${gap._id}`;
    message = `Created Learning Gap in ${area} & scheduled revision task.`;
  } else if (classification === "Assignment") {
    const doc = await AssignmentModel.create({
      subjectCode: subjectCode || "GEN",
      title,
      description: item.rawContent.slice(0, 1000),
      dueDate: dueDate || undefined,
      status: "pending",
      priority: "high",
      sourceDropId: String(item._id),
    });
    ref = `assignments:${doc._id}`;
    message = `Created assignment "${doc.title}"${doc.dueDate ? ` due ${doc.dueDate}` : ""}.`;
  } else if (classification === "Project Idea") {
    const doc = await ProjectModel.create({
      title,
      category: (data.category as "android" | "web" | "python" | "experiment" | "github") || "web",
      status: "idea",
      description: item.rawContent.slice(0, 1000),
    });
    ref = `projects:${doc._id}`;
    message = `Added project idea "${doc.title}" to Creative Lab.`;
  } else if (classification === "Reference Material" && data.isSyllabus && Array.isArray(data.units)) {
    const targetSubject = subjectCode || "DAA";
    const units = data.units as Array<{
      unitNumber: number;
      title: string;
      topics: Array<{ title: string; subtopics: string[] }>;
    }>;
    for (const u of units) {
      await SyllabusUnitModel.findOneAndUpdate(
        { subjectCode: targetSubject, unitNumber: u.unitNumber },
        {
          subjectCode: targetSubject,
          unitNumber: u.unitNumber,
          title: u.title,
          topics: u.topics.map((t) => ({ ...t, status: "not_started" })),
          completionPercent: 0,
          source: "pdf_drop",
        },
        { upsert: true }
      );
    }
    ref = `syllabusUnits:${targetSubject}`;
    message = `Imported ${units.length} syllabus unit(s) into ${targetSubject}.`;
  } else if (classification === "Reference Material") {
    const doc = await TechRadarItemModel.create({
      title,
      category: "resource",
      url: String(data.url || ""),
      status: "to_explore",
      notes: item.rawContent.slice(0, 1000),
    });
    ref = `techRadarItems:${doc._id}`;
    message = `Saved reference material "${doc.title}" to Tech Radar.`;
  } else if (classification === "Completed Work") {
    const doc = await StudySessionModel.create({
      taskTitle: title,
      subjectCode: subjectCode || undefined,
      mode: "normal",
      startedAt: new Date(),
      endedAt: new Date(),
      durationMinutes: Math.max(15, Number(data.count || 1) * 15),
      completed: true,
      notes: item.rawContent.slice(0, 500),
      date: getISTDateString(0),
    });
    ref = `studySessions:${doc._id}`;
    message = `Logged completed work: "${title}".`;
  } else {
    // New Task, Revision Requirement, or General Note converted to Task
    const doc = await TaskModel.create({
      title,
      description: item.rawContent.slice(0, 1000),
      category: classification === "Revision Requirement" ? "revision" : "personal",
      subjectCode: subjectCode || undefined,
      priority: classification === "Revision Requirement" ? "high" : "medium",
      status: "pending",
      scheduledDate:
        typeof data.scheduledDate === "string" && data.scheduledDate
          ? data.scheduledDate
          : getISTDateString(0),
      estimatedMinutes: 45,
      source: "drop_zone",
    });
    ref = `tasks:${doc._id}`;
    message = `Created task "${doc.title}".`;
  }

  item.classification = classification as typeof item.classification;
  item.status = "applied";
  item.appliedEntityRef = ref;
  await item.save();

  return { applied: true, message, ref };
}
