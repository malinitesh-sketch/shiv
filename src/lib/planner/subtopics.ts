export interface TaskSubtopic {
  id: string;
  title: string;
  done: boolean;
}

const TOPIC_BLUEPRINTS: Array<{ match: RegExp; topics: string[] }> = [
  {
    match: /\blinked\s*list|singly|doubly|circular/i,
    topics: [
      "Node class & singly traversal in Java",
      "Insert at head, tail & k-th position",
      "Delete node & search value",
      "Reverse Linked List (Iterative & Recursive)",
      "Fast/Slow pointers (Middle & Cycle detect)",
      "Merge Two Sorted Lists & Nth from end",
      "Doubly & Circular Linked List basics",
    ],
  },
  {
    match: /\bhash\s*map|hash\s*set|hashing|collision/i,
    topics: [
      "Hash function & bucket array concepts",
      "Collision handling (Chaining & Open Addressing)",
      "Java HashMap & HashSet API internals",
      "Frequency map & Two-Sum pattern",
      "Subarray Sum / Prefix-Hash pattern",
    ],
  },
  {
    match: /\bstack\b/i,
    topics: [
      "Array & LinkedList Stack implementation in Java",
      "Valid Parentheses & Min Stack",
      "Next Greater Element (Monotonic Stack)",
      "Infix / Postfix evaluation basics",
    ],
  },
  {
    match: /\bqueue|deque/i,
    topics: [
      "Circular Array & Linked Queue in Java",
      "ArrayDeque & Sliding Window Maximum",
      "Implement Queue using Stacks",
    ],
  },
  {
    match: /\bbinary\s*search\s*tree|\bbst\b|\btrees?\b/i,
    topics: [
      "Binary Tree Node & DFS (Pre/In/Postorder)",
      "Level-Order BFS Traversal (Queue)",
      "Height, Diameter & Balanced Check",
      "BST Search, Insert & Delete in Java",
      "Lowest Common Ancestor (LCA) & Validate BST",
    ],
  },
  {
    match: /\bgraph|bfs|dfs|dijkstra|topological/i,
    topics: [
      "Adjacency List representation in Java",
      "BFS traversal & shortest unweighted path",
      "DFS traversal & connected components",
      "Cycle detection & Topological sort",
    ],
  },
  {
    match: /\bdynamic\s*programming|\bdp\b|memoization/i,
    topics: [
      "Recursion to Memoization (Top-Down)",
      "Tabulation (Bottom-Up 1D DP)",
      "0/1 Knapsack & Subset Sum pattern",
      "LCS / String 2D DP basics",
    ],
  },
  {
    match: /\bdsa\b|algorithm|daa/i,
    topics: [
      "Core concept & time/space complexity",
      "Dry-run edge cases on paper",
      "Clean Java implementation",
      "Solve 2 practice problems",
    ],
  },
  {
    match: /\bleetcode|lc\b/i,
    topics: [
      "Understand constraints & brute-force idea",
      "Optimize complexity & write clean Java code",
      "Note edge cases & revisit mistake patterns",
    ],
  },
  {
    match: /\bpython|fastapi|ppfd/i,
    topics: [
      "Review syntax & Pydantic models",
      "Build & test endpoint logic",
      "Verify edge cases & status codes",
    ],
  },
  {
    match: /\bdbms|sql|normalization/i,
    topics: [
      "Read unit theory & key definitions",
      "Practice SQL / ER / Normalization queries",
      "Write quick summary notes",
    ],
  },
];

export function suggestSubtopicsForTask(
  title: string,
  category?: string,
  subjectCode?: string
): TaskSubtopic[] {
  const haystack = `${title} ${category || ""} ${subjectCode || ""}`;
  for (const bp of TOPIC_BLUEPRINTS) {
    if (bp.match.test(haystack)) {
      return bp.topics.map((t, idx) => ({
        id: `sub_${idx + 1}_${t.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 18)}`,
        title: t,
        done: false,
      }));
    }
  }
  return [
    { id: "sub_1_concept", title: "Review theory & core concept", done: false },
    { id: "sub_2_practice", title: "Implement / solve examples", done: false },
    { id: "sub_3_verify", title: "Revise mistakes & summarize", done: false },
  ];
}
