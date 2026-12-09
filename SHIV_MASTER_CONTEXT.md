# SHIV — Master Project Context

## Overview
**SHIV** is a personal AI Study Manager and Productivity Operating System built for an engineering student (Division **4CSE4**, Parul Institute of Engineering & Technology, AY 2026-27) to manage college academics, DAA & DSA in Java, LeetCode (500+ target), CodeChef, Python & FastAPI, Advanced Java, daily missions, AI Drop Zone ingestion, Bus Mode, Exam Mode, Sunday Deep Work, Focus Mode, Creative Lab, and Tech Radar.

## Daily Routine & Constraints
- **Wake-up Time**: 4:30 AM (protect healthy sleep; never schedule overnight cramming)
- **Morning Bus**: 5:35 AM – 6:45 AM (Bus Mode optional lightweight revision)
- **College Timing**: 7:30 AM – 2:10 PM (Division 4CSE4)
- **Return Bus**: 2:25 PM – ~4:00 PM (Bus Mode optional revision)
- **Core Preference**: 2–3 meaningful, deep tasks per day rather than hourly context-switching.
- **Sunday**: Reserved for Deep Work (DSA, CodeChef, weekly review, Python/personal projects, Tech Radar) with breaks.

## 4CSE4 Subjects & Timetable (Verified from 4CSE4 Timetable & Sem 4 Booklet)
1. **DBMS** — Database Management System (Rina Kumari / RK)
2. **CN** — Computer Network (Aparajita Biswal / AB)
3. **DAA** — Design and Analysis of Algorithms (Arpit Parekh / AP, Lab: Arnab Mandal / AM)
4. **PPFD** — Programming in Python with Full Stack Development (Mahesh P / MP)
5. **QR** — Quantitative and Reasoning (Dr. Tulsi Sagar Sheth / TSS)
6. **PSNM** — Probability, Statistics and Numerical Methods (Niti Shah / NS)
7. **PSS** — Professional Soft Skills (Dr. Radhika Bali / RB)
8. **YPP** — Yoga and Positive Psychology for Managing Career and Life (Arunesh Pratap Singh / APS)
- **Tuesday Timetable**: Dedicated `CODECHEF` blocks at 07:30–08:25, 09:30–10:25, and 12:20–13:15.
- **Academic Calendar (AY 2026-27)**: Weekly Exams Jan 02–30, 2027; Mid Term Exams Feb 01–06, 2027; Term Work Mar 02–09, 2027; End Sem Practical Mar 22, 2027+; End Sem Theory Apr 05, 2027+.

## Three-Layer Hybrid AI Architecture (Phase 13)
1. **Layer 1 — Offline Rule Engine (`layer1RuleEngine.ts`)**: Pure TypeScript EN / Gujarati Unicode / Roman Gujarati / Hinglish intent parser + IndexedDB offline queue (`shiv_offline_db`) and sync engine.
2. **Layer 2 — Local Ollama AI (`ollama.ts`)**: Private local/LAN Ollama client (`OLLAMA_BASE_URL`, `OLLAMA_MODEL=qwen2.5:7b`) for laptop usage; when running in cloud hosting (`isCloudHostedServer()`), loopback `localhost` Ollama checks are safely bypassed so remote OPPO F29 requests route immediately to Layer 3 Gemini or Layer 1.
3. **Layer 3 — Optional Gemini Cloud AI (`gemini.ts`)**: Server-side multimodal Gemini integration (`gemini-3-flash-preview`) for screenshot/image/PDF Drop Zone extraction and remote Android AI reasoning.

## Resilient `DATABASE_OPTIONAL` Startup Mode (Phase 14)
- `DATABASE_OPTIONAL=true` (default in `.env.local` / `.env.example`) allows SHIV to launch and operate cleanly at `http://localhost:3000` even when MongoDB Atlas is completely unreachable.
- `tryConnectDB()` uses fast 3.5s timeouts + a 15s failure cooldown so offline startup never hangs.
- Authenticated local/offline sessions use HMAC-SHA256 signed `HttpOnly` cookies (`shiv_local_session`) without disabling security or exposing credentials.
- IndexedDB (`shiv_offline_db` v2: `local_tasks`, `sync_queue`, `kv_cache`) supports offline task creation, completion, editing, deletion, dashboard snapshot caching, and queued background sync via `/api/sync`.
- UI surfaces real-time database status badges: `DATABASE CONNECTED`, `OFFLINE MODE`, and `SYNC PENDING`.

