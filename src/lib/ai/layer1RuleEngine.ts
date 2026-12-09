import { getISTDateString } from "@/lib/utils";
import type { ParsedIntent, SupportedLanguage } from "./types";

function normalizeGujaratiDigits(input: string): string {
  const gujDigits = "૦૧૨૩૪૫૬૭૮૯";
  return input.replace(/[૦-૯]/g, (ch) => String(gujDigits.indexOf(ch)));
}

export function detectLanguage(text: string): SupportedLanguage {
  if (/[\u0A80-\u0AFF]/.test(text)) return "Gujarati";
  const lower = text.toLowerCase();
  const gujRoman =
    /\b(kale|aaje|karyu|karvu|karvanu|chhe|che|samjhatu|nathi|thayu|banav|badha|sudhi|nu|na|ni|mane|mare|maru|aavdtu|rakhje|karje|dau|kari)\b/;
  const hinRoman = /\b(kal|aaj|karo|kiya|nahi|samajh|mujhe|saare|tak|hai|mein|karna|shift)\b/;
  const hasGuj = gujRoman.test(lower);
  const hasHin = hinRoman.test(lower);
  if (hasGuj && !hasHin) return "Gujarati";
  if (hasHin) return "Hinglish";
  return "English";
}

function resolveRelativeDate(text: string, fallbackOffset = 0): string {
  const lower = text.toLowerCase();
  if (/\b(today|aaje|aaj)\b/.test(lower) || /આજે/.test(text)) return getISTDateString(0);
  if (/\b(tomorrow|kale|kal)\b/.test(lower) || /કાલે/.test(text)) return getISTDateString(1);

  const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];

  const weekdays = [
    { aliases: ["sunday", "ravivar", "રવિવાર"] },
    { aliases: ["monday", "somvar", "સોમવાર"] },
    { aliases: ["tuesday", "mangalvar", "મંગળવાર"] },
    { aliases: ["wednesday", "budhvar", "બુધવાર"] },
    { aliases: ["thursday", "guruvar", "ગુરુવાર"] },
    { aliases: ["friday", "shukravar", "શુક્રવાર"] },
    { aliases: ["saturday", "shanivar", "શનિવાર"] },
  ];

  const now = new Date();
  const istDay = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" })).getDay();
  for (let i = 0; i < weekdays.length; i++) {
    if (weekdays[i].aliases.some((a) => lower.includes(a))) {
      let delta = i - istDay;
      if (delta <= 0) delta += 7;
      return getISTDateString(delta);
    }
  }
  return getISTDateString(fallbackOffset);
}

function detectSubjectCode(text: string): string | undefined {
  const lower = text.toLowerCase();
  const map: Array<[RegExp, string]> = [
    [/\bdbms\b|database/, "DBMS"],
    [/\bcn\b|computer network/, "CN"],
    [/\bdaa\b|design and analysis/, "DAA"],
    [/\bppfd\b|full stack/, "PPFD"],
    [/\bqr\b|quantitative/, "QR"],
    [/\bpsnm\b|probability|statistics/, "PSNM"],
    [/\bpss\b|soft skills/, "PSS"],
    [/\bypp\b|yppmcf|yoga/, "YPP"],
  ];
  for (const [re, code] of map) {
    if (re.test(lower)) return code;
  }
  return undefined;
}

function detectCategory(
  text: string
): "college" | "dsa" | "leetcode" | "codechef" | "java" | "python" | "project" | "revision" | "personal" {
  const lower = text.toLowerCase();
  if (/\bleetcode\b|\blc\b/.test(lower) || /લીટકોડ/.test(text)) return "leetcode";
  if (/\bcodechef\b/.test(lower)) return "codechef";
  if (/\brevise|revision\b/.test(lower) || /રિવિઝન/.test(text)) return "revision";
  if (
    /\b(linked list|hashmap|hashset|stack|queue|tree|bst|heap|graph|bfs|dfs|dp|dynamic programming|dsa|backtracking|greedy|recursion|array|string)\b/.test(
      lower
    )
  ) {
    return "dsa";
  }
  if (/\bpython|fastapi\b/.test(lower)) return "python";
  if (/\bjava\b/.test(lower)) return "java";
  if (/\bproject|app|website|github\b/.test(lower)) return "project";
  if (detectSubjectCode(text)) return "college";
  return "personal";
}

