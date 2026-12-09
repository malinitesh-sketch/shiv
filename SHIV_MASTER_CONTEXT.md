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

## Production Hosting & Android Capacitor App (`com.shiv.study`)
- **Production Config**: `vercel.json` schedules `/api/cron/notifications` (`GET` & `POST` supported); `next.config.ts` provides `/api/health` CORS headers.
- **Android APK (`com.shiv.study` / `SHIV`)**: `capacitor.config.ts` supports `CAPACITOR_SERVER_URL` for direct launch into the hosted HTTPS backend, with `capacitor-shell/index.html` providing auto-reconnect, friendly connection errors, and one-time fallback setup. `MainActivity.java` flushes `CookieManager` on pause for persistent `HttpOnly` sessions.
- **Debug APK**: `D:\shiv\android\app\build\outputs\apk\debug\app-debug.apk`.
