# SHIV — Security Architecture

## Private Access Without Login/Signup Forms
1. **No Public Registration & No Conventional Login UI**: SHIV has no public user signup or password login page.
2. **Cryptographic Device Pairing**: `HttpOnly`, `SameSite=Lax`, `Secure` (in production) device cookie (`shiv_device_token`), SHA-256 hashed in MongoDB (`devices.tokenHash`), 10-minute single-use pairing codes, and instant server-side revocation.

## Hybrid AI & Offline Sync Security (Phase 13)
1. **Private Ollama SSRF Protection**: `isPrivateOllamaUrl()` restricts Ollama endpoints strictly to `localhost`, `127.0.0.1`, RFC1918 LAN (`10.*`, `192.168.*`, `172.16-31.*`), and Tailscale CGNAT (`100.64-127.*`). Public internet Ollama URLs are rejected server-side. Ollama must never be exposed to the public internet.
2. **Server-Side API Keys**: `GEMINI_API_KEY`, `GEMINI_API_KEYS`, `MONGODB_URI`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`, and `SHIV_MASTER_PAIRING_SECRET` are strictly server-only (`NEXT_PUBLIC_*` never contains secrets).
3. **Minimal Data Sharing**: External Gemini calls send only the specific prompt or Drop Zone attachment required — never database credentials, device tokens, or unrelated records.
4. **Validated AI Actions & Rate Limiting**: Every AI tool call (whether from Rule Engine, Ollama, or Gemini) is Zod-validated server-side and rate-limited.
5. **Idempotent Offline Sync**: `/api/sync` requires device authorization and deduplicates operations via unique `operationId` stored in `SyncOperationLog`.