export function isBasicDeterministicCommand(rawInstruction: string): boolean {
  const text = normalizeGujaratiDigits(rawInstruction.trim());
  const lower = text.toLowerCase();

  // Deep analytical / multi-step planning questions should route to Layer 2 (Ollama) or Layer 3 (Gemini) when available
  if (
    /\b(explain|why|how does|compare|deep|strategy|roadmap advice|analyze my|weekly analysis|study plan for)\b/i.test(
      lower
    ) &&
    text.length > 45
  ) {
    return false;
  }

  return (
    /(?:leetcode|લીટકોડ|lc)\s*(?:#|problem|no\.?)?\s*\d+/i.test(text) ||
    /\b(add|create|move|reschedule|shift|complete|finish|mark|delete|remove|rakhje|banav|umero|karo)\b/i.test(
      lower
    ) ||
    /(?:ઉમેરો|રાખજે|ખસેડો|સોલ્વ|કર્યું|સમજાતું નથી|નથી આવડતું)/.test(text) ||
    /\b(don'?t understand|samjhatu nathi|samajh nahi|nathi aavdtu|assignment|daily plan|weekly report|exam mode)\b/i.test(
      lower
    )
  );
}

/**
 * Layer 1 Offline Rule Engine — pure TS, zero network/Node dependencies.
 * Works identically on the server and inside the offline PWA.
 */
export function parseLayer1Offline(rawInstruction: string): ParsedIntent {
  const instruction = normalizeGujaratiDigits(rawInstruction.trim());
  const lower = instruction.toLowerCase();
  const languageDetected = detectLanguage(instruction);
  const subjectCode = detectSubjectCode(instruction);

  const baseMeta = {
    languageDetected,
    providerUsed: "rule-based-fallback" as const,
    layerUsed: "layer1_offline" as const,
    modelUsed: "layer1-rule-nlp-v2",
  };

  // 1. Exam mode toggle
  if (/\bexam mode\b/i.test(lower)) {
    const enable = !/\b(off|disable|stop|band|deactivate)\b/i.test(lower);
    return {
      ...baseMeta,
      toolName: "toggleExamMode",
      args: { enabled: enable },
      explanation: `${enable ? "Enable" : "Disable"} Exam Mode (requires confirmation).`,
    };
  }

  // 2. Reschedule all pending / unfinished tasks
  if (
    (/\b(reschedule|replan|shift|move)\b/i.test(lower) &&
      /\b(all|pending|overdue|missed|unfinished|incomplete|badha|saare)\b/i.test(lower)) ||
    /બધા/.test(instruction)
  ) {
    return {
      ...baseMeta,
      toolName: "rescheduleAllPending",
      args: {},
      explanation: "Intelligently reschedule overdue/pending tasks into available slots.",
    };
  }

  // 2a. Empathetic pending review when user says "today no tasks completed" / "nothing completed"
  if (
    /\b(no tasks? completed|nothing completed|none completed|didn.?t complete|couldn.?t complete|0 tasks? done|zero tasks|nathi thayu|nathi karyu|nahi hua|nahi kiya)\b/i.test(
      lower
    )
  ) {
    return {
      ...baseMeta,
      toolName: "getPendingTasks",
      args: { reason: "no_tasks_completed" },
      explanation: "Review pending tasks so important ones can move forward.",
    };
  }

  // 2b. Read tasks / pending tasks / daily plan / progress / schedule suggestions / reminders
  if (/\b(remind me|reminder|set a reminder|યાદ અપાવજે)\b/i.test(lower)) {
    const targetDate = resolveRelativeDate(instruction, 0);
    const timeMatch = instruction.match(/\b(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/i);
    const title = instruction
      .replace(/\b(remind me|set a reminder|reminder|to|at|tomorrow|today|kale|kal|aaj)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    return {
      ...baseMeta,
      toolName: "createReminder",
      args: {
        title: title || instruction.slice(0, 120),
        remindAt: `${targetDate}${timeMatch ? ` ${timeMatch[1].toUpperCase()}` : ""}`,
        notes: instruction,
      },
      explanation: `Schedule reminder "${title || instruction}" for ${targetDate}${timeMatch ? ` at ${timeMatch[1]}` : ""}.`,
    };
  }

  if (/\b(pending tasks?|unfinished tasks?|what is pending|baaki tasks?)\b/i.test(lower)) {
    return {
      ...baseMeta,
      toolName: "getPendingTasks",
      args: {},
      explanation: "Fetch pending and overdue tasks.",
    };
  }

  if (/\b(show|get|list|view|my)\b.*\b(tasks?|task history)\b/i.test(lower) && !/\b(add|create|delete|move)\b/i.test(lower)) {
    return {
      ...baseMeta,
      toolName: "getTasks",
      args: { date: /\b(today|tomorrow|yesterday|aaj|kal)\b/i.test(lower) ? resolveRelativeDate(instruction, 0) : undefined },
      explanation: "Retrieve your tasks from SHIV.",
    };
  }

  if (/\b(my progress|how.?s my progress|study progress|dsa progress|leetcode progress|progress dikhao)\b/i.test(lower)) {
    return {
      ...baseMeta,
      toolName: "getProgress",
      args: {},
      explanation: "Summarize your real task, DSA, LeetCode, CodeChef, and Python progress.",
    };
  }

  if (/\b(suggest.*schedule|university from|college from|keep .* hours? for|free slot|conflict)\b/i.test(lower)) {
    return {
      ...baseMeta,
      toolName: "suggestSchedule",
      args: {
        date: resolveRelativeDate(instruction, 0),
        instruction,
      },
      explanation: "Inspect existing schedule and suggest conflict-free study slots.",
    };
  }

  if (/\b(show|get|what.?s|view)\b.*\b(daily plan|today.?s plan|tomorrow.?s plan|schedule)\b/i.test(lower)) {
    return {
      ...baseMeta,
      toolName: "getDailyPlan",
      args: { date: resolveRelativeDate(instruction, 0) },
      explanation: "Inspect your scheduled missions and timetable.",
    };
  }

  if (/\b(plan tomorrow|plan today|create daily plan|daily plan|daily mission|plan my day|aaj no plan|aaj ka plan)\b/i.test(lower)) {
    return {
      ...baseMeta,
      toolName: "generateDailyPlan",
      args: { date: resolveRelativeDate(instruction, /\btomorrow|kale|kal|કાલે\b/i.test(lower) ? 1 : 0) },
      explanation: "Generate 2–3 balanced daily missions respecting college & sleep hours.",
    };
  }

  // 3. Weekly report / productivity analysis
  if (/\b(weekly report|weekly summary|report)\b/i.test(lower)) {
    return {
      ...baseMeta,
      toolName: "generateWeeklyReport",
      args: {},
      explanation: "Generate a fresh weekly study & coding report from your real metrics.",
    };
  }
  if (/\b(analy[sz]e|productivity|improve|suggestion|recommend)\b/i.test(lower)) {
    return {
      ...baseMeta,
      toolName: "analyzeProductivity",
      args: {},
      explanation: "Analyze recent study sessions, learning gaps, and pending workload.",
    };
  }

  // 4b. Batch LeetCode practice questions (e.g. "Add 5 LeetCode questions for tomorrow")
  const lcBatchMatch = lower.match(
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\s+(?:more\s+)?(?:leetcode|lc)\s+(?:questions?|problems?|qs)\b/i
  );
  if (lcBatchMatch) {
    const wordMap: Record<string, number> = {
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
    const rawNum = lcBatchMatch[1].toLowerCase();
    const batchCount = Math.min(10, Math.max(1, wordMap[rawNum] || Number(rawNum) || 1));
    const scheduledDate = resolveRelativeDate(instruction, 0);
    return {
      ...baseMeta,
      toolName: "createTask",
      args: {
        title: "LeetCode Practice Question",
        category: "leetcode",
        subjectCode: "",
        scheduledDate,
        priority: "medium",
        estimatedMinutes: 25,
        batchCount,
      },
      explanation: `Add ${batchCount} LeetCode practice task(s) to ${scheduledDate}.`,
    };
  }

  // 5. LeetCode progress
  const lcMatch = instruction.match(/(?:leetcode|લીટકોડ|lc)\s*(?:#|problem|no\.?)?\s*(\d{1,4})/i);
  if (lcMatch) {
    const problemNumber = Number(lcMatch[1]);
    const isSolved =
      /\b(solved|ac|accepted|done|completed|karyu|kiya)\b/i.test(lower) ||
      /(?:કર્યું|સોલ્વ|પૂર્ણ|પૂરું)/.test(instruction);
    const isAttempted =
      /\b(attempted|tried|tle|wa|stuck)\b/i.test(lower) || /(?:પ્રયાસ)/.test(instruction);
    const isRevision =
      /\b(revise|revision|forgot)\b/i.test(lower) || /(?:રિવિઝન)/.test(instruction);
    const status = isRevision
      ? "needs_revision"
      : isSolved && !isAttempted
        ? "solved"
        : isAttempted
          ? "attempted"
          : "planned";

    return {
      ...baseMeta,
      toolName: "recordLeetCodeProgress",
      args: {
        problemNumber,
        status,
        language: /\bpython\b/i.test(lower) ? "Python" : "Java",
        notes: instruction,
      },
      explanation: `Record LeetCode #${problemNumber} as "${status}".`,
    };
  }

  // 6. CodeChef progress
  if (/\bcodechef\b/i.test(lower)) {
    const isSolved = /\b(solved|ac|completed|karyu|kiya)\b/i.test(lower);
    const codeMatch = instruction.match(/\b([A-Z]{2,8}\d{0,4})\b/);
    return {
      ...baseMeta,
      toolName: "recordCodeChefProgress",
      args: {
        entryType: /\bcontest|starters\b/i.test(lower) ? "contest" : "practice",
        problemCode: codeMatch?.[1] ?? "",
        title: instruction.slice(0, 80),
        status: isSolved ? "solved" : "attempted",
        sessionDate: resolveRelativeDate(instruction, 0),
        notes: instruction,
      },
      explanation: "Record CodeChef practice/contest entry.",
    };
  }

  // 7. Learning Gap (English / Gujarati / Hinglish)
  if (
    /\b(don'?t understand|not clear|confused|doubt|samjhatu nathi|samajh nahi|nathi aavdtu)\b/i.test(
      lower
    ) ||
    /(?:સમજાતું નથી|ખ્યાલ નથી|નથી આવડતું)/.test(instruction)
  ) {
    const area = /\b(python|fastapi)\b/i.test(lower)
      ? "Python"
      : /\bjava\b/i.test(lower)
        ? "Java"
        : /\bdaa\b/i.test(lower)
          ? "DAA"
          : (subjectCode as "DBMS" | "CN" | "PSNM" | "QR" | undefined) ?? "DSA";
    const topicClean = instruction
      .replace(/^(i\s+don'?t\s+understand|mujhe|mane|mare)\s+/i, "")
      .replace(/^(મને|મારે)\s+/u, "")
      .replace(/\s+(samjhatu nathi|samajh nahi aata|not clear).*$/i, "")
      .replace(/\s*(સમજાતું નથી|ખ્યાલ નથી|નથી આવડતું)[.।]?$/u, "")
      .trim();

    return {
      ...baseMeta,
      toolName: "createLearningGap",
      args: {
        area,
        topic: topicClean || instruction.slice(0, 70),
        description: instruction,
        severity: "medium",
      },
      explanation: `Log learning gap under ${area} and schedule a revision task.`,
    };
  }

  // 8. Delete task (high risk -> confirmation)
  if (/\b(delete|remove|hatao|delete kar)\b/i.test(lower) || /કાઢી નાખો/.test(instruction)) {
    const query = instruction
      .replace(/\b(delete|remove|task|please|karo|kar|hatao)\b/gi, "")
      .trim();
    return {
      ...baseMeta,
      toolName: "deleteTask",
      args: { query },
      explanation: `Delete matching task "${query}" (requires confirmation).`,
    };
  }

  // 9. Reschedule / Move specific task
  if (/\b(move|reschedule|shift|postpone|khasedo)\b/i.test(lower) || /(?:લઈ જાઓ|ખસેડો)/.test(instruction)) {
    const targetDate = resolveRelativeDate(instruction, 1);
    const cleaned = instruction
      .replace(
        /\b(move|reschedule|shift|postpone|today'?s|aaj ka|aaj nu|task|to|ko|par|on|sunday|monday|tuesday|wednesday|thursday|friday|saturday|tomorrow|kal|kale)\b/gi,
        " "
      )
      .replace(/\s+/g, " ")
      .trim();

    return {
      ...baseMeta,
      toolName: "rescheduleTask",
      args: {
        query: cleaned || "Python",
        newDate: targetDate,
      },
      explanation: `Move matching task to ${targetDate}.`,
    };
  }

  // 10. Complete task
  if (
    (/\b(complete|finish|mark.*done|completed|done)\b/i.test(lower) || /પૂરું થયું/.test(instruction)) &&
    !/\bassignment\b/i.test(lower)
  ) {
    const query = instruction
      .replace(/\b(mark|as|completed|complete|finished|finish|done|task)\b/gi, "")
      .trim();
    return {
      ...baseMeta,
      toolName: "completeTask",
      args: { query },
      explanation: `Mark matching task "${query}" as completed.`,
    };
  }

  // 11. Assignment creation
  if (/\b(assignment|lab file|submission)\b/i.test(lower) || /અસાઇનમેન્ટ/.test(instruction)) {
    const dueDate = resolveRelativeDate(instruction, 2);
    return {
      ...baseMeta,
      toolName: "createAssignment",
      args: {
        subjectCode: subjectCode || "DBMS",
        title:
          instruction
            .replace(/\b(create|add|new|a|an|due|on|by|tak|sudhi)\b/gi, " ")
            .replace(/\s+/g, " ")
            .trim() || `${subjectCode || "College"} Assignment`,
        dueDate,
        priority: "high",
      },
      explanation: `Create ${subjectCode || "college"} assignment due ${dueDate}.`,
    };
  }

  // 12. Change priority
  if (/\b(priority|urgent|important|critical|high priority)\b/i.test(lower)) {
    const priority = /\bcritical|urgent\b/i.test(lower)
      ? "critical"
      : /\bhigh\b/i.test(lower)
        ? "high"
        : /\blow\b/i.test(lower)
          ? "low"
          : "medium";
    const query = instruction
      .replace(/\b(set|change|make|priority|to|of|task|high|medium|low|critical|urgent)\b/gi, "")
      .trim();
    return {
      ...baseMeta,
      toolName: "updateTask",
      args: { query, priority },
      explanation: `Update priority of "${query}" to ${priority}.`,
    };
  }

  // 13. Syllabus / Roadmap update
  if (/\b(syllabus|unit|topic theory|implementation done|roadmap)\b/i.test(lower)) {
    return {
      ...baseMeta,
      toolName: "updateSyllabusProgress",
      args: {
        topic: instruction,
        subjectCode: subjectCode ?? "",
        theoryDone: /\btheory\b/i.test(lower),
        implementationDone: /\bimplement|code|java|python\b/i.test(lower),
      },
      explanation: "Update syllabus or roadmap topic progress.",
    };
  }

  // 14. Default: Create Task (supports English, Gujarati Unicode like "કાલે DAA નું revision રાખજે.", Roman Gujarati like "Shiv, kale mare DSA karvanu chhe.", Hinglish)
  const scheduledDate = resolveRelativeDate(instruction, 0);
  const category = detectCategory(instruction);
  const cleanedTitle = instruction
    .replace(/^(?:hey\s+)?shiv[\s,:-]+/i, "")
    .replace(/^(tomorrow|today|kale|kal|aaj|aaje)\s+/i, "")
    .replace(/^(કાલે|આજે)\s+/u, "")
    .replace(/\b(mare|mane|karvanu\s+(?:chhe|che)|karvu\s+(?:chhe|che)|karna\s+hai)\b/gi, " ")
    .replace(/^(add|create|make|banav|umero|karo)\s+/i, "")
    .replace(/\s+(add karo|add kar|banav|umero|rakhje|karje)$/i, "")
    .replace(/\s*(રાખજે|ઉમેરો|કરજે)[.।]?$/u, "")
    .replace(/\s*(નું|નો|ની)\s+/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[.,!?\s]+|[.,!?\s]+$/g, "")
    .trim();

  const finalTitle =
    cleanedTitle.toUpperCase() === "DSA" ? "DSA Practice (Linked List starter)" : cleanedTitle || instruction.slice(0, 90);

  return {
    ...baseMeta,
    toolName: "createTask",
    args: {
      title: finalTitle,
      category,
      subjectCode: subjectCode ?? "",
      scheduledDate,
      priority: /\burgent|important|exam|assignment\b/i.test(lower) ? "high" : "medium",
      estimatedMinutes: 45,
    },
    explanation: `Create ${category} task "${finalTitle}" for ${scheduledDate}.`,
  };
}
