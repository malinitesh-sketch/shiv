# SHIV — AI Agent Tools & Hybrid Provider Routing

## Three-Layer Hybrid Routing (`AIProviderManager`)
1. **Layer 1 — Offline Rule Engine (`layer1RuleEngine.ts`)**: Runs locally (and offline inside the PWA via IndexedDB queue) for deterministic English, Gujarati Unicode, Roman Gujarati, and Hinglish commands.
2. **Layer 2 — Local Ollama (`ollama.ts`)**: Private `OLLAMA_BASE_URL` (default `http://localhost:11434`, `qwen2.5:7b`) used for deep reasoning, complex natural language, learning-gap analysis, and study planning. Automatically falls back to Layer 3 or Layer 1 if unreachable.
3. **Layer 3 — Optional Gemini (`gemini.ts`)**: Server-side multimodal model (`gemini-3-flash-preview`) used for image/screenshot/PDF Drop Zone extraction and cloud deep-reasoning fallback when configured.

All layers output structured intents validated by **Zod** and executed through the single shared action executor (`src/lib/ai/agent.ts`), maintaining `aiActionLogs` (`layerUsed`, `modelUsed`, `operationId`) and snapshot-backed **Undo**.

## Registered Server-Side Tools
| Tool | Risk | Auto-Execute | Undoable | Description |
|---|---|---|---|---|
| `createTask` | Low | Yes | Yes | Create a study/coding/assignment task |
| `updateTask` | Low | Yes | Yes | Edit title, priority, notes, duration, or subject |
| `completeTask` | Low | Yes | Yes | Mark a task completed and record timestamp |
| `rescheduleTask` | Low | Yes | Yes | Move a task to a new date/slot |
| `rescheduleAllPending` | High | Confirm (>3 tasks) | Yes | Bulk-reschedule overdue/pending tasks intelligently |
| `deleteTask` | High | Confirm | Yes | Delete a task (requires confirmation) |
| `createAssignment` | Low | Yes | Yes | Create college assignment with subject & due date |
| `recordLeetCodeProgress` | Low | Yes | Yes | Record LeetCode problem status (`attempted`/`solved`/`planned`/`needs_revision`) |
| `recordCodeChefProgress` | Low | Yes | Yes | Record CodeChef practice/contest entry |
| `createLearningGap` | Low | Yes | Yes | Log concept gap and auto-schedule a revision task |
| `updateSyllabusProgress` | Low | Yes | Yes | Update unit/topic completion or roadmap progress |
| `generateDailyPlan` | Low | Yes | Yes | Generate 2–3 focused daily missions respecting routine & Exam Mode |
| `generateWeeklyReport` | Low | Yes | No | Compute productivity/DSA/college analytics report |
| `toggleExamMode` | High | Confirm | Yes | Switch Exam Mode on/off and reprioritize workload |

## Drop Zone Evidence Rules
- Distinguish `solved`, `attempted`, `planned`, and `discussed`.
- Never mark a LeetCode/CodeChef problem `solved` without explicit completion evidence.
- Never invent missing deadlines; route uncertain classifications to `needs_review`.