## Production Deployment Diagnostic (2026-12-09)
- Production URL: `https://shivai-red.vercel.app`; Vercel project: `shivai`.
- Vercel lists production variables named `MONGODB_URI` and `MONGODB_DB_NAME`, but the securely pulled URI is empty after removing its quotes; `SHIV_MASTER_PAIRING_SECRET` is absent from the production variable list. The deployed `/api/health` reports MongoDB disconnected and `MONGODB_URI` missing.
- Current GET requests to `/api/dashboard`, `/api/settings`, and `/api/tasks`, and POST `/api/planner/daily`, return HTTP 503 because the database is unavailable. GET `/api/auth/session` returns HTTP 200 with `authorized: false` and `needsInitialSetup: true`.
- POST `/api/auth/pair` in bootstrap mode without a master secret returns HTTP 403 while MongoDB is offline. This is the existing production security check, not an authentication bypass or a route failure. A GET to that route returns 405 because pairing is POST-only.
- Vercel log searches for HTTP 500 and error-level entries over the last 24 hours returned no logs. The previously reported dashboard HTTP 500 was not reproduced; the currently observed response is 503, and its reported historical cause is unverified.
- `src/lib/db/connect.ts` uses process environment variables as the single source of truth; Next.js loads local `.env.local`, while Vercel injects production variables. Database errors exposed to API clients are sanitized and never include the URI.
- This checkout has no `capacitor.config.ts` or Android project, so it cannot configure or build the Android production app.
- Do not deploy until the Atlas URI has a non-empty valid value, a strong `SHIV_MASTER_PAIRING_SECRET` is present, and database connectivity is verified. Keep `MONGODB_URI` and all secrets out of client code and Git.

## Personal AI Companion & Autonomous Task Manager (Phase 15)
- **Conversational AI Experience (`src/components/AICompanionChat.tsx`, `src/app/ai/page.tsx`)**: Upgraded `/ai` into a full streaming chat workspace with message bubbles, real-time SSE token rendering, typing indicator, conversation history sidebar (`New Conversation`, switch, delete), auto-scroll, timestamps, provider/layer telemetry badges, EN/ગુજરાતી/Hinglish quick prompts, Web Speech voice input (`en-IN`, `hi-IN`, `gu-IN`), inline confirmation/undo cards, and local offline fallback storage.
- **Orchestrator & Security (`src/lib/ai/companion.ts`, `src/lib/ai/agent.ts`)**:
  - `shouldExecuteAutonomousTool()` separates greetings/conceptual questions from task/planner commands so normal chat never creates false tasks.
  - Supports snake_case tool aliases (`create_task`, `update_task`, `reschedule_task`, `complete_task`, `get_tasks`, `get_pending_tasks`, `get_daily_plan`, `create_daily_plan`, `get_progress`, `suggest_schedule`, `create_reminder`) alongside existing camelCase tools.
  - `sanitizeToolArgs()`, `isPromptInjectionAttempt()`, and `containsSensitiveSecret()` block prompt-injection attempts, `userId`/`deviceId` spoofing, `$where`/`$regex` injection, and secret leakage into memory.
  - Streaming routes tokens through Layer 2 local Ollama on laptop (`/api/chat`, `stream: true`) or Layer 3 server-side Gemini (`:streamGenerateContent?alt=sse`) on cloud/fallback, falling back to Layer 1 offline rule-based replies when LLMs or MongoDB are unreachable (`SYNC PENDING`).
- **MongoDB Models & Endpoints (`src/lib/db/models.ts`)**: Added `AIConversationModel`, `AIMessageModel`, `AIMemoryModel`, and `ReminderModel`; added authenticated endpoints `/api/ai/chat`, `/api/ai/conversations`, `/api/ai/memory`; updated `/api/cron/notifications` to trigger scheduled reminders.

## Mobile UI, Nitesh Identity & Instant Navigation Optimization (Phase 16)
- **User Identity (`Nitesh`) vs App Identity (`SHIV`)**: Updated `models.ts`, `academicDefaults.ts`, `DashboardPage`, `AppShell`, and `companion.ts` so SHIV consistently addresses the owner as **Nitesh** while preserving **SHIV** as the application name.
- **SHIV AI Personality (`src/lib/ai/companion.ts`)**: Added playful, empathetic, emotionally aware responses across English, Gujarati, Roman Gujarati, and Hinglish (e.g. handling `"Aaje study karvanu man nathi"` conversationally instead of triggering dummy tasks, avoiding repeated generic greetings via history continuity, and acknowledging tool actions warmly).
- **Mobile UI & Safe-Area Architecture (`layout.tsx`, `globals.css`, `AppShell.tsx`, `ui.tsx`, pages)**: Added `viewportFit: "cover"`, `overflow-x: hidden`, `touch-action: manipulation`, 44px touch targets on mobile bottom navigation (`Home`, `AI`, `Tasks`, `Drop`, `More`), safe-area top/bottom insets for OPPO F29, fixed horizontal overflow on 360px inputs/grids, 2-column compact KPI grid on phones, and fixed bottom sticky keyboard-safe composer + 3-dot typing indicator in `AICompanionChat.tsx`.
- **Performance & Instant Navigation (`sessionStore.ts`, `dataCache.ts`, dynamic imports)**: Replaced per-route blocking `/api/auth/session` loading screens in `AppShell.tsx` with a stale-while-revalidate singleton session store (`sessionStore.ts`), route prefetching, `DashboardSkeleton` fallbacks, `dataCache.ts` hydration across all 9 pages, and `next/dynamic` lazy loading for `AICompanionChat` (reducing `/ai` route JS bundle from `9.76 kB` to `1.33 kB`).

