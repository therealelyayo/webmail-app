# webmailclient.ai

Managed zero-knowledge encrypted webmail client, Nylas v3 Agent Accounts console, Gemini AI productivity suite, real-time collaboration hub, and dual-domain service website—built with React, TypeScript, Express, WebSockets, Firebase, and Caddy automatic TLS.

- **Product & Service Website:** `https://webmailclient.ai` (`/website` in preview)
- **Password-Protected Mail Portal:** `https://portal.webmailclient.ai` (`/` in preview)
- **Repository:** `https://github.com/therealelyayo/webmail-app`

---

## Core Capabilities

### 1. Zero-Knowledge Encrypted Mail & Smart Filters
- **Client-Side Encryption:** Outgoing email payloads are sealed in the browser using Web Crypto `AES-256-GCM` with `PBKDF2-SHA256` key derivation and inline SHA-256 fingerprint verification.
- **Automated Smart Filters:** Deterministic routing rules (`keyword`, `sender`, `subject`, `domain`, `encryption`) with `contains`, `exact`, and wildcard matching that automatically move matching threads across folders.
- **Offline Cache & Outbox Queue:** Encrypted threads stay readable offline while outgoing mail queues locally and flushes automatically upon reconnection.

### 2. Nylas v3 Mailboxes & Agent Accounts
- **Hosted OAuth Sync:** Connect Gmail, Microsoft 365, IMAP, iCloud, or Yahoo accounts through server-managed Nylas v3 Hosted OAuth with CSRF state protection.
- **Native Agent Accounts:** Provision, search, sync, switch senders, and manage dedicated Nylas v3 Agent Accounts alongside human mailboxes.
- **Production Callback URI:** `https://portal.webmailclient.ai/api/v1/nylas/callback`

### 3. Gemini AI Suite (Server-Side via `@google/genai`)
- **Gemini Workspace Assistant:** Multi-turn streaming chatbot (`POST /api/v1/ai/chat`) with customizable role presets (Mail & Security Copilot, Executive Brief Writer, Legal & Compliance Analyst, Infrastructure Architect), editable system instructions, and selectable speed/reasoning modes (`gemini-3.1-flash-lite` fast, `gemini-4-hydrogen` general & `XHIGH` deep reasoning).
- **Document & File Analyzer:** Upload `.pdf`, `.docx`, `.xlsx`, or `.pptx` files up to 25 MB (`POST /api/v1/ai/analyze-doc`) for `gemini-4-hydrogen` extraction of executive summaries, key points, structured data tables, action items, and grounded follow-up Q&A (`POST /api/v1/ai/analyze-doc/ask`).
- **Live Speech-to-Speech Translation:** Real-time audio translation over a server-side WebSocket bridge (`/ws/translate`) to `gemini-3.5-live-translate-preview` using 16kHz PCM microphone capture, gapless 24kHz PCM playback, 30+ target languages, and live dual-language transcripts.

### 4. Collaboration, Calendar, Tasks & Audited API
- **Real-Time Workspace:** Shared team chat, live collaborative document editing, and teammate presence over WebSockets (`/ws`).
- **Calendar & Tasks:** Convert email threads directly into scheduled encrypted events or tracked tasks with archived-state locking.
- **Audited REST API:** HS256 JWT authentication, correlation `X-Request-Id` headers, RFC-7807 `application/problem+json` errors, OpenAPI specification, and CSV compliance audit log exports.

