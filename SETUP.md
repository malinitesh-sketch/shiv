# SHIV — Setup, Ollama & Deployment Guide

## Prerequisites
- Node.js 20+ (verified on v24.12.0)
- MongoDB Atlas cluster (`MONGODB_URI` in `.env.local`; ensure your current IP is allowlisted in **MongoDB Atlas → Network Access**)
- Optional: **Ollama** (for Layer 2 local AI) and **Gemini API key** (for Layer 3 image/PDF analysis)

## Local Development Setup
1. Review `.env.local` (never commit `.env.local` or `atlas-credentials.env`; see `.env.example` for variable names):
   - `MONGODB_URI`, `MONGODB_DB_NAME=shiv`
   - `OLLAMA_BASE_URL=http://localhost:11434`
   - `OLLAMA_MODEL=qwen2.5:7b`
   - `GEMINI_API_KEY=` (optional), `GEMINI_MODEL=gemini-3-flash-preview`
2. Install dependencies: `npm install`
3. Start dev server: `npm run dev`
4. Open `http://localhost:3000` on your Windows laptop to pair your primary device, then open **Settings → Devices** to pair your Oppo F29 via QR code / 6-character code.

## Layer 2 — Windows Local Ollama Setup
1. **Install Ollama**: Download and install Ollama for Windows from `https://ollama.com/download/windows`.
2. **Pull Recommended Model**: Open PowerShell and run:
   ```powershell
   ollama pull qwen2.5:7b
   ```
3. **Start / Verify Ollama Server**: Ollama normally runs as a background tray service on `http://localhost:11434`. To start manually or verify:
   ```powershell
   ollama serve
   Invoke-RestMethod http://localhost:11434/api/tags
   ```
4. **Verify in SHIV**: Open **Settings → Hybrid AI Provider Architecture** and click **Test Providers**. Status should switch to `OLLAMA CONNECTED`.
5. **Troubleshooting**:
   - If status shows `FALLBACK MODE` or `fetch failed`, confirm Ollama is running in the system tray and port `11434` is listening (`netstat -ano | findstr 11434`).
   - If `qwen2.5:7b` is slow on your laptop RAM/VRAM, pull a lighter model (e.g. `qwen2.5:3b`) and set `OLLAMA_MODEL=qwen2.5:3b` in `.env.local`.

## Phone-to-Laptop LAN Connectivity (Oppo F29)
- **Never point the phone to `localhost:11434`** (`localhost` on Android refers to the phone itself, not your laptop!).
- **Option A (Recommended — Laptop hosts SHIV on LAN)**:
  1. Run SHIV on your Windows laptop (`npm run dev -- -H 0.0.0.0` or `npm run start -- -H 0.0.0.0`) and allow port `3000` through Windows Defender Firewall (Private network only).
  2. Open `http://<LAPTOP_LAN_IP>:3000` on your Oppo F29 over the same Wi-Fi. Because Next.js calls Ollama server-side on the laptop, `OLLAMA_BASE_URL=http://localhost:11434` works automatically without exposing Ollama to the internet!
- **Option B (Private LAN / Tailscale IP)**:
  1. If SHIV server runs separately on your LAN/Tailscale network, bind Ollama on your laptop to your private interface (`OLLAMA_HOST=0.0.0.0:11434` behind Windows Firewall restricted to your local subnet / Tailscale interface — NEVER port-forward `11434` on your router!).
  2. Enter `http://<LAPTOP_LAN_IP>:11434` (or Tailscale `100.x.y.z:11434`) in **Settings → Private Ollama Endpoint**. SHIV blocks any non-private/public internet Ollama URLs.
