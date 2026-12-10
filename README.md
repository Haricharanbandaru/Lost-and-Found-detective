# Lost & Found Detective

An AI-powered Lost & Found platform built with Next.js (App Router), TypeScript (`strict`), Google Gemini (`@google/genai`), and Cloud Firestore (`firebase-admin`). It matches lost and found reports using multimodal photo/text analysis, semantic embeddings, timestamps, and geographic coordinates, then verifies ownership privately and coordinates recovery through an explicit, audited agentic state machine.

---

## Problem & Solution

- **Problem**: Traditional campus and community lost-and-found boards rely on manual keyword browsing, expose sensitive contact details or item specifics prematurely, and lack automated verification or handover tracking.
- **Solution**: **Lost & Found Detective** runs an autonomous server-side agent workflow on every new report:
  1. Extracts structured attributes (`category`, `colour`, `brand`, `marks`, and hidden `privateDetails`) from images and text using Gemini multimodal structured output.
  2. Pre-filters opposite-type reports by distance, time window, and category, then ranks matches using Gemini embeddings (`gemini-embedding-2`) plus plain, deterministic time and Haversine distance functions.
  3. Generates private ownership verification questions without ever sending expected answers or private notes to claimants, grades answers server-side with attempt limits and manual-review escalation, unlocks contact details only after verification, and issues a one-time pickup code at a designated handover point.
  4. Falls back cleanly to deterministic rule-based extraction, token-overlap similarity, question templates, and state-machine action selection if Gemini is unavailable or unconfigured.

---

## Screenshots & Demo

All screenshots and walkthrough frames below use synthetic demo data only (`0.82 MB` total across all 4 files).

### Interactive "Try demo" Walkthrough

![Animated walkthrough of the Lost & Found Detective Guided Judge Demo showing synthetic Steps 1 through 4: Report, AI Match, Private Verification, and One-Time Pickup Code](docs/screenshots/try-demo.gif)

### Application Views

![Dark navy detective hero with magnifying-glass scanning illustration, warm amber accents, connected 4-step timeline, and grouped report form](docs/screenshots/01-hero-and-report.png)