## SHIV Personal AI Companion 2.0 (Phase 17)
- **One-Finger Mobile Touch Scrolling (`globals.css`, `AppShell.tsx`, `AICompanionChat.tsx`)**: Replaced nested `overflow-x: hidden` scroll containers on `html`/`body` and `AppShell` root with `overflow-x: clip` and explicit `touch-action: pan-y pinch-zoom` + `-webkit-overflow-scrolling: touch` (`.touch-scroll-y`), eliminating the 2-finger zoom-before-scroll bug on Android WebView/Chrome.
- **6-Pose Animated Monkey Companion (`public/monkey/*.png`, `src/components/ShivMonkey.tsx`)**: Extracted 6 transparent PNG poses from the supplied character sheet (`welcome.png`, `idle.png`, `thinking.png`, `sleeping.png`, `working.png`, `happy.png`) powering 9 live animated states (`welcome`, `idle`, `talking`, `thinking`, `listening`, `happy`, `working`, `completed`, `sleeping`) across the Dashboard greeting hero, Full-Screen AI Chat, and Floating Sticky Companion.
- **Full-Screen Messaging UI, 4 Wallpapers & TTS (`src/components/AICompanionChat.tsx`)**: `/ai` renders edge-to-edge above the bottom bar with Midnight Purple, Soft Cream, Deep Space, and Minimal Dark wallpaper themes extending seamlessly behind both chat feed and composer, optional Web Speech TTS reply playback, Clear chat button, and slide-over History/Memory/Engine drawer.
- **Floating Sticky Companion & Daily Reset (`src/components/FloatingCompanion.tsx`)**: Draggable/expandable sticky task card showing SHIV Monkey, today's progress, next task, and 1-tap complete checkboxes. Supports Desktop Always-On-Top Document Picture-in-Picture (`Pin Float`), Android `POST_NOTIFICATIONS` sticky summary (`Notify`, no silent `SYSTEM_ALERT_WINDOW` request), and midnight IST rollover reset preserving historical tasks.
- **Casual Gujarati / Hinglish & Batch LeetCode Actions (`layer1RuleEngine.ts`, `agent.ts`, `companion.ts`)**: Handles casual instructions (`"Shiv, kale mare DSA karvanu chhe."`, `"Add 5 LeetCode questions for tomorrow."`, `"Today no tasks completed."`) cleanly via validated task/pending tools and warm natural replies.

## Sub-Topic Checklists, Half-Screen Sticky & Native Android Home Widget (Phase 18)
- **Chat Header & Dropdown Clipping Fix (`src/components/AICompanionChat.tsx`, `src/components/ShivMonkey.tsx`)**: Fixed mobile top-bar icon crowding/text overlap (`SHIV` header strictly uses 3 compact controls: TTS toggle, History, and `⋮` Options sheet rendered in a top-level `z-[100]` modal outside `<header>`), portrait-zoomed `xs`/`sm` monkey sprites so expressions are clear, and stripped noisy markdown markers (`###`, `**`) inside bubbles.
- **Persistent Sub-Topic Checklists (`src/lib/planner/subtopics.ts`, `src/components/TaskDetailsModal.tsx`, `models.ts`, `db.ts`, `syncEngine.ts`, `/api/tasks`)**: Added persistent `subtasks: [{ id, title, done }]` schema across MongoDB & IndexedDB, `suggestSubtopicsForTask()` (Linked List, Hashing, Stack, Queue, Trees, Graphs, DP, DSA, DBMS, Python), and **`⋯` Three-Dots** buttons across Dashboard, Tasks Page, and Sticky Note to view/tick/add sub-topic steps.
- **Half-Screen Resizable Sticky & Android Home Screen Widget (`FloatingCompanion.tsx`, `widgetBridge.ts`, `android/.../ShivTasksWidgetProvider.java`, `ShivWidgetPlugin.java`)**: Added `Compact` / `Half Screen` sticky resizing + native Android Home Screen Widget (`4x3`, `resizeMode="horizontal|vertical"`) displaying SHIV Monkey mascot, today's tasks, subtopic progress counts, tap-to-toggle Done, and midnight IST rollover reset preserving history.
