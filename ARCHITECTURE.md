# SHIV — System Architecture

## High-Level Architecture
SHIV is built as a full-stack **Next.js 15 App Router** application with **TypeScript**, **Tailwind CSS**, and **MongoDB Atlas (Mongoose)**, installable as an offline-first **Progressive Web App (PWA)** on Android (Oppo F29) and Windows.

```
[Oppo F29 PWA / Windows Browser]
   ├── IndexedDB (`shiv_offline_db`: sync_queue + local_tasks)
   ├── Layer 1 Client Offline Rule Engine (EN / Gujarati / Hinglish)
        |  (HttpOnly Device Token Cookie + Auto-Sync `/api/sync`)
        v
[Next.js App Router Server]
   ├── Auth & Device Pairing Layer (lib/auth/deviceAuth.ts)
   ├── Hybrid AIProviderManager (lib/ai/manager.ts)
   │      ├── Layer 1: Offline Multilingual Rule Engine
   │      ├── Layer 2: Private Local Ollama (`localhost` / LAN IP)
   │      └── Layer 3: Optional Gemini Multimodal AI (Drop Zone + fallback)
   ├── Shared Zod-Validated Action Executor & Audit Log (lib/ai/agent.ts)
   ├── Intelligent Planner & Rescheduler (lib/planner/dailyPlanner.ts)
   ├── Notification Dispatcher & Cron Runner (lib/notifications/)
   └── Mongoose Models -> MongoDB Atlas (`shiv` DB)
```

## Offline-First & Conflict Resolution Flow
1. Every queued offline mutation receives a unique `operationId`.
2. When offline, SHIV saves local tasks in IndexedDB, runs Layer 1 locally, and shows `SYNC PENDING` (never falsely claiming MongoDB updated).
3. Upon reconnection (`online` event or manual **Sync Now**), `POST /api/sync` processes queued operations idempotently via `SyncOperationLogModel`, detects newer server timestamps (`baseUpdatedAt`), and lets the owner resolve conflicts safely.
