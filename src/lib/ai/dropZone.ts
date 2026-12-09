import type { DropClassification } from "@/lib/db/models";
import { getISTDateString } from "@/lib/utils";

export interface AnalyzedDropItem {
  classification: DropClassification;
  confidence: number;
  summary: string;
  extractedData: Record<string, unknown>;
  missingInfo: string[];
  needsReview: boolean;
}

const SUBJECT_ALIASES: Record<string, string> = {
  dbms: "DBMS",
  "database management": "DBMS",
  cn: "CN",
  "computer network": "CN",
  "computer networks": "CN",
  daa: "DAA",
  algorithm: "DAA",
  algorithms: "DAA",
  ppfd: "PPFD",
  python: "PPFD",
  "full stack": "PPFD",
  qr: "QR",
  quantitative: "QR",
  psnm: "PSNM",
  probability: "PSNM",
  statistics: "PSNM",
  pss: "PSS",
  "soft skills": "PSS",
  yoga: "YPP",
  ypp: "YPP",
};

function detectSubjectCode(text: string): string | undefined {
  const lower = text.toLowerCase();
  for (const [alias, code] of Object.entries(SUBJECT_ALIASES)) {
    if (lower.includes(alias)) return code;
  }
  return undefined;
}

function detectDateHint(text: string): string | undefined {
  const lower = text.toLowerCase();
  if (/\b(today|aaje|aaj)\b/.test(lower)) return getISTDateString(0);
  if (/\b(tomorrow|kale|kal)\b/.test(lower)) return getISTDateString(1);

  const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];

  const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  for (let i = 0; i < weekdays.length; i++) {
    if (lower.includes(weekdays[i])) {
      const now = new Date();
      const istDay = new Date(
        now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
      ).getDay();
      let delta = i - istDay;
      if (delta <= 0) delta += 7;
      return getISTDateString(delta);
    }
  }
  return undefined;
}

/**
 * Extracts Units and Topics from syllabus text without fabricating unprinted items.
 */
export function parseSyllabusStructure(text: string): Array<{
  unitNumber: number;
  title: string;
  topics: Array<{ title: string; subtopics: string[] }>;
}> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const units: Array<{
    unitNumber: number;
    title: string;
    topics: Array<{ title: string; subtopics: string[] }>;
  }> = [];

  let currentUnit: (typeof units)[number] | null = null;

  for (const line of lines) {
    const unitMatch = line.match(/^(?:unit|module|chapter)\s*[-:#.]?\s*(\d+)\s*[:\-–.]?\s*(.*)$/i);
    if (unitMatch) {
      const unitNumber = Number(unitMatch[1]);
      const title = unitMatch[2]?.trim() || `Unit ${unitNumber}`;
      currentUnit = { unitNumber, title, topics: [] };
      units.push(currentUnit);
      continue;
    }

    if (currentUnit) {
      const cleaned = line.replace(/^[-*•\d.)]+\s*/, "").trim();
      if (!cleaned) continue;
      if (cleaned.includes(":")) {
        const [topicTitle, rest] = cleaned.split(":", 2);
        const subtopics = rest
          .split(/[,;]/)
          .map((s) => s.trim())
          .filter(Boolean);
        currentUnit.topics.push({ title: topicTitle.trim(), subtopics });
      } else {
        currentUnit.topics.push({ title: cleaned, subtopics: [] });
      }
    }
  }

  return units;
}

