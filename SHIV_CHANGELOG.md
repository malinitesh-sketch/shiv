# SHIV — Changelog

## [0.5.0] - 2026-12-09 (Production Backend Hardening & Android Launch UX)
### Added & Improved
- **Vercel Production Cron** (`vercel.json`, `src/app/api/cron/notifications/route.ts`): Added `vercel.json` daily cron schedule (`0 23 * * *` UTC = 4:30 AM IST) and `GET` handler alongside `POST`.
- **Cloud-Safe Remote AI Routing** (`src/lib/ai/ollama.ts`): Added `isCloudHostedServer()` so cloud-hosted deployments skip impossible `localhost:11434` Ollama checks and route remote Android AI requests directly to Layer 3 Gemini or Layer 1 Offline Rule Engine, while preserving local Ollama on the laptop.
- **Android WebView Session Persistence & Auto-Connect** (`android/app/src/main/java/com/shiv/study/MainActivity.java`, `capacitor-shell/index.html`): Added `CookieManager.getInstance().setAcceptCookie(true)` and `flush()` on `onPause()`, auto-connect to saved server URL, friendly connection error UI with Retry / Change URL fallback.
- **Rebuilt Debug APK**: Verified `D:\shiv\android\app\build\outputs\apk\debug\app-debug.apk`.

## [0.4.0] - 2026-12-09 (Android Capacitor Debug APK)
- Added Capacitor Android project (`com.shiv.study` / `SHIV`), icons, splash screen, status bar, back button, and HTTPS-first security config.
