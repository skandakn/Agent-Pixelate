<div align="center">

# ⚡ AGENT PIXELATE
### Autonomous Multi-Agent AI Marketing & Creative Engine

**Transform any product brief into complete, studio-grade commercial campaigns in seconds.**  
Powered by the **BAND Multi-Agent Protocol**, **Google Gemini**, **Next.js 14**, and **FastAPI**.

---

[![Live Demo](https://img.shields.io/badge/🌐_Live_Website-agent--pixelate.onrender.com-00E599?style=for-the-badge&logo=render&logoColor=black)](https://agent-pixelate.onrender.com)
[![CI/CD](https://img.shields.io/github/actions/workflow/status/skandakn/Agent-Pixelate/ci.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white&label=CI%2FCD)](https://github.com/skandakn/Agent-Pixelate/actions)
[![Tests](https://img.shields.io/badge/Tests-94%2F94%20Passing-10B981?style=for-the-badge&logo=pytest&logoColor=white)](https://github.com/skandakn/Agent-Pixelate)
[![Frontend](https://img.shields.io/badge/Frontend-Next.js%2014.2%20App%20Router-black?style=for-the-badge&logo=next.js&logoColor=white)](https://github.com/skandakn/Agent-Pixelate)
[![Backend](https://img.shields.io/badge/Backend-FastAPI%20%2B%20Python%203.11-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://github.com/skandakn/Agent-Pixelate)
[![License](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)](LICENSE)

<br />

```
   [ Product Concept / Custom Brief ]
                   │
                   ▼
  ┌─────────────────────────────────┐
  │     BAND MULTI-AGENT MESH       │
  │  @orchestrator · @visual · @copy│
  └────────────────┬────────────────┘
                   │
         ┌─────────┴─────────┐
         ▼                   ▼
  [ 3 Aspect Visuals ]   [ Kinetic MP4 ]
  1:1 · 9:16 · 16:9      10s Promo Video
         │                   │
         └─────────┬─────────┘
                   ▼
     [ Multi-Platform Copy Decks ]
     Instagram · LinkedIn · Meta Ads
                   │
                   ▼
     📦 1-Click Campaign Kit (.ZIP)
```

<br />

[Explore Live Demo](https://agent-pixelate.onrender.com) · [Architecture](#-architecture--band-protocol) · [Features](#-features--capabilities) · [Quickstart](#-quickstart) · [Test Suites](#-verification--test-suites)

</div>

---

> [!TIP]
> **Experience the Live Application:**
> Launch custom campaigns or test pre-approved industry blueprints directly at **[agent-pixelate.onrender.com](https://agent-pixelate.onrender.com)**.
> 
> **New:** Complete the **interactive onboarding questionnaire** at `/onboarding` to receive personalized campaign recommendations based on your goals, platforms, content types, and brand style preferences.

---

## 🌟 Overview

**Agent Pixelate** is a production-ready, autonomous multi-agent creative studio. Unlike single-prompt AI wrappers, Agent Pixelate organizes specialized AI agents (`@orchestrator_pixelate`, `@visual_pixelate`, `@copy_pixelate`, `@critic_pixelate`) inside a live **BAND Shared Collaboration Room**. 

Agents converse, share structured memory state, delegate tasks via `@mentions`, and collaboratively generate a complete commercial marketing kit:
- **📸 3 Aspect-Ratio Commercial Photography** (1:1 Square Feed, 9:16 Vertical Stories & Reels, 16:9 Cinema Landscape)
- **🎬 High-Motion 10s Promo MP4 Video** (Kinetic motion typography, camera curves, and audio synchronization)
- **✍️ Channel-Specific Copy Decks** (Conversion hooks, Instagram carousels with hashtags, and LinkedIn founder posts with 1-click clipboard copy)
- **📦 Single-Click Export Kit** (Complete downloadable `.zip` bundling all high-res assets, MP4 cuts, Markdown copy decks, and JSON telemetry)

---

## 🏛️ 5-Sponsor Architecture & BAND Control Plane

Built for the **Marketing — Create & Copy** multi-agent track, Agent Pixelate coordinates **5 sponsor platforms** end-to-end across orchestration, agent reasoning, skills, market intelligence, and sandboxed persistence:

| Sponsor Stack | Role in Agent Pixelate | Core Modules & Endpoints |
| :--- | :--- | :--- |
| **BAND (`band.ai`)** | Multi-agent room routing (`@mention`), Human `/me` vs Agent dual-scope policy, Per-Agent Focus isolation, Loop Guard circuit breaker, Cross-Session Brand Memory & SHA-256 audit chain. | [`orchestrator/band_client.py`](orchestrator/band_client.py), [`orchestrator/band_control_plane.py`](orchestrator/band_control_plane.py), `/api/band/governance-report` |
| **AdaL (`adalagent.ai`)** | `adalflow.Component` agents, `Generator` + `DataClassParser`, `BM25Retriever` brand RAG, `Parameter`-backed prompt optimizer & span tracing. | [`agents/adal_harness.py`](agents/adal_harness.py), [`agents/contracts.py`](agents/contracts.py), `/api/campaigns/{id}/adal/traces` |
| **Finch (`finchtech.ai`)** | 11 standardized progressive-disclosure `*.SKILL.md` domain modules dynamically exposed to AdaL `FunctionTool`s with trigger routing & invocation telemetry. | [`agents/skill_loader.py`](agents/skill_loader.py), [`agents/skills/`](agents/skills), `/api/finch/skills` |
| **Lyzr (`lyzr.ai`)** | Pre-launch market intelligence powered by `lyzr-python-sdk` & Studio v3 Inference (`/v3/inference/chat/`) scoring Creative IQ, CTR likelihood, competitor gaps & top copy lift variants. | [`agents/lyzr_harness.py`](agents/lyzr_harness.py), `/api/campaigns/{id}/lyzr/intel`, `/api/campaigns/{id}/lyzr/analyze` |
| **Agent37 (`agent37.com`)** | Dual-plane cloud sandbox client (`api.agent37.com/v1` Bearer + `*.agent37.app` `X-Agent37-Key`) mounting persistent `/data/campaigns` storage and routing isolated FFmpeg renders. | [`orchestrator/agent37_client.py`](orchestrator/agent37_client.py), [`agent37.yaml`](agent37.yaml), `/api/agent37/status` |
| **Publish & Ads Connector** | CSRF-protected LinkedIn and Meta OAuth, organic LinkedIn/Instagram publishing, sandbox receipts, and PAUSED-only Meta campaign drafts. | [`orchestrator/publishers.py`](orchestrator/publishers.py), `GET /api/integrations/status`, `POST /api/campaigns/{id}/publish` |

```mermaid
sequenceDiagram
    autonumber
    actor User as Creative Director
    participant Orch as @orchestrator_pixelate
    participant Room as BAND Shared Memory Room
    participant Visual as @visual_pixelate (AdaL + Finch)
    participant Lyzr as Lyzr Studio v3 Analyst
    participant Copy as @copy_pixelate (AdaL RAG + Finch)
    participant A37 as Agent37 Sandbox Volume
    participant Critic as @critic_pixelate

    User->>Orch: Submit Campaign Brief (POST /api/campaigns/generate)
    Orch->>Room: Initialize task-scoped Room & hydrate Cross-Session Brand Memory
    Orch->>Visual: @mention handoff + Per-Agent Focus window
    Visual->>Visual: Load Finch skills + AdaL Generator -> 5-hex palette & 3-aspect images
    Visual->>Room: Pin `visual_brief` & asset URLs to Shared Memory
    Visual->>Copy: Structured Context Handoff via @mention @copy_pixelate
    Orch->>Lyzr: Predict Creative IQ, Competitor Gaps & Ranked Copy Variants
    Lyzr-->>Room: Emit `lyzr_intel` memory & telemetry event
    Copy->>Copy: AdaL BM25 RAG retrieval + Anti-Slop Humanizer + Finch formatters
    Orch->>A37: Execute isolated H.264 MP4 render + Neural TTS voiceover
    Copy->>Critic: Auto-trigger Brand QA, WCAG contrast & AdaL Optimizer pass
    Critic->>Room: Stamp SHA-256 Audit Chain + Emit 5-Stack `band_telemetry`
    Orch->>User: Stream WebSocket events & Sponsor Stack Intelligence UI
```

### Publish & Push to Meta Ads

The Publish panel connects LinkedIn and Meta accounts, lets the director select an organic channel or a Meta Ad copy variant, and records receipts on the campaign. Live delivery requires an approved campaign or an explicit confirmation in the drawer. OAuth tokens stay server-side in the in-memory connection vault; reconnect after an orchestrator restart. Meta campaigns, ad sets, and ads are all created with `PAUSED` status.

```mermaid
sequenceDiagram
    autonumber
    actor Director as Creative Director
    participant UI as Publish Panel (Zustand)
    participant API as FastAPI Publish API
    participant Vault as OAuth Connection Vault
    participant Provider as LinkedIn / Meta API
    participant Room as BAND Room & WebSocket

    Director->>UI: Select channel, copy, creative, and approval
    UI->>API: GET /api/integrations/{provider}/auth-url
    API-->>UI: OAuth URL with one-time CSRF state
    Director->>Provider: Authorize requested publishing scopes
    Provider->>API: GET callback with code and state
    API->>API: Validate and consume OAuth state
    API->>Vault: Keep access token in server memory
    API-->>UI: Notify opener; return masked connection status
    Director->>UI: Publish Now / Push PAUSED Draft
    UI->>API: POST /api/campaigns/{id}/publish + X-Correlation-ID
    API->>API: Check completion, approval, and provider readiness
    alt Credentials or account are unavailable
        API-->>UI: sandbox_simulated receipt
    else LinkedIn or Instagram organic post
        API->>Provider: Upload media, create post/container, publish
        Provider-->>API: External post ID and URL
        API->>Room: Emit publish_completed or publish_failed
    else Meta Ads draft
        API->>Provider: Upload creative, create Campaign PAUSED
        API->>Provider: Create Ad Set PAUSED, then Ad PAUSED
        Provider-->>API: Campaign, Ad Set, and Ad IDs
        API->>Room: Emit paused_draft receipt
    end
    API-->>UI: Per-channel receipts; tokens remain masked
```

### Automated 5-Stage Video Production Pipeline (`POST /api/campaigns/{id}/video-pipeline`)

Instead of queuing external video generation APIs (11s–6m wait), Agent Pixelate executes an automated, multi-format 5-stage pipeline combining Three.js 3D stage choreography, 2-bone IK Stickman presenters, shared audio caching, and Agent37 MP4 container QA:

```mermaid
sequenceDiagram
    autonumber
    actor Director as Creative Director
    participant API as FastAPI Video Pipeline (/video-pipeline)
    participant Finch as Finch + Lyzr Director
    participant Audio as Shared Voiceover & Foley Cache
    participant Pool as Bounded Parallel FFmpeg Pool
    participant A37 as Agent37 Sandbox QA

    Director->>API: Trigger Preset (`social_duo` / `ab_suite` / `16:9` / `9:16`)
    API->>Finch: Stage 1 · Load `video_production_automation` & choose tone-fit style/host/voice
    API->>Audio: Stage 2 · Pre-warm TTS (`edge-tts` circuit-breaker + SAPI/formant) & soundtrack 1x
    API->>Pool: Stage 3 · Render `16:9` 1280×720 and `9:16` 720×1280 cuts at 24fps H.264
    API->>A37: Stage 4 · Audit ISO BMFF `ftyp` headers, byte sizes, & audio streams
    API-->>Director: Stage 5 · Atomic store persistence + live BAND `video_pipeline_stage` WS events
```

### Specialized Agents Roster

| Agent Handle | Role | Core Responsibility |
| :--- | :--- | :--- |
| **`@orchestrator_pixelate`** | Room Coordinator | Session lifecycles, WebSocket event fan-out, persistent storage, and BAND memory federation. |
| **`@visual_pixelate`** | Creative Art Director | Gemini Flash / Imagen 3 generation, lighting physics, brand color palettes, and 3-aspect framing. |
| **`@copy_pixelate`** | Conversion Copywriter | Reads visual memory to craft platform-native hooks, body copy, and hashtags (Instagram, LinkedIn, Meta). |
| **`@critic_pixelate`** | Brand QA & Compliance | Automated WCAG 2.1 AAA contrast validation, brand voice adherence, and Merkle audit trail logging. |

---

## ✨ Features & Capabilities

### 1. Interactive 3D WebGL Neural Mesh
- Futuristic **Three.js** canvas landing experience visualizing autonomous agent communication nodes in real-time 3D space.
- Interactive camera controls, ambient particle physics, and smooth glassmorphism UI transitions.

### 2. Ultra-Minimalist Studio UI
- **Zero Clutter**: Clean, focused interface designed for maximum creative flow without cognitive bloat.
- **Interactive MCQ Onboarding**: 6-question guided questionnaire collecting campaign goals, target platforms, content types, brand tone, visual style, and timeline preferences with animated progress tracking and instant recommendations.
- **Personalized Campaign Packages**: AI-powered results page showing customized agent assignments, deliverable breakdown, feature inclusions, and estimated asset count based on user selections.
- **1-Click Blueprints**: Instant starter presets (*LumaDrop Hydro*, *Aether Pods*, *Kuroha Matcha*, *Veloce E-Bike*) or clean-slate custom products.
- **Custom Campaign Launcher**: Input any arbitrary product name, story, and tone to synthesize tailored assets end-to-end.

### 3. Multi-Format Visuals & Media
- **Dynamic Photography**: Auto-categorization across tech/SaaS, hardware, mobility, beverages, and cosmetics.
- **Aspect Switcher**: Instant live switching between **1:1 Square**, **9:16 Story**, and **16:9 Wide** formats.
- **Instant Downloads**: Dedicated `Save Image` and `Download MP4` actions right next to creative previews.
- **1-Click Color Palette**: 5-swatch extracted palette with one-tap hex code clipboard copy.

### 4. Automated 5-Stage Video Pipeline & 3D Stickman Studio
- **1-Click Multi-Format Batch Engine (`/api/campaigns/{id}/video-pipeline`):** Produces **YouTube + Shorts Duo (`16:9` + `9:16`)**, **A/B 3-Cut Suite**, or single masters in parallel from a single brief.
- **Fast 720p HD MP4 Exports:** Landscape cuts export at 1280×720 and Shorts at 720×1280, with 24fps motion and CRF 18 H.264 encoding. Frames use a 75% working raster by default to reduce render time; set `VIDEO_RENDER_SCALE=1` for native-raster rendering.
- **Three.js 3D World + 2-Bone IK Stickman Presenter:** Continuous GPU stage + articulated Stickman host (`maya`, `leo`, `aria`, `pixel`) synchronized to Web Audio lip-sync visemes and local `.webm` capture.
- **Single-Pass Local Audio + QA:** Warms the bundled female Piper voice, soundtrack, and Foley once per batch; it falls back to local OS speech without waiting on a network TTS request. MP4 container and stream checks run locally with FFprobe.

```mermaid
sequenceDiagram
    autonumber
    actor User as Creator (Video Studio)
    participant API as FastAPI /video-pipeline
    participant Dir as Stage 1 Director (Lyzr+Finch)
    participant Aud as Stage 2 Audio Cache (AdaL)
    participant Enc as Stage 3 Parallel FFmpeg
    participant QA as Stage 4 Local FFprobe QA
    participant Room as Stage 5 BAND Room & Store

    User->>API: POST /api/campaigns/{id}/video-pipeline (preset)
    API->>Dir: Select shot styles, voice, avatar & script
    Dir-->>Room: Emit video_pipeline_stage (completed)
    API->>Aud: Warm shared voiceover + soundtrack + Foley cache
    API->>Enc: Fan out 16:9, 9:16 & A/B variant cuts via Semaphore
    Enc->>QA: Inspect MP4 ftyp header, byte size & audio streams
    QA->>Room: Record local MP4 QA + AdaL span + append assets
    Room-->>User: Stream WebSocket cuts directly into MP4 Player
```

### 5. High-Converting Copy Decks
- Dedicated copy cards for **Instagram** (captions + hashtags) and **LinkedIn** (founder thought leadership).
- One-click `Copy to Clipboard` actions with toast feedback.

### 6. Publish & Push to Meta Ads
- Connect LinkedIn and Meta OAuth accounts with one-time state validation; show live or sandbox readiness without returning access tokens.
- Select LinkedIn posts, Instagram Business media, or a Meta Ads copy/creative variant. The panel includes daily budget, objective, CTA, destination, page, and account inputs.
- A server-side approval gate protects live publishing. Meta Campaign, Ad Set, and Ad objects are all created as `PAUSED` drafts.
- Missing OAuth credentials or connected accounts produce clearly labeled sandbox receipts, and each result is emitted into the campaign's BAND/WebSocket room.
- OAuth tokens are held in process memory and require reconnection after an orchestrator restart. Production multi-instance deployments can replace the connection vault with an encrypted secret-store implementation.

---

## 🛠️ Tech Stack, Storage & Repository Structure

```
Agent-Pixelate/
├── shared/schemas.py                  # Strict Pydantic v2 contracts across Orchestrator, Agents & BAND WS
├── orchestrator/                      # FastAPI async backend (Python 3.11/3.12)
│   ├── main.py                        # REST endpoints, WebSockets, static bundle mount & X-Correlation-ID middleware
│   ├── publishers.py                  # OAuth state, masked integration status & organic/paused publishing
│   ├── workflow.py                    # Multi-agent coordinator (@orchestrator, @visual, @copy, @critic)
│   ├── band_client.py                 # BAND room lifecycle, @mention router & async local fallback bus
│   ├── band_control_plane.py          # Dual-scope PolicyEngine, FocusProjector, LoopGuard & SHA-256 AuditLedger
│   ├── video_pipeline.py              # 5-stage automated video workflow (Director -> Audio -> Parallel MP4 -> QA -> Publish)
│   ├── video_renderer.py              # Pillow/FFmpeg engine, 2-bone IK Stickman overlays & circuit-broken TTS fallback
│   ├── agent37_client.py              # Dual-plane gVisor sandbox client & persistent /data/campaigns volume jobs
│   └── storage.py                     # Per-campaign asyncio-locked atomic JSON state & media store
├── agents/                            # Specialized multi-agent & AI sponsor adapters
│   ├── adal_harness.py                # AdalFlow Component runtime, BM25Retriever RAG, Optimizer & trace exporter
│   ├── lyzr_harness.py                # Lyzr Studio v3 & SDK pre-launch Creative IQ + ranked copy variants
│   ├── skill_loader.py                # Finch progressive-disclosure SKILL.md parser & trigger telemetry
│   └── skills/                        # 11 modular *.SKILL.md domain playbooks
└── frontend/                          # Next.js 14.2 App Router + React 18 + Three.js + Zustand 5
    └── src/                           # Studio components, ThreeWorldStage/stickmanExplainer, client & Vitest suites
```

- **State Persistence & Vector/Lexical Retrieval:** Campaign snapshots (`state.json`), BAND memories, and media assets persist atomically via `CampaignStore` on the mounted `/data/campaigns` volume, while `AdalBrandRAGRetriever` performs BM25 retrieval over shared guardrails before `@copy_pixelate` synthesis.

```
┌─────────────────────────────────────────────────────────────┐
│                          FRONTEND                           │
│  Next.js 14.2 (App Router) · React 18 · TypeScript 5.7      │
│  Tailwind CSS 3.4 · Framer Motion · Three.js · Zustand 5    │
│  Lucide Icons · JSZip · Strict tsc · ESLint · Vitest        │
└──────────────────────────────┬──────────────────────────────┘
                               │ HTTP / WebSocket (WS)
┌──────────────────────────────▼──────────────────────────────┐
│                     BACKEND ORCHESTRATOR                    │
│  FastAPI · Uvicorn · Python 3.11/3.12 · Pydantic v2         │
│  BAND Control Plane · AdaL RAG · Finch · Lyzr · Agent37     │
│  Pillow · ffmpeg · Circuit-Broken TTS · JSON Trace Logger   │
└─────────────────────────────────────────────────────────────┘
```

---

## 🚀 Quickstart

### Option 1: Docker Compose (Recommended)

Run the full unified stack with a single command:

```bash
# 1. Clone repository
git clone https://github.com/skandakn/Agent-Pixelate.git
cd Agent-Pixelate

# 2. Copy environment template
cp .env.example .env

# 3. Launch stack with Docker Compose
docker compose up --build
```

- **Frontend Studio:** `http://localhost:3000`
- **FastAPI API & Docs:** `http://localhost:8000/docs`
- **Live Health Check:** `http://localhost:8000/health`

---

### Option 2: Local Development Setup

#### Prerequisites
- **Node.js** >= 18.x
- **Python** >= 3.11
- **uv** (recommended) or `pip`

#### Terminal 1: Backend Orchestrator
```bash
# From repository root
uv pip install -r orchestrator/requirements.txt
uv pip install -r agents/requirements.txt

# Start FastAPI server on port 8000
python -m uvicorn orchestrator.main:app --reload --port 8000
```

#### Terminal 2: Frontend Campaign Studio
```bash
cd frontend

# Install dependencies
npm install --legacy-peer-deps

# Start Next.js development server
npm run dev -- -p 3000
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🧪 Verification & Test Suites

The codebase is fortified with comprehensive automated test suites across both backend and frontend:

### Backend Tests (37/37 Passing)
```bash
# Run complete pytest suite with coverage from repository root
python -m pytest orchestrator/tests agents/tests --cov=orchestrator --cov=agents --cov=shared -v --tb=short
```
- `test_orchestrator.py`: Strict schema validation, end-to-end fallback pipeline, neural TTS voiceover, 5-sponsor REST APIs (`/health`, `/api/finch/skills`, `/api/agent37/status`, `/api/campaigns/{id}/lyzr/intel`, `/api/campaigns/{id}/adal/traces`).
- `test_band_collaboration.py`: BAND control plane, focus windows, critic audits, `/api/band/governance-report`, and cross-session memory federation.
- `test_agent37_client.py`: Agent37 `/v1/instances` Control-Plane + `X-Agent37-Key` Instance-Plane job execution and volume logs.
- `test_security_and_logging.py`: Credential masking, SecretManager provider fallback, `X-Correlation-ID` structured JSON logging, and security audit API.
- `test_video_renderer.py`: Kinetic video generation, 2-bone IK Stickman presenter overlays, `edge-tts` voiceover, and FFmpeg sidechain-ducked MP4 export.
- `test_video_pipeline.py`: 5-stage automated video pipeline presets (`social_duo`, `ab_suite`, `youtube_master`, `shorts_vertical`), MP4 container QA auditing, and API persistence.
- `test_agents.py` & `test_lyzr_harness.py`: AdaL `BM25Retriever` RAG, `Parameter` prompt optimizer, `adalflow.tracing`, Finch `*.SKILL.md` modules, and Lyzr Studio v3 inference.

### Frontend Tests (57/57 Passing across 13 Suites) & Strict Typecheck
```bash
cd frontend
npm run verify   # Runs next lint, tsc --noEmit, vitest run & next build
```
- `adPosterRenderer.test.ts`, `productImagery.test.ts` & `CopyDeckCard.test.tsx`: Poster themes, word-boundary product category matching, social channel tabs, and Meta preview synthesis.
- `campaignClient.test.ts` & `useCampaignStore.test.ts`: REST/WebSocket recovery adapters, Zustand state transitions, 5-sponsor telemetry, and automated video pipeline state.
- `BandCollaborationRoom.test.tsx` & `SponsorStackIntelPanel.test.tsx`: Room `@mention` / Memory / Focus / Control tabs and 5-sponsor intelligence dashboard.
- `VideoStudioPlayer.test.tsx`, `stickmanExplainer.test.ts` & `characterAnimation.test.ts`: 5-stage pipeline UI, 2-bone IK solver, Three.js 3D world stage, and neural TTS controls.
- `OnboardingQuestionnaire.test.tsx`, `useOnboardingPreferences.test.ts` & `ThreeDLandingGate.test.ts`: Interactive MCQ onboarding and 3D guest preview access.

### Production Static Build
```bash
cd frontend
npm run build
```
- Verified with zero TypeScript errors (`tsc --noEmit`), zero ESLint warnings, and clean Next.js static export (`5/5` pages).

---

## 🔒 Security & Best Practices

- **Zero Hardcoded Secrets**: All keys (`GEMINI_API_KEY`, `BAND_API_KEY`, `AGENT37_API_KEY`, `LYZR_API_KEY`, `ADAL_API_KEY`, `FINCH_API_KEY`, `CLERK_SECRET_KEY`) are dynamically resolved from environment variables or secure secret vaults via `SecretManager`.
- **Publish OAuth Secrets**: Configure `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, `LINKEDIN_API_VERSION`, `META_CLIENT_ID`, `META_CLIENT_SECRET`, and `META_GRAPH_API_VERSION` in the backend environment only. The LinkedIn member URN is loaded from the OAuth profile response.
- **Automated Credential Masking**: Sensitive tokens are sanitized in all structured JSON logs (`X-Correlation-ID` middleware) and reported masked via `/api/security/audit`.
- **Defensive Error Boundaries**: Next.js `error.tsx` route boundaries protect `/` and `/onboarding`, paired with `WorkspaceErrorBoundary` inside `CampaignWorkspace`.
- **CORS & WebSocket Guardrails**: Strict origin validation and keep-alive ping/pong frames on all streaming channels.

---

## 👥 Contributors & Acknowledgements

- **Author**: [@skandakn](https://github.com/skandakn)
- Built for the **Autonomous Multi-Agent AI Hackathon**.
- Special thanks to **BAND** (`band.ai`), **Google DeepMind / Gemini**, and **AdalFlow** for multi-agent primitives.

---

<div align="center">

**Agent Pixelate** — Autonomous Creative Direction for the Modern Web.  
[Launch Live App](https://agent-pixelate.onrender.com) · [Report Bug](https://github.com/skandakn/Agent-Pixelate/issues) · [License (MIT)](LICENSE)

</div>
