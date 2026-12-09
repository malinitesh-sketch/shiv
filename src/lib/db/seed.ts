import {
  CommuteCardModel,
  ExamModel,
  RoadmapTopicModel,
  SubjectModel,
  UserSettingsModel,
} from "./models";
import {
  DEFAULT_EXAMS,
  DEFAULT_SUBJECTS,
  DEFAULT_USER_SETTINGS,
  DSA_TOPICS,
  JAVA_TOPICS,
  PYTHON_TOPICS,
  STARTER_COMMUTE_CARDS,
} from "./academicDefaults";

let seededInProcess = false;

export async function ensureInitialSeed(): Promise<void> {
  if (seededInProcess) return;

  const settingsCount = await UserSettingsModel.countDocuments({ key: "owner" });
  if (settingsCount === 0) {
    await UserSettingsModel.create(DEFAULT_USER_SETTINGS);
  }

  const subjectCount = await SubjectModel.countDocuments();
  if (subjectCount === 0) {
    await SubjectModel.insertMany(DEFAULT_SUBJECTS);
  }

  const roadmapCount = await RoadmapTopicModel.countDocuments();
  if (roadmapCount === 0) {
    const docs = [
      ...DSA_TOPICS.map((t) => ({
        track: "dsa" as const,
        order: t.order,
        topic: t.topic,
        category: t.category,
        theoryDone: t.theoryDone,
        implementationDone: false,
        questionsAttempted: 0,
        questionsSolved: 0,
        revisionNeeded: Boolean(t.revisionNeeded),
        notes: t.notes ?? "",
      })),
      ...PYTHON_TOPICS.map((topic, idx) => ({
        track: "python" as const,
        order: idx + 1,
        topic,
        category: "Python & FastAPI",
        theoryDone: false,
        implementationDone: false,
        questionsAttempted: 0,
        questionsSolved: 0,
        revisionNeeded: false,
        notes: "",
      })),
      ...JAVA_TOPICS.map((topic, idx) => ({
        track: "java" as const,
        order: idx + 1,
        topic,
        category: "Advanced Java",
        theoryDone: false,
        implementationDone: false,
        questionsAttempted: 0,
        questionsSolved: 0,
        revisionNeeded: false,
        notes: "",
      })),
    ];
    await RoadmapTopicModel.insertMany(docs);
  }

  const cardCount = await CommuteCardModel.countDocuments();
  if (cardCount === 0) {
    await CommuteCardModel.insertMany(
      STARTER_COMMUTE_CARDS.map(({ _id: _omit, ...rest }) => rest)
    );
  }

  const examCount = await ExamModel.countDocuments();
  if (examCount === 0) {
    await ExamModel.insertMany(
      DEFAULT_EXAMS.map(({ _id: _omit, ...rest }) => rest)
    );
  }

  seededInProcess = true;
}