export function classifyDropContent(params: {
  inputType: "text" | "image" | "pdf" | "link" | "code";
  rawContent: string;
  fileName?: string;
}): AnalyzedDropItem {
  const text = (params.rawContent || "").trim();
  const lower = text.toLowerCase();
  const subjectCode = detectSubjectCode(text);
  const dateHint = detectDateHint(text);

  // 1. Syllabus PDF / structured syllabus text
  const syllabusUnits =
    params.inputType === "pdf" || /\b(unit\s*1|module\s*1|syllabus)\b/i.test(text)
      ? parseSyllabusStructure(text)
      : [];
  if (syllabusUnits.length > 0) {
    const missingInfo: string[] = [];
    if (!subjectCode) missingInfo.push("Subject code (e.g., DAA, DBMS, CN)");
    return {
      classification: "Reference Material",
      confidence: subjectCode ? 0.9 : 0.72,
      summary: `Extracted ${syllabusUnits.length} syllabus unit(s)${subjectCode ? ` for ${subjectCode}` : ""}.`,
      extractedData: {
        isSyllabus: true,
        subjectCode: subjectCode ?? "",
        units: syllabusUnits,
      },
      missingInfo,
      needsReview: true,
    };
  }

  // 2. LeetCode detection with strict solved vs attempted vs discussed vs planned evidence
  const lcMatch = text.match(/(?:leetcode|lc)\s*(?:#|problem|no\.?)?\s*(\d{1,4})/i);
  if (lcMatch) {
    const problemNumber = Number(lcMatch[1]);
    const hasSolvedEvidence = /\b(solved|accepted|ac|completed|kar\s*liya|karyu|done|finished)\b/i.test(
      lower
    );
    const hasAttemptedEvidence = /\b(attempted|tried|tle|wrong\s*answer|wa|error|stuck|half)\b/i.test(
      lower
    );
    const hasDiscussedEvidence = /\b(discussed|read|watched|saw|noted)\b/i.test(lower);
    const hasRevisionEvidence = /\b(revise|revision|forgot|tricky)\b/i.test(lower);

    let status: "solved" | "attempted" | "discussed" | "planned" | "needs_revision" = "planned";
    if (hasSolvedEvidence && !hasAttemptedEvidence && !hasDiscussedEvidence) {
      status = "solved";
    } else if (hasRevisionEvidence) {
      status = "needs_revision";
    } else if (hasAttemptedEvidence) {
      status = "attempted";
    } else if (hasDiscussedEvidence) {
      status = "discussed";
    }

    const ambiguous = status === "planned" || (hasSolvedEvidence && hasAttemptedEvidence);
    return {
      classification: "LeetCode Progress",
      confidence: ambiguous ? 0.65 : 0.92,
      summary: `LeetCode #${problemNumber} detected with status "${status}".`,
      extractedData: {
        problemNumber,
        status,
        language: /\bpython\b/i.test(lower) ? "Python" : "Java",
        notes: text,
      },
      missingInfo: ambiguous ? ["Confirm whether problem was solved, attempted, or only planned"] : [],
      needsReview: ambiguous,
    };
  }

  // 3. CodeChef detection
  if (/\bcodechef\b/i.test(lower) || /\b(starters|cookoff|lunchtime)\s*\d+/i.test(lower)) {
    const solved = /\b(solved|accepted|ac|completed|karyu)\b/i.test(lower);
    const attempted = /\b(attempted|tried|wa|tle)\b/i.test(lower);
    const status = solved ? "solved" : attempted ? "attempted" : "planned";
    const codeMatch = text.match(/\b([A-Z]{2,8}\d{0,4})\b/);
    return {
      classification: "CodeChef Progress",
      confidence: 0.85,
      summary: `CodeChef activity detected (${status}).`,
      extractedData: {
        problemCode: codeMatch?.[1] ?? "",
        title: text.slice(0, 80),
        status,
        sessionDate: getISTDateString(0),
        notes: text,
      },
      missingInfo: solved || attempted ? [] : ["Confirm whether problem was solved or attempted"],
      needsReview: !solved && !attempted,
    };
  }

  // 4. Learning gap detection (English / Hinglish / Gujarati)
  if (
    /\b(don'?t understand|not clear|confused|doubt|struggling|samjhatu nathi|samajh nahi|nathi aavdtu|mushkil|hard lag)\b/i.test(
      lower
    )
  ) {
    const area = /\b(hash|linked list|stack|queue|tree|graph|dp|recursion|dsa)\b/i.test(lower)
      ? "DSA"
      : /\bdaa\b/i.test(lower)
        ? "DAA"
        : /\bpython|fastapi\b/i.test(lower)
          ? "Python"
          : /\bjava\b/i.test(lower)
            ? "Java"
            : (subjectCode as "DBMS" | "CN" | "PSNM" | "QR" | undefined) ?? "DSA";

    return {
      classification: "Learning Gap",
      confidence: 0.88,
      summary: `Learning gap in ${area}: "${text.slice(0, 80)}"`,
      extractedData: {
        area,
        topic: text.slice(0, 80),
        description: text,
        severity: "medium",
        scheduleRevision: true,
      },
      missingInfo: [],
      needsReview: false,
    };
  }

  // 5. Assignment detection (text or image/screenshot)
  if (
    /\b(assignment|lab\s*manual|submission|homework|practical\s*file|submit)\b/i.test(lower) ||
    (params.inputType === "image" && /assignment/i.test(params.fileName || text))
  ) {
    const missingInfo: string[] = [];
    if (!subjectCode) missingInfo.push("Subject (e.g., DBMS, CN, DAA, PPFD)");
    if (!dateHint) missingInfo.push("Due date");
    if (!text) missingInfo.push("Assignment title/details from screenshot");
    return {
      classification: "Assignment",
      confidence: missingInfo.length === 0 ? 0.9 : 0.62,
      summary: `Assignment${subjectCode ? ` (${subjectCode})` : ""}${dateHint ? ` due ${dateHint}` : ""}.`,
      extractedData: {
        subjectCode: subjectCode ?? "",
        title: text ? text.slice(0, 90) : params.fileName || "Uploaded Assignment",
        description: text,
        dueDate: dateHint ?? "",
      },
      missingInfo,
      needsReview: missingInfo.length > 0 || params.inputType === "image",
    };
  }

  // 6. Revision Requirement
  if (/\b(revise|revision|revisit|flashcard|review)\b/i.test(lower)) {
    return {
      classification: "Revision Requirement",
      confidence: 0.84,
      summary: `Revision task: "${text.slice(0, 80)}"`,
      extractedData: {
        title: `Revise: ${text.slice(0, 80)}`,
        subjectCode: subjectCode ?? "",
        scheduledDate: dateHint ?? getISTDateString(1),
        category: "revision",
      },
      missingInfo: [],
      needsReview: false,
    };
  }

  // 7. Completed Work (general practice questions or tasks)
  const completedCountMatch = text.match(/\b(completed|solved|finished|done|karyu|kar\s*liya)\b/i);
  if (completedCountMatch) {
    const numMatch = text.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i);
    const wordNum: Record<string, number> = {
      one: 1,
      two: 2,
      three: 3,
      four: 4,
      five: 5,
      six: 6,
      seven: 7,
      eight: 8,
      nine: 9,
      ten: 10,
    };
    const count = numMatch
      ? wordNum[numMatch[1].toLowerCase()] ?? Number(numMatch[1])
      : 1;
    return {
      classification: "Completed Work",
      confidence: 0.85,
      summary: `Recorded completed work (${count} item${count > 1 ? "s" : ""}): ${text.slice(0, 80)}`,
      extractedData: {
        title: text.slice(0, 90),
        count: Number.isFinite(count) ? count : 1,
        topic: text,
        subjectCode: subjectCode ?? "",
      },
      missingInfo: [],
      needsReview: false,
    };
  }

  // 8. Project Idea
  if (/\b(project idea|build an app|android app|website|hackathon|github|creative lab)\b/i.test(lower)) {
    return {
      classification: "Project Idea",
      confidence: 0.83,
      summary: `Project idea captured: ${text.slice(0, 80)}`,
      extractedData: {
        title: text.slice(0, 80),
        description: text,
        category: /\bandroid\b/i.test(lower) ? "android" : /\bpython|fastapi\b/i.test(lower) ? "python" : "web",
      },
      missingInfo: [],
      needsReview: false,
    };
  }

  // 9. Reference Material (Links / Code / PDFs / Images)
  if (params.inputType === "link" || params.inputType === "code" || /^https?:\/\//i.test(text)) {
    return {
      classification: "Reference Material",
      confidence: 0.8,
      summary: `${params.inputType === "code" ? "Code snippet" : "Reference link"} saved for review.`,
      extractedData: {
        title: params.fileName || text.slice(0, 80),
        url: /^https?:\/\//i.test(text) ? text.split(/\s+/)[0] : "",
        notes: text,
      },
      missingInfo: [],
      needsReview: params.inputType === "image",
    };
  }

  // 10. New Task vs General Note
  if (/\b(add|create|todo|task|practice|implement|learn|study|kale|kal|tomorrow|due)\b/i.test(lower)) {
    return {
      classification: "New Task",
      confidence: 0.78,
      summary: `New task: ${text.slice(0, 80)}`,
      extractedData: {
        title: text.slice(0, 90),
        scheduledDate: dateHint ?? getISTDateString(0),
        subjectCode: subjectCode ?? "",
      },
      missingInfo: [],
      needsReview: false,
    };
  }

  return {
    classification: "General Note",
    confidence: 0.55,
    summary: text ? `Note saved (${text.slice(0, 60)})` : `Uploaded ${params.fileName || params.inputType}`,
    extractedData: { notes: text, fileName: params.fileName },
    missingInfo: ["Classification uncertain — review before converting to a task or assignment"],
    needsReview: true,
  };
}
