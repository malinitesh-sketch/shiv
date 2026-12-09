# SHIV — Changelog

## [Unreleased] - 2026-12-09 (Production Deployment Diagnostics)
### Verified
- Confirmed Vercel lists production variables `MONGODB_URI` and `MONGODB_DB_NAME`, but the URI value is empty after unquoting and `SHIV_MASTER_PAIRING_SECRET` is absent. `/api/health` reports MongoDB disconnected and `MONGODB_URI` missing.
- Confirmed current database-dependent API responses are HTTP 503 and unauthenticated session state requires initial setup.
- Confirmed bootstrap pairing returns HTTP 403 without the master secret while MongoDB is offline, as required by the existing production security rules.
- Searched the last 24 hours of Vercel logs: no HTTP 500 or error-level entries were returned. The reported historical dashboard 500 was not reproduced; its cause is not confirmed.
- Updated MongoDB configuration to use only injected process environment variables, reject blank/malformed schemes, and return sanitized connection diagnostics. Added regression assertions for blank configuration and credential redaction.
### Blocked
- Production Atlas authentication/CRUD, device pairing, authenticated API checks, and Android production URL/APK build remain blocked until valid non-empty Atlas credentials and `SHIV_MASTER_PAIRING_SECRET` are configured securely in Vercel. This checkout also lacks Capacitor/Android project files. No database or collection was modified.

## [0.3.0] - 2026-12-09 (`DATABASE_OPTIONAL` Startup & Offline Task CRUD)
### Added
- **Non-Crashing Database Layer** (`src/lib/db/connect.ts`): Added `isDatabaseOptional()`, `tryConnectDB()` (3.5s timeout + 15s offline cooldown), and `resetDBFailureCooldown()` so unreachable MongoDB Atlas never crashes SHIV.
- **HMAC-Signed Offline Session Security** (`src/lib/auth/crypto.ts`, `src/lib/auth/deviceAuth.ts`, `src/app/api/auth/session/route.ts`, `src/app/api/auth/pair/route.ts`): Added `signLocalSessionToken` / `verifyLocalSessionToken` (`shiv_local_session` cookie) and loopback `next start` / `next dev` offline access without disabling remote pairing security.
- **Shared 4CSE4 Academic Baseline** (`src/lib/db/academicDefaults.ts`): Extracted subjects, timetable, AY 2026-27 exam milestones, DSA/Python/Java roadmaps, Bus Mode cards, and `buildOfflineDashboardFallback()` for DB-independent rendering.
- **Full IndexedDB Offline CRUD & Sync** (`src/lib/offline/db.ts`, `src/lib/offline/syncEngine.ts`, `src/app/api/sync/route.ts`): Upgraded `shiv_offline_db` to v2 (`local_tasks`, `sync_queue`, `kv_cache`), added `createTaskSmart`, `updateTaskSmart`, `deleteTaskSmart`, inline task editing in `src/app/tasks/page.tsx`, Dashboard offline snapshot merging in `src/app/page.tsx`, and server-side `delete_task` sync.
- **Database Status Badges**: Added `DATABASE CONNECTED`, `OFFLINE MODE`, and `SYNC PENDING` badges to `AppShell.tsx`, Dashboard (`src/app/page.tsx`), Tasks (`src/app/tasks/page.tsx`), and `AIStatusWidget.tsx`.
- **Graceful DB-Optional APIs**: Updated `/api/health`, `/api/dashboard`, `/api/tasks`, `/api/settings`, `/api/notifications`, `/api/ai/agent`, `/api/ai/status`, `/api/subjects`, `/api/syllabus`, `/api/assignments`, `/api/exams`, `/api/dsa/*`, `/api/codechef`, `/api/learning-gaps`, `/api/commute`, `/api/sessions`, `/api/projects`, `/api/tech-radar`, `/api/reports`, `/api/dropzone`, and `/api/devices` to return clean `OFFLINE MODE` responses instead of 500 crashes when MongoDB is unavailable.
- **Tests**: Added 4 new Vitest specs in `tests/shiv.test.ts` (17/17 passing) covering unreachable MongoDB `tryConnectDB()`, 4CSE4 offline dashboard fallback, HMAC session tampering rejection, and offline task create/edit/complete/delete lifecycle.

## [0.2.0] - 2026-12-08 (Phase 13 — Hybrid AI Provider Architecture)
### Added
- Three-layer Hybrid AI Provider Manager (`layer1RuleEngine.ts`, `ollama.ts`, `gemini.ts`, `manager.ts`), IndexedDB sync queue, AI status UI, and verified 4CSE4 timetable & Academic Calendar seed.

## [0.1.0] - 2026-12-08 (Phases 0–12)
### Added
- Core SHIV platform, 21 MongoDB models, zero-login device pairing, Drop Zone, AI Agent, Planner, trackers, Bus/Focus/Exam/Sunday modes, Creative Lab, Tech Radar, Web Push, and PWA.
