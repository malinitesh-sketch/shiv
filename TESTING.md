# SHIV — Testing & Verification Strategy

## Latest Verification Run (2026-12-08 — Phase 13)
- `npm run typecheck` (`tsc --noEmit`): **Passed** (0 errors).
- `npm test` (`vitest run`): **Passed** — **13/13 tests** in `tests/shiv.test.ts` covering:
  1. Offline English task creation & LeetCode logging
  2. Gujarati Unicode task creation & learning gaps (`"કાલે DAA નું revision રાખજે."`, `"મારે HashMap સમજાતું નથી."`, `"આજે મેં લીટકોડ ૨૦૩ સોલ્વ કર્યું"`)
  3. Roman Gujarati commands (`"Mane HashMap collisions samjhatu nathi"`, `"Kale DAA nu revision rakhje"`)
  4. Hinglish commands & strict solved vs attempted evidence guardrails
  5. Ollama unreachable automatic fallback to Layer 1
  6. Gemini unavailable/unconfigured automatic fallback to Layer 1
  7. Ollama private-URL SSRF validation & invalid Zod tool argument rejection
  8. Offline IndexedDB/storage queue persistence (`SYNC PENDING`)
  9. Reconnection batch synchronization (`flushSyncQueue`)
  10. Duplicate `operationId` prevention
  11. Provider status indicators (`OFFLINE ENGINE ACTIVE`, `PROVIDER ERROR`, fallback mode)
  12. Conflict detection & resolution (`keep_server` / `force_local`) + security/upload/rate-limit checks
- `npm run build` (`next build`): **Passed** — Next.js 15.5.29 production build compiled and generated all 44 routes.

## Live Provider Connectivity Checks (2026-12-08)
- **Layer 1 (Offline Rule Engine)**: Active.
- **Layer 2 (Local Ollama)**: Live ping to `http://localhost:11434/api/tags` failed (`fetch failed` — Ollama is not running on this machine).
- **Layer 3 (Gemini Cloud AI)**: Live `generateContent` check with `gemini-3-flash-preview` returned **HTTP 200 OK**.
- **MongoDB Atlas**: Previous live check returned `MongooseServerSelectionError` (IP not whitelisted in Atlas Network Access).