![Public Case Files grid displaying dossier-styled cards with CASE # tabs, angled Lost and Found stamps, category icons, and location/time metadata](docs/screenshots/02-public-board.png)

![Case Workspace displaying the 94% circular match score meter, evidence reason chips, and Case solved — Ownership Verified card with unlocked contact and one-time pickup code](docs/screenshots/03-case-workspace.png)

---

## Requirement-to-File Mapping

| Requirement                                                       | Implementation File(s)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Report lost or found item (image, description, time, location)    | [src/components/ReportForm.tsx](src/components/ReportForm.tsx), [src/app/api/items/route.ts](src/app/api/items/route.ts), [src/domain/schemas.ts](src/domain/schemas.ts)                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Multimodal attribute extraction (category, colour, brand, marks)  | [src/services/analysis-service.ts](src/services/analysis-service.ts)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Semantic embeddings (`gemini-embedding-2`)                        | [src/services/embedding-service.ts](src/services/embedding-service.ts)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Centralized matching weights config                               | [src/config/matching.ts](src/config/matching.ts)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Plain testable time/distance & match scoring + reasons            | [src/services/matching-service.ts](src/services/matching-service.ts)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Agent workflow state machine & audit log                          | [src/agent/state-machine.ts](src/agent/state-machine.ts), [src/agent/tools.ts](src/agent/tools.ts), [src/agent/detective-agent.ts](src/agent/detective-agent.ts)                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Private ownership verification, attempt limit & manual review     | [src/services/verification-service.ts](src/services/verification-service.ts), [src/app/api/matches/[id]/verify/route.ts](src/app/api/matches/[id]/verify/route.ts), [src/app/api/matches/[id]/review/route.ts](src/app/api/matches/[id]/review/route.ts)                                                                                                                                                                                                                                                                                                                                                                       |
| In-app notifications & recovery handover (one-time pickup code)   | [src/agent/detective-agent.ts](src/agent/detective-agent.ts), [src/app/api/matches/[id]/recover/route.ts](src/app/api/matches/[id]/recover/route.ts), [src/app/api/notifications/[id]/read/route.ts](src/app/api/notifications/[id]/read/route.ts)                                                                                                                                                                                                                                                                                                                                                                             |
| Signed per-report authorization tokens & contact-hiding           | [src/lib/auth-token.ts](src/lib/auth-token.ts), [src/domain/schemas.ts](src/domain/schemas.ts), [src/app/api/items/[id]/workspace/route.ts](src/app/api/items/[id]/workspace/route.ts), [src/app/api/matches/[id]/route.ts](src/app/api/matches/[id]/route.ts)                                                                                                                                                                                                                                                                                                                                                                 |
| Rule-based fallback when Gemini fails                             | [src/services/analysis-service.ts](src/services/analysis-service.ts), [src/services/embedding-service.ts](src/services/embedding-service.ts), [src/services/verification-service.ts](src/services/verification-service.ts), [src/agent/detective-agent.ts](src/agent/detective-agent.ts)                                                                                                                                                                                                                                                                                                                                       |
| Repository abstraction (In-Memory + Seed & Firestore)             | [src/storage/repository.ts](src/storage/repository.ts), [src/storage/memory-repository.ts](src/storage/memory-repository.ts), [src/storage/seed.ts](src/storage/seed.ts), [src/storage/firestore-repository.ts](src/storage/firestore-repository.ts), [src/storage/index.ts](src/storage/index.ts)                                                                                                                                                                                                                                                                                                                             |
| Default-deny Firestore Security Rules                             | [firestore.rules](firestore.rules), [firebase.json](firebase.json)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Security (headers, rate limiting, sanitization, image validation) | [next.config.ts](next.config.ts), [src/lib/rate-limit.ts](src/lib/rate-limit.ts), [src/lib/sanitize.ts](src/lib/sanitize.ts), [src/lib/api-helpers.ts](src/lib/api-helpers.ts)                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Efficiency (browser image compression, pre-filter, AI caching)    | [src/lib/image-compress.ts](src/lib/image-compress.ts), [src/services/matching-service.ts](src/services/matching-service.ts), [src/storage/memory-repository.ts](src/storage/memory-repository.ts), [src/storage/firestore-repository.ts](src/storage/firestore-repository.ts)                                                                                                                                                                                                                                                                                                                                                 |
| Accessible UI                                                     | [src/app/layout.tsx](src/app/layout.tsx), [src/app/globals.css](src/app/globals.css), [src/components/DetectiveDashboard.tsx](src/components/DetectiveDashboard.tsx), [src/components/DetectiveHeroIllustration.tsx](src/components/DetectiveHeroIllustration.tsx), [src/components/DemoWalkthrough.tsx](src/components/DemoWalkthrough.tsx), [src/components/WorkspacePanel.tsx](src/components/WorkspacePanel.tsx), [src/components/MatchScoreRing.tsx](src/components/MatchScoreRing.tsx), [src/components/ItemsFeed.tsx](src/components/ItemsFeed.tsx), [src/components/CategoryIcon.tsx](src/components/CategoryIcon.tsx) |

---

## Architecture Diagram

```mermaid
flowchart LR
  UI["Accessible Next.js UI<br/>ReportForm / WorkspacePanel / ItemsFeed"] --> API["App Router API Routes<br/>Zod + Rate Limit + HMAC Token Auth"]
  API --> Agent["Detective Agent<br/>Gemini Function Calling + State Machine"]
  Agent --> Analysis["Analysis Service<br/>Multimodal + Structured JSON + Fallback"]
  Agent --> Match["Matching Service<br/>Pre-filter + Embeddings + Time/Distance"]
  Agent --> Verify["Verification Service<br/>Private Q&A + Server Grading"]
  Analysis --> Gemini["Google Gemini API<br/>gemini-3.8-flash"]
  Match --> Embed["Google Gemini Embeddings<br/>gemini-embedding-2"]
  Agent --> Gemini
  Verify --> Gemini
  API --> Repo["LostFoundRepository Interface"]
  Agent --> Repo
  Repo --> Memory["MemoryRepository + Seed Data"]
  Repo --> Firestore["FirestoreRepository (firebase-admin)"]
  FirestoreRules["firestore.rules<br/>Deny all direct client access"] -.-> Firestore
```

---

## Agent Workflow & State Machine

The state machine in [src/agent/state-machine.ts](src/agent/state-machine.ts) enforces every transition explicitly and appends an immutable `AuditLogEntry` to the item record on every step. When a new report arrives (`POST /api/items`), `runDetectiveWorkflowForNewReport` in [src/agent/detective-agent.ts](src/agent/detective-agent.ts) loops through allowed tools (`analyze_item`, `find_matches`, `prepare_verification`, `finish_without_match`), letting Gemini choose the next function call via `@google/genai` while the state machine validates every transition.

```mermaid
stateDiagram-v2
  [*] --> reported
  reported --> analysed: analyze_item
  analysed --> matched: find_matches (score >= 0.45)
  analysed --> closed: manual close
  matched --> verifying: prepare_verification
  verifying --> verified: score >= 0.70
  verifying --> manual_review: unclear / borderline
  verifying --> rejected: attempts exhausted (< 0.40)
  manual_review --> verified: reviewer approves
  manual_review --> rejected: reviewer rejects
  verified --> notified: notify both parties
  rejected --> notified: notify claimant
  notified --> recovery_arranged: arrange handover + pickup code
  recovery_arranged --> closed: confirm one-time pickup code
```

---

## Matching Formula

All weights and thresholds live in [src/config/matching.ts](src/config/matching.ts) and are evaluated by pure functions in [src/services/matching-service.ts](src/services/matching-service.ts):

$$\text{Score} = 0.30 \cdot S_{\text{attr}} + 0.30 \cdot S_{\text{semantic}} + 0.20 \cdot S_{\text{time}} + 0.20 \cdot S_{\text{location}}$$

1. **Attribute Score ($S\_{\text{attr}}$, weight `0.30`)**: Category (`0.45`), colour (`0.25`), brand (`0.20`), and distinguishing marks overlap (`0.10`).
2. **Semantic Score ($S\_{\text{semantic}}$, weight `0.30`)**: Cosine similarity of `gemini-embedding-2` multimodal vectors (768 dimensions), with Jaccard token-overlap fallback when embeddings are unavailable.
3. **Time Score ($S\_{\text{time}}$, weight `0.20`)**: Exponential decay $\exp(-\Delta t_{\text{hours}} / 72)$ up to `maxTimeDiffHours = 720` (30 days).
4. **Location Score ($S\_{\text{location}}$, weight `0.20`)**: Haversine great-circle distance linear decay $\max(0, 1 - d_{\text{km}} / 50)$ up to `maxDistanceKm = 50`.

Candidate pairs are pre-filtered by opposite type, distance (`<= 50 km`), time (`<= 30 days`), and compatible category (capped at `8` candidates) **before** computing AI embeddings, and matches require `totalScore >= 0.45`.

---

## Google Services Used

| Google Service                                                           | Real Role in App                                                                                                                                                                                                       | File(s)                                                                                                                                                                                      |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Gemini Multimodal** (`gemini-3.8-flash` via `@google/genai`)           | Analyses uploaded item photos alongside text descriptions to identify visual category, colour, brand, and distinguishing marks.                                                                                        | [src/services/gemini-client.ts](src/services/gemini-client.ts), [src/services/analysis-service.ts](src/services/analysis-service.ts)                                                         |
| **Gemini Structured Output** (`interactions.create` + `response_format`) | Enforces JSON Schema output (further validated with Zod) for extracted item attributes, generated verification questions, and verification answer grading.                                                             | [src/services/analysis-service.ts](src/services/analysis-service.ts), [src/services/verification-service.ts](src/services/verification-service.ts)                                           |
| **Gemini Embeddings** (`gemini-embedding-2` via `models.embedContent`)   | Generates 768-D multimodal/text vectors for lost and found items to compute cosine semantic similarity.                                                                                                                | [src/services/embedding-service.ts](src/services/embedding-service.ts)                                                                                                                       |
| **Gemini Function Calling** (`interactions.create` + `tools`)            | Allows the detective agent to pick its next action (`analyze_item`, `find_matches`, `prepare_verification`, `finish_without_match`) from state-allowed tool declarations while the state machine enforces transitions. | [src/agent/tools.ts](src/agent/tools.ts), [src/agent/detective-agent.ts](src/agent/detective-agent.ts)                                                                                       |
| **Firebase Cloud Firestore** (`firebase-admin`)                          | Optional persistent database backend behind `LostFoundRepository` (`STORAGE_BACKEND=firestore`), paired with default-deny client rules.                                                                                | [src/storage/firestore-repository.ts](src/storage/firestore-repository.ts), [src/storage/index.ts](src/storage/index.ts), [firestore.rules](firestore.rules), [firebase.json](firebase.json) |

---

## Security & Efficiency Controls

### Security

- **Server-only secrets**: `GEMINI_API_KEY`, `AUTH_SECRET`, `REVIEWER_SECRET`, and Firebase Admin credentials are validated in [src/lib/env.ts](src/lib/env.ts) with a `typeof window !== "undefined"` guard and no `NEXT_PUBLIC_` exposure. `.env` and `.env.local` are excluded in [.gitignore](.gitignore).
- **Per-report signed tokens & role enforcement**: [src/lib/auth-token.ts](src/lib/auth-token.ts) issues HMAC-SHA256 tokens scoped to `{ itemId, role, exp }` and verifies them (and `x-reviewer-secret`) with `crypto.timingSafeEqual`. Protected endpoints return `401` when missing/invalid and `403` when unauthorized by record or role:
  - `POST /api/matches/[id]/verify`: restricted to the claimant (never the author of `targetItemId`).
  - `POST /api/matches/[id]/review`: restricted to the found-item holder or server-side `REVIEWER_SECRET` (claimants receive `403`).
  - `POST /api/matches/[id]/recover` (`action: "close"`): restricted to the found-item holder or `REVIEWER_SECRET` confirming the claimant's one-time `pickupCode` (claimants receive `403`, and the raw `pickupCode` is masked from the found-item holder until closure).
- **Privacy & contact hiding**: `toPublicItem` and `toPublicVerificationQuestions` strip `contactInfo`, `privateNote`, `privateDetails`, `expectedAnswerHint`, and `embedding`. Counterparty `contactInfo` and `recovery` details stay `null` until verification status is `"verified"`.
- **Input, image & AI output validation**: All requests and AI JSON responses are parsed with Zod ([src/domain/schemas.ts](src/domain/schemas.ts)). Images are restricted to JPEG/PNG/WebP `<= 1.5 MB` with magic-byte verification ([src/lib/sanitize.ts](src/lib/sanitize.ts)).
- **Prompt-injection protection**: `sanitizeUntrustedText` and `wrapUntrustedXml` neutralize instruction-override patterns and wrap user text in XML data delimiters.
- **Rate limiting & HTTP headers**: Sliding-window rate limiting ([src/lib/rate-limit.ts](src/lib/rate-limit.ts)) protects item creation, verification, review, and recovery routes; [next.config.ts](next.config.ts) sets `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy` (`geolocation=(self)` for the browser "Use my location" button).

### Efficiency

- **Client-side image compression**: [src/lib/image-compress.ts](src/lib/image-compress.ts) resizes photos to max `1024px` and re-encodes them before upload.
- **Candidate pre-filtering**: [src/services/matching-service.ts](src/services/matching-service.ts) filters by opposite type, distance, time, and category before calling Gemini embeddings.
- **AI result caching**: Content-SHA256 caching in `LostFoundRepository` avoids duplicate Gemini attribute analysis and embedding requests for identical payloads.

---

## Testing

All tests run with mocked Gemini clients and in-memory/mocked repositories via Vitest (`npm test`):

- [tests/stage1/env.test.ts](tests/stage1/env.test.ts) — Environment parsing and configuration detection
- [tests/stage1/auth-token.test.ts](tests/stage1/auth-token.test.ts) — HMAC-SHA256 token signing, tampering, expiry, `REVIEWER_SECRET` verification, and `401`/`403` checks
- [tests/stage1/health.test.ts](tests/stage1/health.test.ts) — `/api/health` response and secret non-exposure
- [tests/stage2/schemas-and-storage.test.ts](tests/stage2/schemas-and-storage.test.ts) — Matching weight sum, prompt-injection sanitization, image magic-byte checks, public projections, `MemoryRepository`
- [tests/stage3/services.test.ts](tests/stage3/services.test.ts) — Mocked Gemini attribute extraction + cache, `gemini-embedding-2` + cosine similarity, Haversine/time math, pre-filtering, verification grading + fallback
- [tests/stage4/agent-workflow.test.ts](tests/stage4/agent-workflow.test.ts) — State machine transition guards, Gemini function-calling workflow, fallback workflow, manual-review escalation, pickup code closure
- [tests/stage5/api-routes.test.ts](tests/stage5/api-routes.test.ts) — Route validation, rate limiting (`429`), role-based `403` checks across `verify`/`review`/`recover`, pickup-code masking, `REVIEWER_SECRET` approval, and full handover flow
- [tests/stage6/ui-and-compression.test.ts](tests/stage6/ui-and-compression.test.ts) — Image MIME/size validation, hero CTAs, 4-step flow, grouped `<fieldset>` form, Bangalore presets & "Use my location", synthetic `DemoWalkthrough`, and SSR accessibility/privacy assertions
- [tests/stage7/firestore-repo.test.ts](tests/stage7/firestore-repo.test.ts) — `FirestoreRepository` persistence contract with mocked Firestore

Run all checks locally:

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

---

## Accessibility & UI Design

- **Detective case-file theme & typography**: Uses `Fraunces` (display headings) and `Plus Jakarta Sans` (body) bundled locally via `next/font/google` in [src/app/layout.tsx](src/app/layout.tsx) so `Content-Security-Policy: font-src 'self'` works with zero third-party font requests.
- **Dark navy hero & connected timeline**: [src/components/DetectiveDashboard.tsx](src/components/DetectiveDashboard.tsx) and [src/components/DetectiveHeroIllustration.tsx](src/components/DetectiveHeroIllustration.tsx) pair a dark navy gradient hero and animated inline SVG magnifying-glass scanner with a connected 4-step timeline (`Report`, `AI match`, `Verify`, `Recover`) that shifts vertically on mobile.
- **Guided judge demo**: [src/components/DemoWalkthrough.tsx](src/components/DemoWalkthrough.tsx) walks through a synthetic lost item, match, verification, and one-time pickup code using demo-only data without touching or exposing any real records.
- **Case-file cards & grouped form**: [src/components/ReportForm.tsx](src/components/ReportForm.tsx) organizes fields into semantic `<fieldset>`/`<legend>` sections and tucks latitude/longitude under an **Advanced** `<details>` disclosure; [src/components/ItemsFeed.tsx](src/components/ItemsFeed.tsx) and [src/components/CategoryIcon.tsx](src/components/CategoryIcon.tsx) render dossier-styled cards with `CASE #` tabs, angled Lost/Found ink stamps, location/time icons, and subtle hover lift.
- **Circular match meter & "Case solved" card**: [src/components/WorkspacePanel.tsx](src/components/WorkspacePanel.tsx) and [src/components/MatchScoreRing.tsx](src/components/MatchScoreRing.tsx) render an animated circular SVG match meter with reason chips, a **"Copy case ID and token"** button, and a **"Case solved"** card highlighting unlocked contact details and the one-time pickup code.
- **WCAG AA & reduced motion**: Skip-to-content link, semantic landmarks (`<header>`, `<nav>`, `<main>`, `<section>`, `<footer>`), explicit `<label htmlFor="...">` bindings, `aria-live="polite"` status announcements, `:focus-visible` outlines, and `@media (prefers-reduced-motion: reduce)` in [src/app/globals.css](src/app/globals.css).

---

## Installation & Beginner Guide

Follow these steps in order to run **Lost & Found Detective** on your computer.

### 1. Prerequisites

- **Node.js 22+ (LTS)** — Download from [nodejs.org](https://nodejs.org/). Verify in your terminal with `node -v`.
- **Git** — Download from [git-scm.com](https://git-scm.com/). Verify with `git --version`.
- **Gemini API Key (optional)** — Free key from [aistudio.google.com/apikey](https://aistudio.google.com/apikey). Without a key, the app still works using its built-in rule-based fallback logic.

### 2. Clone the Repository

```bash
git clone https://github.com/Haricharanbandaru/Lost-and-Found-detective.git
cd Lost-and-Found-detective
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Configure `.env.local`

Copy the template file [.env.example](.env.example) to `.env.local` (never commit `.env.local` — it is ignored by [.gitignore](.gitignore)):

- **macOS / Linux:**
  ```bash
  cp .env.example .env.local
  ```
- **Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example .env.local
  ```

Open `.env.local` in any text editor and choose your mode:

- **Zero-config demo mode (easiest):** Leave `GEMINI_API_KEY=` blank and keep `STORAGE_BACKEND=memory`. The app starts with IISc Bengaluru seed data and deterministic rule-based fallbacks.
- **With live Gemini AI:** Paste your key into `GEMINI_API_KEY=...`, keep `GEMINI_EMBEDDING_MODEL=gemini-embedding-2`, and set `GEMINI_MODEL=gemini-3.5-flash-lite` (fast, high Free Tier throughput) or `gemini-3.8-flash`.
- **With Cloud Firestore (optional):** Set `STORAGE_BACKEND=firestore`, fill in `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY`, and deploy [firestore.rules](firestore.rules).
- **Signing secrets:** Set `AUTH_SECRET` (and optionally `REVIEWER_SECRET` for staff manual-review/handover overrides) to random 32+ character strings before deploying.

### 5. Run the App

Start the development server:

```bash
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000) in your browser. Click **Try demo** for a guided walkthrough, or submit a lost/found report to see the agent run live.

To run the optimized production build locally instead:

```bash
npm run build
npm start
```

### 6. Run Tests & Checks

```bash
npm test
npm run lint
npm run format:check
npm run typecheck
npm run build
```

### 7. Troubleshooting

- **Windows PowerShell says `npm.ps1 cannot be loaded because running scripts is disabled`:** Run `npm.cmd` instead of `npm` (for example, `npm.cmd install` and `npm.cmd run dev`), or use Command Prompt (`cmd.exe`).
- **Engine or package errors during `npm install` or `npm test`:** Check `node -v`. Packages such as `@google/genai`, `firebase-admin`, and `vitest` require **Node.js 22 or newer**.
- **Port `3000` is already in use:** Stop the other app using port `3000`, or run `PORT=3001 npm run dev` (macOS/Linux) / `$env:PORT=3001; npm.cmd run dev` (PowerShell).
- **Gemini API rate limit (`429`) or slow network:** Switch `GEMINI_MODEL=gemini-3.5-flash-lite` in `.env.local`. Each Gemini call also has an 8-second timeout and automatically falls back to rule-based logic so the UI never hangs.
- **Windows `next build` permissions error:** [package.json](package.json) already configures `next build --webpack`, avoiding Turbopack junction-point permission errors on Windows.

---

## Assumptions & Limitations

- **Single-node rate limiter & ephemeral dev secret**: [src/lib/rate-limit.ts](src/lib/rate-limit.ts) stores sliding-window counters in process memory, and [src/lib/auth-token.ts](src/lib/auth-token.ts) falls back to a process-scoped random secret when `AUTH_SECRET` is unset (suitable for local development; set `AUTH_SECRET` in production).
- **In-memory default backend**: When `STORAGE_BACKEND=memory` (the default), reports created at runtime live in memory until server restart; switch to `STORAGE_BACKEND=firestore` for persistence.
- **Image data URLs**: Uploaded images are compressed client-side and stored as validated base64 data URLs (`<= 1.5 MB`) rather than external object storage buckets.
- **Webpack production build**: [package.json](package.json) runs `next build --webpack` so production builds succeed cleanly in restricted Windows environments where NTFS junction creation is disallowed.
