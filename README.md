<div align="center">

# হিসাব · Hishab

### Calm, bilingual family budgeting built for Bangladeshi households.

**One daily spending number. Shared across every family member's phone in real time.**

[![Live App](https://img.shields.io/badge/Live%20App-family--hishab.vercel.app-0b6e5c?style=for-the-badge&logo=vercel&logoColor=white)](https://family-hishab.vercel.app)
[![Android APK](https://img.shields.io/badge/Android%20APK-v1.6%20Signed-15803d?style=for-the-badge&logo=android&logoColor=white)](https://family-hishab.vercel.app/downloads/daybreak.apk)
[![Next.js 16](https://img.shields.io/badge/Next.js-16.5-111827?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![Turso libSQL](https://img.shields.io/badge/Database-Turso%20libSQL-0f766e?style=for-the-badge&logo=sqlite&logoColor=white)](https://turso.tech)
[![Tests](https://img.shields.io/badge/Tests-15%2F15%20Passing-047857?style=for-the-badge)](#testing--verification)

**[Live Web App](https://family-hishab.vercel.app)** · **[Download Android APK (v1.6)](https://family-hishab.vercel.app/downloads/daybreak.apk)** · **[Architecture](#architecture)** · **[Quickstart](#local-development)**

</div>

---

## Why Hishab?

Most budgeting apps fail Bangladeshi households for three reasons: they assume a single Western user, they bury people in spreadsheets, and they ignore how families actually spend — handwritten *bazar* lists, Bangla voice notes, fixed monthly bills, sudden medical needs, and multiple relatives buying groceries for the same kitchen.

**Hishab (হিসাব)** solves this with a calm, mobile-first web and native Android platform designed around how families really manage money:

- **Reserves fixed bills and savings upfront** so your daily allowance only reflects money you can genuinely spend.
- **Unifies the entire household** (Amma, Abba, and family members) on one live-synced ledger with role-based permissions (`Owner`, `Parent`, `Member`).
- **Removes entry friction** with instant natural-text shortcuts (`বাজার ৮৫০`), multi-item **handwritten photo scanning**, and **Bangla / English / Banglish voice reasoning** — without noisy "AI wrapper" chrome.
- **Produces executive bilingual A4 PDF reports** and WhatsApp family digests in one tap.

---

## Key Features

### 1. Calm Daily Allowance & Financial Engine
- **Forward-looking daily budget**: Reserves all fixed monthly bills and your savings goal first, then divides the remaining balance across the remaining days of the Bangladesh calendar month (Dhaka UTC+6).
- **Zero double-deduction**: Marking a reserved bill (rent, electricity, gas, internet) as **Paid** updates its status without subtracting it a second time.
- **Over-pace & savings-at-risk alerts**: Live spending trajectory chart comparing actual cumulative spending against your monthly plan, with projected month-end balance and savings-goal risk warnings.

### 2. Effortless Multi-Item Entry (Text, Voice & Handwritten Photo)
- **Instant bilingual keyboard entry**: Type `rickshaw 60`, `বাজার ৮৫০`, or `মাছ ২৫০+৮০` with automatic Bangla digit (`০-৯`) and keyword categorization.
- **Bangla, English & Banglish Voice Reasoning**: Speak naturally — *"Amma bought 2 kg onion at 80 taka per kg, hilsa fish 950, gave rickshaw 60 each way, and urgent Napa medicine 120"* or *"আজকে বাবা বাজার থেকে দেড়শ টাকার ডিম আর আড়াইশো টাকার মুরগি কিনছে"*. Hishab computes unit/round-trip arithmetic, matches custom categories and family members, flags emergencies, and lets you confirm and save every item in one atomic tap.
- **Handwritten Bazar List & Receipt Scanning**: Snap or choose a photo of a handwritten list or cash memo. Client-side EXIF-aware compression (`createImageBitmap` + HEIC fallback) feeds multi-item extraction that ignores duplicate grand totals and saves all selected lines in a single SQL transaction.
- **1-Tap Quick-Log Chips**: Auto-learns your family's most frequent purchases from history, with instant **Undo**.

### 3. Shared Family Workspaces, RBAC & Real-Time Sync
- **Authentication**: One-click **Continue with Google** (via Clerk OAuth on web and `hishab://auth-callback` Chrome deep link on Android APK) plus email/password registration (`scrypt` + `timingSafeEqual`, SHA-256 hashed 30-day sessions). Signing up seamlessly adopts your guest household.
- **Invite Codes & Links**: Generate 8-character family invite codes or shareable `/?invite=CODE` links with usage limits, expiry, and revocation.
- **Server-Enforced Role Permissions**:

| Capability | Owner | Parent | Member |
|---|:---:|:---:|:---:|
| Log, edit & delete expenses (text, voice, photo) | ✅ | ✅ | ✅ |
| View budgets, bills, insights & export PDF/CSV | ✅ | ✅ | ✅ |
| Edit monthly income, savings, bills & custom categories | ✅ | ✅ | ❌ |
| Rebalance / transfer limits between categories | ✅ | ✅ | ❌ |
| Create & revoke family invites, switch workspaces | ✅ | ✅ | ❌ |
| Manage member roles, remove members, reset demo | ✅ | ❌ | ❌ |

- **Live Cross-Device Sync**: Server-Sent Events (`/api/household/stream`) push household mutations across desktop, mobile web, and Android APK immediately, backed by Turso version checks and optimistic concurrency.

### 4. Flexible Budgets, Insights & Executive PDF Reports
- **Custom Categories & 1-Tap Rebalance**: Add unlimited bilingual custom categories with monthly limits; if one category goes over budget, a 1-tap suggestion moves unused funds from the category with the most headroom while keeping the household total strictly conserved.
- **Month-over-Month History**: Automatic monthly rollover preserves historical months in Turso with month switcher pills and MoM percentage deltas.
- **Executive Bilingual A4 PDF Report**: One-click export from **Insights** or **Expenses** generating a print-ready A4 statement featuring a branded header, 4-KPI summary strip, vector SVG spending trajectory chart, color-coded category bars, family member share bars, fixed bills status table, and full itemized ledger in English or বাংলা.
- **CSV Export & WhatsApp Digest**: UTF-8 CSV export (with formula-injection neutralization) and 1-tap WhatsApp / clipboard family summary.

### 5. Native Android APK (v1.6)
- **Shared React engine** bundled into a lightweight (~600 KB), v2+v3 signed Android APK (`public/downloads/daybreak.apk`).
- **Full cloud parity + offline resilience**: Bearer-token authentication, Chrome deep-link Google Sign-In (`hishab://auth-callback`), native `RECORD_AUDIO` mic permission, live Camera (`MediaStore.ACTION_IMAGE_CAPTURE` with `ClipData` grants) + Gallery picker, `fetch()` SSE live sync, and a persistent offline outbox (`daybreak-outbox-v1`) that auto-flushes on reconnect.

---

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    Web["Web & PWA\n(Next.js 16 + React 19\nDesktop Bento & Mobile)"]
    APK["Android APK v1.6\n(WebView Bridge, Camera/Mic,\nOffline Outbox, Deep-Link Auth)"]
  end

  subgraph Server["Vercel Production (bom1 · Mumbai)"]
    API["Next.js App Router APIs\n(Zod Validation + RBAC +\nOptimistic Concurrency)"]
    SSE["SSE Stream\n(/api/household/stream)"]
    Ext["Extraction Route\n(/api/extract)"]
  end

  subgraph Services["Managed Cloud Services"]
    Turso[("Turso libSQL\n(Mumbai bom1)\nHouseholds, Plans, Expenses,\nUsers, Sessions, Invites")]
    Clerk["Clerk OAuth\n(Google Sign-In)"]
    Gemini["Gemini 3.5 Flash-Lite\n(Free Tier · Low Reasoning\nPhoto + Audio + Text)"]
  end

  Web <-->|HTTP-only Cookie| API
  Web <-->|EventSource| SSE
  APK <-->|Bearer Token + CORS| API
  APK <-->|fetch Stream| SSE
  Web & APK -->|Photo / WAV / Text| Ext
  Web & APK -.->|Google OAuth| Clerk
  Clerk -->|clerk-sync| API
  API <-->|SQL Transactions| Turso
  SSE <-->|Version Watch| Turso
  Ext <-->|Structured JSON| Gemini
```

---

## Financial Integrity & Engineering Guarantees

- **Strict integer Taka math**: All amounts are validated positive integers (`1` to `50,000,000`), avoiding floating-point rounding drift.
- **Conserved budget transfers**: Moving funds between categories validates available headroom and keeps total monthly allocation invariant.
- **Optimistic concurrency control**: Every mutation carries `version` + Dhaka `date`; competing edits are rejected cleanly with `409 stale` instead of silently overwriting a family member's entry.
- **Atomic multi-item writes**: Multi-line photo/voice saves execute inside a single `withWriteTx` database transaction (`type: "expenses"`).
- **Duplicate submission guard**: Detects accidental double-taps within 90 seconds on identical entries while allowing explicit confirmation.
- **Defense-in-depth security**: HTTP-only `SameSite=Lax` session cookies, SHA-256 token hashing, scrypt password hashing, strict origin/CSRF checks (allowing only same-origin web and `https://appassets.androidplatform.net`), CSV formula escaping, and safe HTML escaping in PDF generation.

---

## API Surface

| Endpoint | Methods | Purpose |
|---|---|---|
| `/api/household` | `POST` | Open/roll household state or apply validated budget mutations (`expense`, `expenses`, `category`, `bill`, `transfer`, `plan`, `member`, etc.) |
| `/api/household/months` | `GET` | List archived monthly summaries or fetch a specific historical month (`?month=YYYY-MM`) |
| `/api/household/stream` | `GET` | Real-time Server-Sent Events (SSE) live family sync stream |
| `/api/extract` | `POST` | Multi-item structured extraction from handwritten photos, WAV/WebM audio, or natural speech text |
| `/api/auth/register` | `POST` | Email/password signup + automatic guest household adoption |
| `/api/auth/login` | `POST` | Email/password login (cookie for web, Bearer token for Android APK) |
| `/api/auth/logout` | `POST` | Session revocation |
| `/api/auth/me` | `GET` | Current authenticated user, active household, role, and household list |
| `/api/auth/clerk-sync` | `POST` | Sync Clerk Google Sign-In session into Hishab household & issue native token when requested |
| `/api/workspaces` | `GET`, `POST`, `PATCH` | Workspace details, create new household, switch active household |
| `/api/workspaces/invites` | `GET`, `POST`, `DELETE` | Preview, generate, and revoke family invite codes |
| `/api/workspaces/join` | `POST` | Join a shared household via invite code |
| `/api/workspaces/members` | `PATCH`, `DELETE` | Update roles (`owner`/`parent`/`member`), link spending label, remove member (last-owner protected) |

---

## Project Structure

```text
├── app/
│   ├── Planner.tsx                  # Shared bilingual UI (Web + Android APK), charts, voice/photo, sheets
│   ├── WorkspaceSheets.tsx          # Auth, family workspace, invites, and RBAC management UI
│   ├── WebPlanner.tsx               # Web shell connecting Clerk Google OAuth & Planner
│   ├── mobile-auth/                 # Chrome Google Sign-In handoff -> hishab://auth-callback deep link
│   ├── globals.css                  # Responsive mobile-first + desktop 4-card bento styling & animations
│   └── api/                         # Next.js App Router API routes (household, auth, workspaces, extract, SSE)
├── lib/
│   ├── budget.ts                    # Pure financial engine, insights, forecasting, Zod action schemas
│   ├── database.ts                  # Turso / SQLite libSQL layer with transactions & schema migrations
│   ├── auth.ts                      # scrypt passwords, SHA-256 sessions, OAuth upsert, workspace/invite CRUD
│   ├── permissions.ts               # Owner / Parent / Member RBAC matrix
│   ├── parse.ts                     # Instant bilingual Bangla/English quick-entry parser
│   ├── report.ts                    # Executive bilingual A4 PDF report generator (vector SVG + ledger)
│   ├── events.ts                    # In-process pub/sub event bus for SSE live sync
│   └── client.ts                    # Web + Android API client, Bearer auth, offline outbox, SSE reconnect
├── android/
│   ├── MainActivity.java            # WebView wrapper, Camera/Gallery chooser, Mic permission, Deep-link bridge
│   ├── AndroidManifest.xml          # Permissions & hishab://auth-callback intent filter (v1.6)
│   ├── index.tsx                    # Android bundle entry (isolated from server/Clerk web SDKs)
│   └── build.ps1                    # One-command esbuild + javac + d8 + aapt2 + apksigner build pipeline
├── scripts/
│   └── migrate-to-turso.ts          # Migrates local SQLite plans & expenses into cloud Turso libSQL
├── tests/
│   ├── budget.test.ts               # Core financial calculations, parsing, libSQL transactions, batch writes
│   └── auth-workspaces.test.ts      # Auth, RBAC, invites, Google OAuth upsert, SSE, Android CORS/Bearer
└── public/downloads/daybreak.apk    # Signed Android APK (downloads as Hishab.apk)
```

---

## Local Development

### Prerequisites
- **Node.js 22.13+** (tested on Node 24) and **npm**
- Zero external setup required for local development — defaults to local SQLite (`daybreak.db`) automatically.

### Quickstart

```bash
npm ci
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)**. First visit initializes the schema and seeds a realistic bilingual sample family (`Rahman Family` / `রহমান পরিবার`) plus a prior month for Month-over-Month insights.

### Environment Variables (Optional / Production)

Create `.env.local` for cloud database, Google Sign-In, and photo/voice extraction:

| Variable | Required For | Notes |
|---|---|---|
| `TURSO_DATABASE_URL` | Cloud Turso DB | `libsql://...` URL (falls back to `file:./daybreak.db` locally) |
| `TURSO_AUTH_TOKEN` | Cloud Turso DB | Read/write database token |
| `NEXT_PUBLIC_APP_URL` | Production URL | e.g. `https://family-hishab.vercel.app` |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Google Sign-In | Clerk publishable key |
| `CLERK_SECRET_KEY` | Google Sign-In | Clerk secret key (server-only) |
| `GEMINI_API_KEY` | Photo & Voice extraction | Free-tier Gemini API key (`gemini-3.5-flash-lite`) |

### Database Migration (Local SQLite → Turso)

```bash
npm run migrate:turso
```

### Building the Android APK (Windows)

Requires Android SDK Platform 35, Build-Tools 35.0.0, and a JDK (`ANDROID_HOME` / `JAVA_HOME`):

```bash
npm run apk
```

Outputs a v2+v3 verified APK to `public/downloads/daybreak.apk`.

---

## Testing & Verification

```bash
npm run typecheck   # Strict TypeScript check (tsc --noEmit)
npm test            # 15 automated tests across financial math, auth, RBAC, SSE & libSQL
npm run build       # Full production Next.js build (18 routes)
```

**Test coverage (`15/15 passing`):**
- Daily allowance math, non-double-counted bills, Dhaka timezone cutoff, leap-day & empty-month handling
- Bangla/English parsing, malformed input rejection, duplicate guard, undo/edit/delete
- Conserved category transfers, insights forecasting, rebalance suggestions, bill due reminders, atomic batch expenses
- `scrypt` password verification, guest household adoption, Google OAuth account linking, invite lifecycle, RBAC enforcement, last-owner protection, SSE event delivery, and Android WebView CORS/Bearer isolation

---

## Tech Stack

- **Framework**: Next.js 16.5 (App Router) · React 19 · TypeScript 5.9
- **Validation**: Zod v4
- **Database**: Turso (`@libsql/client` / SQLite)
- **Authentication**: Clerk (`@clerk/nextjs`) + custom scrypt/SHA-256 sessions
- **Multimodal Extraction**: Google GenAI SDK (`@google/genai` · `gemini-3.5-flash-lite`)
- **Mobile**: Native Android WebView + Java bridge + esbuild
- **Icons & Typography**: Lucide Icons · Plus Jakarta Sans · Hind Siliguri

---

<div align="center">
Built with care for real families · <a href="https://family-hishab.vercel.app">family-hishab.vercel.app</a>
</div>