### 5. Portal Password Protection & Firebase Cloud Sync
- **Server-Verified Portal Gate:** Locks `portal.webmailclient.ai` behind either a `PORTAL_ACCESS_PASSWORD` environment secret (verified with timing-safe comparison) or a one-time first-run password hashed server-side with salted `scrypt`, protected by per-IP brute-force rate limiting and in-memory signed session tokens.
- **Firebase Auth & Firestore Persistence:** Google Sign-In via Firebase Auth with real-time Firestore persistence for user profiles, encrypted messages, AI chat threads (`/aiChats`), and analyzed document summaries (`/analyzedDocs`), guarded by strict owner-scoped `firestore.rules`.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Web Crypto API, Web Audio API |
| Backend | Node.js, Express, `ws` WebSockets, `multer`, `jsonwebtoken`, RFC-7807 error handling |
| AI | `@google/genai` (server-side only): `gemini-4-hydrogen`, `gemini-3.1-flash-lite`, `gemini-3.5-live-translate-preview` |
| Mail & Auth | Nylas v3 API, Firebase Authentication (Google Sign-In), Cloud Firestore |
| Infrastructure | Docker, Caddy (automatic Let's Encrypt TLS 1.3 + HSTS), UpCloud REST API v1.3 |

---

## Quick Start

### Prerequisites
- Node.js 22+
- npm

### Local Development
```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env

# 3. Run full-stack Express + Vite dev server on http://localhost:3000
npm run dev
```

### Available Scripts
| Script | Purpose |
| --- | --- |
| `npm run dev` | Start full-stack Express + Vite development server on port `3000` |
| `npm run build` | Build production frontend bundle to `dist/` |
| `npm start` | Start production server (`node server.ts`) |
| `npm run lint` | Run TypeScript type checks (`tsc --noEmit`) |
| `npm test` | Run unit & security rules test suite (`node:test`) |
| `npm run deploy:upcloud` | Provision and bootstrap an UpCloud server via REST API v1.3 |

---

## Environment Variables

Define runtime secrets in `.env` (never commit secrets to Git):

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | For AI features | Server-side Gemini API key (`@google/genai`) |
| `PORTAL_ACCESS_PASSWORD` | Optional | Server-side password locking `portal.webmailclient.ai` (if unset, prompts once on first visit) |
| `JWT_SECRET` | Recommended | HS256 signing secret for workspace API & portal session tokens |
| `APP_URL` | Recommended | Public base URL (e.g., `https://portal.webmailclient.ai`) used for Nylas OAuth callbacks |
| `PORT` | Optional | HTTP/WebSocket port (defaults to `3000`) |
| `NYLAS_CLIENT_ID` | For Nylas | Nylas v3 application client ID |
| `NYLAS_API_KEY` | For Nylas | Nylas v3 server API key |
| `NYLAS_API_URI` | Optional | Nylas region endpoint (`https://api.us.nylas.com` or `https://api.eu.nylas.com`) |
| `UPCLOUD_TOKEN` | For UpCloud CLI | UpCloud API Bearer token for server provisioning |
| `UPCLOUD_ZONE` | Optional | UpCloud data center zone (e.g., `uk-lon1`, `fi-hel1`) |
| `UPCLOUD_PLAN` | Optional | Server plan (e.g., `2xCPU-4GB`) |
| `UPCLOUD_SSH_KEY` | Optional | SSH public key for provisioned UpCloud instances |
| `UPCLOUD_REPO_URL` | Optional | Git repository cloned during cloud-init bootstrap |

---

## Production Domains & Automatic SSL/TLS

The included `Caddyfile`, `Dockerfile`, and `docker-compose.yml` serve both public and portal hostnames with automatic Let's Encrypt TLS 1.3 and HSTS:

| Type | Hostname | Route | TLS |
| --- | --- | --- | --- |
| `A` | `webmailclient.ai` | Public SaaS Product Website | Automatic Let's Encrypt via Caddy |
| `A` | `www.webmailclient.ai` | `301` Redirect → `https://webmailclient.ai` | Automatic Let's Encrypt via Caddy |
| `A` | `portal.webmailclient.ai` | Password-Protected Encrypted Mail Portal & API | Automatic Let's Encrypt via Caddy |

### Running with Docker Compose
```bash
docker compose up -d --build
```

---

## Key Server Endpoints

- **Portal Auth:** `GET /api/v1/portal-auth/status`, `POST /api/v1/portal-auth/setup`, `POST /api/v1/portal-auth/unlock`, `POST /api/v1/portal-auth/change-password`, `POST /api/v1/portal-auth/lock`
- **Workspace JWT:** `POST /api/v1/auth/token` (requires valid `X-Portal-Token`)
- **Mail & Workspace:** `/api/v1/messages`, `/api/v1/smart-folders`, `/api/v1/calendar/events`, `/api/v1/tasks`, `/api/v1/domains`, `/api/v1/api-keys`, `/api/v1/audit-logs`
- **Nylas v3:** `/api/v1/nylas/status`, `/api/v1/nylas/auth-url`, `/api/v1/nylas/callback`, `/api/v1/nylas/agents`, `/api/v1/nylas/mailboxes/:grantId/sync`
- **Gemini AI:** `POST /api/v1/ai/chat` (SSE), `POST /api/v1/ai/analyze-doc`, `POST /api/v1/ai/analyze-doc/ask`
- **WebSockets:** `/ws` (real-time collaboration & presence), `/ws/translate` (authenticated Gemini Live speech-to-speech translation)
- **Public Service Inquiries:** `POST /api/v1/service-inquiries`

---

## Security Notes

- Provider keys (`GEMINI_API_KEY`, `NYLAS_API_KEY`, `UPCLOUD_TOKEN`, `JWT_SECRET`, `PORTAL_ACCESS_PASSWORD`) stay strictly on the server and are never bundled into browser assets.
- Portal session tokens and workspace JWTs are held exclusively in browser memory (never persisted to `localStorage` or `sessionStorage`).
- Firestore collections are protected by default-deny rules in `firestore.rules` (validated with `@firebase/eslint-plugin-security-rules`) enforcing verified user ownership and strict field schemas.
