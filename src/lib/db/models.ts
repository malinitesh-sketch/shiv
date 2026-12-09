import mongoose, { Schema, type Model, type Document } from "mongoose";

export interface IDevice extends Document {
  deviceId: string;
  name: string;
  platform: "windows" | "android" | "ios" | "linux" | "other";
  userAgent: string;
  tokenHash: string;
  status: "approved" | "revoked";
  lastSeenAt: Date;
  createdAt: Date;
}

const DeviceSchema = new Schema<IDevice>(
  {
    deviceId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    platform: {
      type: String,
      enum: ["windows", "android", "ios", "linux", "other"],
      default: "other",
    },
    userAgent: { type: String, default: "" },
    tokenHash: { type: String, required: true, unique: true, index: true },
    status: { type: String, enum: ["approved", "revoked"], default: "approved", index: true },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export interface IPairingToken extends Document {
  codeHash: string;
  deviceNameHint: string;
  expiresAt: Date;
  usedAt?: Date;
}

const PairingTokenSchema = new Schema<IPairingToken>(
  {
    codeHash: { type: String, required: true, unique: true },
    deviceNameHint: { type: String, default: "Paired Device" },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
    usedAt: { type: Date },
  },
  { timestamps: true }
);

export interface ITimetableSlot {
  startTime: string;
  endTime: string;
  subjectCode: string;
  title?: string;
  room?: string;
  type: "lecture" | "lab" | "tutorial" | "commute" | "study";
}

export interface ITimetableDay {
  day: "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday";
  slots: ITimetableSlot[];
}

export interface IUserSettings extends Document {
  key: string;
  ownerName: string;
  division: string;
  wakeTime: string;
  sleepTime: string;
  morningBusStart: string;
  morningBusEnd: string;
  collegeStart: string;
  collegeEnd: string;
  returnBusStart: string;
  returnBusEnd: string;
  dailyMissionLimit: number;
  leetcodeTarget: number;
  examModeEnabled: boolean;
  activeExamTitle: string;
  preferredAiProvider: "auto" | "offline" | "ollama" | "gemini";
  ollamaEndpoint: string;
  timetable: ITimetableDay[];
  notificationPrefs: {
    dailyPlan: boolean;
    taskReminders: boolean;
    deadlineAlerts: boolean;
    missedTaskAlerts: boolean;
    learningGapReminders: boolean;
    weeklyReport: boolean;
    busModeReminder: boolean;
  };
}

const UserSettingsSchema = new Schema<IUserSettings>(
  {
    key: { type: String, required: true, unique: true, default: "owner" },
    ownerName: { type: String, default: "Nitesh" },
    division: { type: String, default: "4CSE4" },
    wakeTime: { type: String, default: "04:30" },
    sleepTime: { type: String, default: "22:00" },
    morningBusStart: { type: String, default: "05:35" },
    morningBusEnd: { type: String, default: "06:45" },
    collegeStart: { type: String, default: "07:30" },
    collegeEnd: { type: String, default: "14:10" },
    returnBusStart: { type: String, default: "14:25" },
    returnBusEnd: { type: String, default: "16:00" },
    dailyMissionLimit: { type: Number, default: 3, min: 1, max: 5 },
    leetcodeTarget: { type: Number, default: 500, min: 10, max: 2000 },
    examModeEnabled: { type: Boolean, default: false },
    activeExamTitle: { type: String, default: "" },
    preferredAiProvider: {
      type: String,
      enum: ["auto", "offline", "ollama", "gemini"],
      default: "auto",
    },
    ollamaEndpoint: { type: String, default: "" },
    timetable: { type: Schema.Types.Mixed, default: [] },
    notificationPrefs: {
      dailyPlan: { type: Boolean, default: true },
      taskReminders: { type: Boolean, default: true },
      deadlineAlerts: { type: Boolean, default: true },
      missedTaskAlerts: { type: Boolean, default: true },
      learningGapReminders: { type: Boolean, default: true },
      weeklyReport: { type: Boolean, default: true },
      busModeReminder: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

export interface ISubject extends Document {
  code: string;
  name: string;
  shortName: string;
  credits: number;
  color: string;
  professor?: string;
  isExamPriority: boolean;
}

const SubjectSchema = new Schema<ISubject>(
  {
    code: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    shortName: { type: String, required: true, trim: true },
    credits: { type: Number, default: 3 },
    color: { type: String, default: "#4f46e5" },
    professor: { type: String, default: "" },
    isExamPriority: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export interface ISyllabusTopic {
  title: string;
  subtopics: string[];
  status: "not_started" | "in_progress" | "completed" | "needs_revision";
  notes?: string;
}

export interface ISyllabusUnit extends Document {
  subjectCode: string;
  unitNumber: number;
  title: string;
  topics: ISyllabusTopic[];
  completionPercent: number;
  source: "manual" | "pdf_drop";
}

const SyllabusUnitSchema = new Schema<ISyllabusUnit>(
  {
    subjectCode: { type: String, required: true, index: true },
    unitNumber: { type: Number, required: true },
    title: { type: String, required: true, trim: true },
    topics: {
      type: [
        {
          title: { type: String, required: true },
          subtopics: { type: [String], default: [] },
          status: {
            type: String,
            enum: ["not_started", "in_progress", "completed", "needs_revision"],
            default: "not_started",
          },
          notes: { type: String, default: "" },
        },
      ],
      default: [],
    },
    completionPercent: { type: Number, default: 0, min: 0, max: 100 },
    source: { type: String, enum: ["manual", "pdf_drop"], default: "manual" },
  },
  { timestamps: true }
);
SyllabusUnitSchema.index({ subjectCode: 1, unitNumber: 1 }, { unique: true });

export interface ITaskSubtopic {
  id: string;
  title: string;
  done: boolean;
}

export interface ITask extends Document {
  title: string;
  description: string;
  subtasks: ITaskSubtopic[];
  category:
    | "college"
    | "dsa"
    | "leetcode"
    | "codechef"
    | "java"
    | "python"
    | "project"
    | "revision"
    | "personal";
  subjectCode?: string;
  priority: "low" | "medium" | "high" | "critical";
  status: "pending" | "in_progress" | "completed" | "missed";
  scope: "daily" | "weekly" | "monthly";
  scheduledDate: string;
  dueDate?: string;
  timeSlot:
    | "morning_early"
    | "bus_morning"
    | "college"
    | "bus_return"
    | "evening"
    | "sunday_deep"
    | "any";
  estimatedMinutes: number;
  isDailyMission: boolean;
  recurringRule: "none" | "daily" | "weekly" | "sunday";
  dependencies: string[];
  completedAt?: Date;
  rescheduleCount: number;
  notes: string;
  operationId?: string;
  source: "manual" | "ai_agent" | "drop_zone" | "planner" | "rescheduler";
}

const TaskSchema = new Schema<ITask>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: "", maxlength: 2000 },
    subtasks: {
      type: [
        {
          id: { type: String, required: true },
          title: { type: String, required: true, maxlength: 200 },
          done: { type: Boolean, default: false },
        },
      ],
      default: [],
    },
    category: {
      type: String,
      enum: ["college", "dsa", "leetcode", "codechef", "java", "python", "project", "revision", "personal"],
      default: "college",
    },
    subjectCode: { type: String, default: "" },
    priority: {
      type: String,
      enum: ["low", "medium", "high", "critical"],
      default: "medium",
    },
    status: {
      type: String,
      enum: ["pending", "in_progress", "completed", "missed"],
      default: "pending",
    },
    scope: { type: String, enum: ["daily", "weekly", "monthly"], default: "daily" },
    scheduledDate: { type: String, required: true, index: true },
    dueDate: { type: String, index: true },
    timeSlot: {
      type: String,
      enum: ["morning_early", "bus_morning", "college", "bus_return", "evening", "sunday_deep", "any"],
      default: "any",
    },
    estimatedMinutes: { type: Number, default: 45, min: 5, max: 360 },
    isDailyMission: { type: Boolean, default: false },
    recurringRule: {
      type: String,
      enum: ["none", "daily", "weekly", "sunday"],
      default: "none",
    },
    dependencies: { type: [String], default: [] },
    completedAt: { type: Date },
    rescheduleCount: { type: Number, default: 0 },
    notes: { type: String, default: "" },
    operationId: { type: String, unique: true, sparse: true },
    source: {
      type: String,
      enum: ["manual", "ai_agent", "drop_zone", "planner", "rescheduler"],
      default: "manual",
    },
  },
  { timestamps: true }
);
TaskSchema.index({ status: 1, scheduledDate: 1 });

export interface IAssignment extends Document {
  subjectCode: string;
  subjectName: string;
  title: string;
  description: string;
  dueDate?: string;
  status: "pending" | "in_progress" | "submitted";
  priority: "low" | "medium" | "high" | "critical";
  sourceDropId?: string;
  notes: string;
}

const AssignmentSchema = new Schema<IAssignment>(
  {
    subjectCode: { type: String, required: true, index: true },
    subjectName: { type: String, default: "" },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    dueDate: { type: String, index: true },
    status: { type: String, enum: ["pending", "in_progress", "submitted"], default: "pending" },
    priority: { type: String, enum: ["low", "medium", "high", "critical"], default: "high" },
    sourceDropId: { type: String },
    notes: { type: String, default: "" },
  },
  { timestamps: true }
);

export interface IExam extends Document {
  subjectCode: string;
  subjectName: string;
  examType: "weekly" | "midterm" | "practical" | "final";
  title: string;
  examDate: string;
  syllabusUnitNumbers: number[];
  readinessScore: number;
  notes: string;
}

const ExamSchema = new Schema<IExam>(
  {
    subjectCode: { type: String, required: true, index: true },
    subjectName: { type: String, default: "" },
    examType: { type: String, enum: ["weekly", "midterm", "practical", "final"], default: "midterm" },
    title: { type: String, required: true, trim: true },
    examDate: { type: String, required: true, index: true },
    syllabusUnitNumbers: { type: [Number], default: [] },
    readinessScore: { type: Number, default: 0, min: 0, max: 100 },
    notes: { type: String, default: "" },
  },
  { timestamps: true }
);

export interface IStudySession extends Document {
  taskId?: string;
  taskTitle: string;
  subjectCode?: string;
  mode: "focus" | "bus" | "sunday_deep" | "normal";
  startedAt: Date;
  endedAt?: Date;
  durationMinutes: number;
  completed: boolean;
  notes: string;
  date: string;
}

const StudySessionSchema = new Schema<IStudySession>(
  {
    taskId: { type: String },
    taskTitle: { type: String, required: true },
    subjectCode: { type: String },
    mode: { type: String, enum: ["focus", "bus", "sunday_deep", "normal"], default: "focus" },
    startedAt: { type: Date, required: true },
    endedAt: { type: Date },
    durationMinutes: { type: Number, default: 25, min: 1 },
    completed: { type: Boolean, default: false },
    notes: { type: String, default: "" },
    date: { type: String, required: true, index: true },
  },
  { timestamps: true }
);

export interface ILearningGap extends Document {
  area: "DSA" | "DAA" | "Java" | "Python" | "DBMS" | "CN" | "PSNM" | "QR" | "Other";
  topic: string;
  description: string;
  severity: "low" | "medium" | "high";
  status: "open" | "revising" | "resolved";
  revisionCount: number;
  nextReviewDate?: string;
  linkedTaskId?: string;
}

const LearningGapSchema = new Schema<ILearningGap>(
  {
    area: {
      type: String,
      enum: ["DSA", "DAA", "Java", "Python", "DBMS", "CN", "PSNM", "QR", "Other"],
      default: "DSA",
      index: true,
    },
    topic: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    severity: { type: String, enum: ["low", "medium", "high"], default: "medium" },
    status: { type: String, enum: ["open", "revising", "resolved"], default: "open", index: true },
    revisionCount: { type: Number, default: 0 },
    nextReviewDate: { type: String },
    linkedTaskId: { type: String },
  },
  { timestamps: true }
);

export interface ILeetCodeProblem extends Document {
  problemNumber: number;
  title: string;
  topic: string;
  difficulty: "Easy" | "Medium" | "Hard";
  status: "discussed" | "planned" | "attempted" | "solved" | "needs_revision";
  language: "Java" | "Python";
  timeTakenMinutes?: number;
  mistakes: string;
  notes: string;
  url?: string;
  solvedAt?: Date;
}

const LeetCodeProblemSchema = new Schema<ILeetCodeProblem>(
  {
    problemNumber: { type: Number, required: true, unique: true, index: true },
    title: { type: String, default: "" },
    topic: { type: String, default: "General" },
    difficulty: { type: String, enum: ["Easy", "Medium", "Hard"], default: "Easy" },
    status: {
      type: String,
      enum: ["discussed", "planned", "attempted", "solved", "needs_revision"],
      default: "planned",
      index: true,
    },
    language: { type: String, enum: ["Java", "Python"], default: "Java" },
    timeTakenMinutes: { type: Number },
    mistakes: { type: String, default: "" },
    notes: { type: String, default: "" },
    url: { type: String, default: "" },
    solvedAt: { type: Date },
  },
  { timestamps: true }
);

export interface ICodeChefProgress extends Document {
  entryType: "practice" | "contest" | "goal";
  problemCode: string;
  title: string;
  topic: string;
  status: "planned" | "attempted" | "solved";
  contestName?: string;
  rating?: number;
  ratingDelta?: number;
  sessionDate: string;
  notes: string;
}

const CodeChefProgressSchema = new Schema<ICodeChefProgress>(
  {
    entryType: { type: String, enum: ["practice", "contest", "goal"], default: "practice" },
    problemCode: { type: String, default: "" },
    title: { type: String, required: true },
    topic: { type: String, default: "General" },
    status: { type: String, enum: ["planned", "attempted", "solved"], default: "attempted" },
    contestName: { type: String, default: "" },
    rating: { type: Number },
    ratingDelta: { type: Number },
    sessionDate: { type: String, required: true, index: true },
    notes: { type: String, default: "" },
  },
  { timestamps: true }
);

export interface IRoadmapTopic extends Document {
  track: "dsa" | "python" | "java";
  order: number;
  topic: string;
  category: string;
  theoryDone: boolean;
  implementationDone: boolean;
  questionsAttempted: number;
  questionsSolved: number;
  revisionNeeded: boolean;
  notes: string;
}

const RoadmapTopicSchema = new Schema<IRoadmapTopic>(
  {
    track: { type: String, enum: ["dsa", "python", "java"], required: true, index: true },
    order: { type: Number, default: 0 },
    topic: { type: String, required: true, trim: true },
    category: { type: String, default: "Core" },
    theoryDone: { type: Boolean, default: false },
    implementationDone: { type: Boolean, default: false },
    questionsAttempted: { type: Number, default: 0, min: 0 },
    questionsSolved: { type: Number, default: 0, min: 0 },
    revisionNeeded: { type: Boolean, default: false },
    notes: { type: String, default: "" },
  },
  { timestamps: true }
);
RoadmapTopicSchema.index({ track: 1, topic: 1 }, { unique: true });

export interface IProject extends Document {
  title: string;
  category: "android" | "web" | "python" | "experiment" | "github";
  status: "idea" | "active" | "paused" | "shipped";
  repoUrl?: string;
  stack: string[];
  nextMilestone: string;
  description: string;
  notes: string;
}

const ProjectSchema = new Schema<IProject>(
  {
    title: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ["android", "web", "python", "experiment", "github"],
      default: "web",
    },
    status: { type: String, enum: ["idea", "active", "paused", "shipped"], default: "idea" },
    repoUrl: { type: String, default: "" },
    stack: { type: [String], default: [] },
    nextMilestone: { type: String, default: "" },
    description: { type: String, default: "" },
    notes: { type: String, default: "" },
  },
  { timestamps: true }
);

export interface ITechRadarItem extends Document {
  title: string;
  category: "tech" | "opensource" | "hackathon" | "event" | "tool" | "resource";
  url?: string;
  status: "to_explore" | "exploring" | "applied";
  notes: string;
  eventDate?: string;
}

const TechRadarItemSchema = new Schema<ITechRadarItem>(
  {
    title: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ["tech", "opensource", "hackathon", "event", "tool", "resource"],
      default: "tech",
    },
    url: { type: String, default: "" },
    status: { type: String, enum: ["to_explore", "exploring", "applied"], default: "to_explore" },
    notes: { type: String, default: "" },
    eventDate: { type: String },
  },
  { timestamps: true }
);

export type DropClassification =
  | "Completed Work"
  | "New Task"
  | "Learning Gap"
  | "Revision Requirement"
  | "Assignment"
  | "Project Idea"
  | "Reference Material"
  | "LeetCode Progress"
  | "CodeChef Progress"
  | "General Note";

export interface IDropZoneItem extends Document {
  inputType: "text" | "image" | "pdf" | "link" | "code";
  rawContent: string;
  fileMeta?: {
    name: string;
    mimeType: string;
    size: number;
    previewDataUrl?: string;
  };
  classification: DropClassification;
  confidence: number;
  summary: string;
  extractedData: Record<string, unknown>;
  missingInfo: string[];
  status: "needs_review" | "applied" | "dismissed";
  appliedEntityRef?: string;
}

const DropZoneItemSchema = new Schema<IDropZoneItem>(
  {
    inputType: { type: String, enum: ["text", "image", "pdf", "link", "code"], default: "text" },
    rawContent: { type: String, default: "" },
    fileMeta: { type: Schema.Types.Mixed },
    classification: {
      type: String,
      enum: [
        "Completed Work",
        "New Task",
        "Learning Gap",
        "Revision Requirement",
        "Assignment",
        "Project Idea",
        "Reference Material",
        "LeetCode Progress",
        "CodeChef Progress",
        "General Note",
      ],
      required: true,
    },
    confidence: { type: Number, default: 0.7, min: 0, max: 1 },
    summary: { type: String, default: "" },
    extractedData: { type: Schema.Types.Mixed, default: {} },
    missingInfo: { type: [String], default: [] },
    status: { type: String, enum: ["needs_review", "applied", "dismissed"], default: "needs_review" },
    appliedEntityRef: { type: String },
  },
  { timestamps: true }
);

export interface INotificationItem extends Document {
  type:
    | "daily_plan"
    | "task_reminder"
    | "deadline"
    | "missed_task"
    | "learning_gap"
    | "progress_summary"
    | "weekly_report"
    | "bus_mode";
  title: string;
  body: string;
  read: boolean;
  actionUrl?: string;
  scheduledFor?: Date;
  sentAt?: Date;
}

const NotificationItemSchema = new Schema<INotificationItem>(
  {
    type: {
      type: String,
      enum: [
        "daily_plan",
        "task_reminder",
        "deadline",
        "missed_task",
        "learning_gap",
        "progress_summary",
        "weekly_report",
        "bus_mode",
      ],
      required: true,
    },
    title: { type: String, required: true },
    body: { type: String, required: true },
    read: { type: Boolean, default: false, index: true },
    actionUrl: { type: String, default: "/" },
    scheduledFor: { type: Date },
    sentAt: { type: Date },
  },
  { timestamps: true }
);

export interface IPushSubscriptionDoc extends Document {
  deviceId: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  active: boolean;
}

const PushSubscriptionSchema = new Schema<IPushSubscriptionDoc>(
  {
    deviceId: { type: String, required: true, index: true },
    endpoint: { type: String, required: true, unique: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export interface IAIActionLog extends Document {
  instruction: string;
  languageDetected: "English" | "Gujarati" | "Hinglish" | "Mixed";
  providerUsed: "llm" | "rule-based-fallback";
  layerUsed?: "layer1_offline" | "layer2_ollama" | "layer3_gemini";
  modelUsed?: string;
  operationId?: string;
  toolName: string;
  args: Record<string, unknown>;
  riskLevel: "low" | "high";
  status: "executed" | "pending_confirmation" | "undone" | "rejected" | "failed";
  message: string;
  beforeSnapshot?: unknown;
  afterSnapshot?: unknown;
  targetCollection?: string;
  targetId?: string;
}

const AIActionLogSchema = new Schema<IAIActionLog>(
  {
    instruction: { type: String, required: true },
    languageDetected: {
      type: String,
      enum: ["English", "Gujarati", "Hinglish", "Mixed"],
      default: "English",
    },
    providerUsed: {
      type: String,
      enum: ["llm", "rule-based-fallback"],
      default: "rule-based-fallback",
    },
    layerUsed: {
      type: String,
      enum: ["layer1_offline", "layer2_ollama", "layer3_gemini"],
      default: "layer1_offline",
    },
    modelUsed: { type: String, default: "" },
    operationId: { type: String, unique: true, sparse: true },
    toolName: { type: String, required: true },
    args: { type: Schema.Types.Mixed, default: {} },
    riskLevel: { type: String, enum: ["low", "high"], default: "low" },
    status: {
      type: String,
      enum: ["executed", "pending_confirmation", "undone", "rejected", "failed"],
      default: "executed",
    },
    message: { type: String, default: "" },
    beforeSnapshot: { type: Schema.Types.Mixed },
    afterSnapshot: { type: Schema.Types.Mixed },
    targetCollection: { type: String },
    targetId: { type: String },
  },
  { timestamps: true }
);

export interface IWeeklyReport extends Document {
  weekStart: string;
  weekEnd: string;
  metrics: Record<string, unknown>;
  summary: string;
  recommendations: string[];
}

const WeeklyReportSchema = new Schema<IWeeklyReport>(
  {
    weekStart: { type: String, required: true, unique: true },
    weekEnd: { type: String, required: true },
    metrics: { type: Schema.Types.Mixed, default: {} },
    summary: { type: String, required: true },
    recommendations: { type: [String], default: [] },
  },
  { timestamps: true }
);

export interface ICommuteCard extends Document {
  area: string;
  topic: string;
  front: string;
  back: string;
  kind: "flashcard" | "concept" | "quiz";
  quizOptions: string[];
  correctOptionIndex?: number;
  lastReviewedAt?: Date;
  reviewCount: number;
  offlineReady: boolean;
}

const CommuteCardSchema = new Schema<ICommuteCard>(
  {
    area: { type: String, required: true, index: true },
    topic: { type: String, required: true },
    front: { type: String, required: true },
    back: { type: String, required: true },
    kind: { type: String, enum: ["flashcard", "concept", "quiz"], default: "flashcard" },
    quizOptions: { type: [String], default: [] },
    correctOptionIndex: { type: Number },
    lastReviewedAt: { type: Date },
    reviewCount: { type: Number, default: 0 },
    offlineReady: { type: Boolean, default: true },
  },
  { timestamps: true }
);

function getModel<T>(name: string, schema: Schema<T>): Model<T> {
  return (mongoose.models[name] as Model<T>) || mongoose.model<T>(name, schema);
}

export const DeviceModel = getModel<IDevice>("Device", DeviceSchema);
export const PairingTokenModel = getModel<IPairingToken>("PairingToken", PairingTokenSchema);
export const UserSettingsModel = getModel<IUserSettings>("UserSettings", UserSettingsSchema);
export const SubjectModel = getModel<ISubject>("Subject", SubjectSchema);
export const SyllabusUnitModel = getModel<ISyllabusUnit>("SyllabusUnit", SyllabusUnitSchema);
export const TaskModel = getModel<ITask>("Task", TaskSchema);
export const AssignmentModel = getModel<IAssignment>("Assignment", AssignmentSchema);
export const ExamModel = getModel<IExam>("Exam", ExamSchema);
export const StudySessionModel = getModel<IStudySession>("StudySession", StudySessionSchema);
export const LearningGapModel = getModel<ILearningGap>("LearningGap", LearningGapSchema);
export const LeetCodeProblemModel = getModel<ILeetCodeProblem>("LeetCodeProblem", LeetCodeProblemSchema);
export const CodeChefProgressModel = getModel<ICodeChefProgress>("CodeChefProgress", CodeChefProgressSchema);
export const RoadmapTopicModel = getModel<IRoadmapTopic>("RoadmapTopic", RoadmapTopicSchema);
export const ProjectModel = getModel<IProject>("Project", ProjectSchema);
export const TechRadarItemModel = getModel<ITechRadarItem>("TechRadarItem", TechRadarItemSchema);
export const DropZoneItemModel = getModel<IDropZoneItem>("DropZoneItem", DropZoneItemSchema);
export const NotificationItemModel = getModel<INotificationItem>("NotificationItem", NotificationItemSchema);
export const PushSubscriptionModel = getModel<IPushSubscriptionDoc>("PushSubscription", PushSubscriptionSchema);
export const AIActionLogModel = getModel<IAIActionLog>("AIActionLog", AIActionLogSchema);
export const WeeklyReportModel = getModel<IWeeklyReport>("WeeklyReport", WeeklyReportSchema);
export interface ISyncOperationLog extends Document {
  operationId: string;
  operationType: string;
  status: "applied" | "duplicate" | "conflict";
  entityId?: string;
  message: string;
}

const SyncOperationLogSchema = new Schema<ISyncOperationLog>(
  {
    operationId: { type: String, required: true, unique: true, index: true },
    operationType: { type: String, required: true },
    status: { type: String, enum: ["applied", "duplicate", "conflict"], default: "applied" },
    entityId: { type: String },
    message: { type: String, default: "" },
  },
  { timestamps: true }
);

export interface IAIConversation extends Document {
  conversationId: string;
  deviceId: string;
  title: string;
  summary: string;
  lastMessageAt: Date;
}

const AIConversationSchema = new Schema<IAIConversation>(
  {
    conversationId: { type: String, required: true, unique: true, index: true },
    deviceId: { type: String, default: "owner", index: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    summary: { type: String, default: "", maxlength: 1000 },
    lastMessageAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

export interface IAIMessageToolCall {
  toolName: string;
  status: string;
  actionLogId?: string;
  message: string;
  undoable?: boolean;
  requiresConfirmation?: boolean;
}

export interface IAIMessage extends Document {
  conversationId: string;
  role: "user" | "assistant" | "system";
  content: string;
  languageDetected?: string;
  layerUsed?: string;
  modelUsed?: string;
  toolCalls: IAIMessageToolCall[];
}

const AIMessageSchema = new Schema<IAIMessage>(
  {
    conversationId: { type: String, required: true, index: true },
    role: { type: String, enum: ["user", "assistant", "system"], required: true },
    content: { type: String, required: true, maxlength: 16000 },
    languageDetected: { type: String, default: "English" },
    layerUsed: { type: String, default: "" },
    modelUsed: { type: String, default: "" },
    toolCalls: { type: Schema.Types.Mixed, default: [] },
  },
  { timestamps: true }
);
AIMessageSchema.index({ conversationId: 1, createdAt: 1 });

export interface IAIMemory extends Document {
  key: string;
  category: "preference" | "study_goal" | "schedule" | "context" | "instruction";
  content: string;
  source: "auto" | "manual";
  active: boolean;
}

const AIMemorySchema = new Schema<IAIMemory>(
  {
    key: { type: String, required: true, unique: true, trim: true, maxlength: 100 },
    category: {
      type: String,
      enum: ["preference", "study_goal", "schedule", "context", "instruction"],
      default: "preference",
      index: true,
    },
    content: { type: String, required: true, trim: true, maxlength: 600 },
    source: { type: String, enum: ["auto", "manual"], default: "manual" },
    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

export interface IReminder extends Document {
  title: string;
  remindAt: string;
  taskId?: string;
  notes: string;
  status: "scheduled" | "triggered" | "dismissed";
}

const ReminderSchema = new Schema<IReminder>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    remindAt: { type: String, required: true, index: true },
    taskId: { type: String },
    notes: { type: String, default: "" },
    status: { type: String, enum: ["scheduled", "triggered", "dismissed"], default: "scheduled" },
  },
  { timestamps: true }
);

export const CommuteCardModel = getModel<ICommuteCard>("CommuteCard", CommuteCardSchema);
export const SyncOperationLogModel = getModel<ISyncOperationLog>("SyncOperationLog", SyncOperationLogSchema);
export const AIConversationModel = getModel<IAIConversation>("AIConversation", AIConversationSchema);
export const AIMessageModel = getModel<IAIMessage>("AIMessage", AIMessageSchema);
export const AIMemoryModel = getModel<IAIMemory>("AIMemory", AIMemorySchema);
export const ReminderModel = getModel<IReminder>("Reminder", ReminderSchema);
