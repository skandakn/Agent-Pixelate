<div align="center">

<br />

# ⚡ AGENT PIXELATE
### Autonomous Multi-Agent AI Marketing & Creative Studio

**One product brief → Complete commercial visuals, platform copy decks, narrated HD video cuts & 1-click multi-channel publishing.**  
Orchestrated by the **BAND Control Plane**, **Google Gemini**, **Open-Source FLUX & Piper VITS Neural Audio**, **Next.js 14 PWA**, and **FastAPI**.

<br />

[![Live Website](https://img.shields.io/badge/🌐_Live_App-agent--pixelate.onrender.com-10B981?style=for-the-badge&logo=render&logoColor=white)](https://agent-pixelate.onrender.com)
[![CI/CD](https://img.shields.io/github/actions/workflow/status/skandakn/Agent-Pixelate/ci.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white&label=CI%2FCD)](https://github.com/skandakn/Agent-Pixelate/actions)
[![Tests](https://img.shields.io/badge/Tests-140%2F140%20Passing-059669?style=for-the-badge&logo=pytest&logoColor=white)](https://github.com/skandakn/Agent-Pixelate)
[![PWA Ready](https://img.shields.io/badge/PWA-Mobile%20%26%20Desktop-6366F1?style=for-the-badge&logo=pwa&logoColor=white)](https://agent-pixelate.onrender.com)
[![Next.js](https://img.shields.io/badge/Frontend-Next.js%2014.2-09090B?style=for-the-badge&logo=next.js&logoColor=white)](https://github.com/skandakn/Agent-Pixelate)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI%20%2B%20Python%203.11-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://github.com/skandakn/Agent-Pixelate)
[![License](https://img.shields.io/badge/License-MIT-3B82F6?style=for-the-badge)](LICENSE)

<br />

[🚀 Launch Live Studio](https://agent-pixelate.onrender.com) · [🏛️ Architecture](#-multi-agent-architecture) · [✨ Capabilities](#-key-capabilities) · [📦 Quickstart](#-quickstart) · [🧪 Test Suites](#-verification--test-suites)

</div>

---

> [!TIP]
> **Try the Live Progressive Web App (Mobile & Desktop):**  
> Open **[agent-pixelate.onrender.com](https://agent-pixelate.onrender.com)** to generate custom campaigns, audition soft female neural voiceovers in **Video Studio**, render multi-aspect HD `.mp4` spots, or install **Pixelate** straight to your home screen.  
> Need guided recommendations first? Visit `/onboarding` for the interactive 6-step campaign planner.

---

## 🌟 Why Agent Pixelate?

Small teams and solo founders usually have to stitch together **5–6 disconnected tools** (or pay a boutique agency thousands of dollars a month) just to ship one cohesive product launch.

**Agent Pixelate** unifies an entire autonomous creative team inside a single **BAND Shared Collaboration Room**—where specialized agents collaborate in real time via structured `@mentions` while **you stay in control as the Creative Director**:

| Output | What Gets Generated Automatically |
| :--- | :--- |
| **🎨 Visual Showcase** | Bespoke product visuals (`Gemini Imagen` → open-source `Pollinations FLUX` fallback across any product category) + 5-hex palette + 4 ad poster themes (`Billboard`, `Swiss`, `Luxury`, `Cyber`) across `4:5`, `1:1`, `9:16`, and `16:9`. |
| **🎬 Video Studio & 5-Stage Pipeline** | Parallel `16:9` + `9:16` MP4 cuts (`H.264` + `44.1 kHz` ducked stereo audio) with a Three.js 3D stage, 2-bone IK Stickman presenter, and 8 **soft human female neural voices** (`Edge-TTS` + pre-baked self-hosted `Piper VITS`). |
| **✍️ Multi-Channel Copy Decks** | Conversion headlines, body copy, CTAs, and hashtags tailored for **Instagram**, **LinkedIn**, and **Meta Ads**—passed through AdaL BM25 RAG & Anti-Slop Humanizer. |
| **🚀 Publish & Ads Connector** | OAuth Connect / Reconnect / **Disconnect** for **LinkedIn**, **Instagram Business**, **Meta Ads** (`PAUSED` draft creation), and **YouTube**—with sandbox simulation when offline. |
| **📦 1-Click Export Kit** | Single downloadable `.zip` containing high-res images, MP4 reels, Markdown copy decks, and JSON campaign telemetry. |

---

## 🏛️ Multi-Agent Architecture

Agent Pixelate integrates **5 sponsor platforms** end-to-end across `@mention` routing, Per-Agent Focus isolation, RAG prompt optimization, market intelligence, and `gVisor` sandboxed media QA:

| Sponsor / Layer | Role in Agent Pixelate | Core Modules & Endpoints |
| :--- | :--- | :--- |
| **BAND (`band.ai`)** | Task-scoped Band Room routing (`@orchestrator`, `@visual_pixelate`, `@copy_pixelate`, `@critic_pixelate`), Per-Agent Focus windowing, Loop Guard, Cross-Session Brand Memory Vault & SHA-256 audit chain. | [`orchestrator/band_client.py`](orchestrator/band_client.py), [`orchestrator/band_control_plane.py`](orchestrator/band_control_plane.py), `/api/band/governance-report` |
| **AdaL (`adalagent.ai`)** | `adalflow.Component` agents, `Generator` + `DataClassParser`, `BM25Retriever` brand RAG, `Parameter` prompt optimizer & execution span telemetry. | [`agents/adal_harness.py`](agents/adal_harness.py), [`agents/contracts.py`](agents/contracts.py), `/api/campaigns/{id}/adal/traces` |
| **Finch (`finchtech.ai`)** | 11 progressive-disclosure `*.SKILL.md` domain playbooks loaded dynamically as agent tools with trigger routing telemetry. | [`agents/skill_loader.py`](agents/skill_loader.py), [`agents/skills/`](agents/skills), `/api/finch/skills` |
| **Lyzr (`lyzr.ai`)** | Studio v3 market intelligence & pre-launch scoring: Creative IQ, CTR likelihood, competitor gaps, and ranked copy lift variants. | [`agents/lyzr_harness.py`](agents/lyzr_harness.py), `/api/campaigns/{id}/lyzr/intel`, `/api/campaigns/{id}/lyzr/analyze` |
| **Agent37 (`agent37.com`)** | `gVisor`-isolated cloud sandbox client (`api.agent37.com/v1` + `/data/campaigns` volume) for isolated MP4 container QA & burst compute. | [`orchestrator/agent37_client.py`](orchestrator/agent37_client.py), [`agent37.yaml`](agent37.yaml), `/api/agent37/status` |

### Agent Coordination Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Director as Creative Director (PWA UI)
    participant Orch as @orchestrator_pixelate
    participant Room as BAND Shared Room & Memory
    participant Visual as @visual_pixelate (AdaL + Finch)
    participant Img as Gemini / Pollinations FLUX
    participant Copy as @copy_pixelate (AdaL RAG + Finch)
    participant Lyzr as Lyzr + @critic_pixelate

    Director->>Orch: Launch Campaign Brief (POST /api/campaigns/generate)
    Orch->>Room: Initialize Room & hydrate Cross-Session Brand Vault
    Orch->>Visual: @mention @visual_pixelate with Per-Agent Focus window
    Visual->>Img: Generate 5-hex palette + custom product imagery (Gemini → FLUX)
    Visual->>Room: Persist visual assets & pin creative brief
    Visual->>Copy: Structured @mention @copy_pixelate handoff
    Copy->>Room: Hydrate Visual Memory + AdaL BM25 RAG guardrails
    Copy->>Lyzr: Score Creative IQ + Brand QA + Humanizer pass
    Lyzr-->>Room: Emit Audit Chain & Critic Score
    Room-->>Director: Stream live WebSocket / SSE updates into Studio UI
```

### Video Studio & 5-Stage Pipeline (`POST /api/campaigns/{id}/video-pipeline`)

```mermaid
sequenceDiagram
    autonumber
    actor Director as Creative Director
    participant API as FastAPI /video-pipeline
    participant Dir as Stage 1 · Director (Finch + Lyzr)
    participant TTS as Stage 2 · Neural Audio (Edge-TTS → Piper VITS)
    participant Pool as Stage 3 · Parallel FFmpeg Pool
    participant QA as Stage 4 · Sandbox & FFprobe QA
    participant Room as Stage 5 · BAND Storefront

    Director->>API: Trigger Batch (youtube_master / shorts_vertical / social_duo / ab_suite)
    API->>Dir: Match brand tone → shot styles, 4-beat script & host avatar
    API->>TTS: Warm soft female neural voiceover + ducked stereo soundtrack
    API->>Pool: Render 16:9 & 9:16 H.264 MP4 cuts concurrently
    API->>QA: Validate ISO BMFF ftyp signature, byte size & 44.1kHz stereo audio
    API-->>Director: Persist assets & stream cuts directly into Video Studio
```

### Multi-Channel Publishing Flow (`POST /api/campaigns/{id}/publish`)

```mermaid
sequenceDiagram
    autonumber
    actor Director as Creative Director
    participant UI as Publish Panel (Zustand)
    participant API as FastAPI Publish API
    participant Vault as In-Memory Connection Vault
    participant Social as LinkedIn / Instagram / Meta Ads / YouTube

    Director->>UI: Click Connect (or Disconnect) on channel card
    UI->>API: GET /api/integrations/{provider}/authorize
    Social-->>API: OAuth callback with verified CSRF state
    API->>Vault: Store token server-side (masked status returned to UI)
    Director->>UI: Click Publish Now / Push to Meta Ads
    UI->>API: POST /api/campaigns/{id}/publish + X-Correlation-ID
    alt Channel connected
        API->>Social: Publish organic post or create PAUSED Meta campaign draft
    else Sandbox mode
        API-->>UI: Simulated sandbox receipt with preview metadata
    end
```

---

## ✨ Key Capabilities

- **📱 Installable Progressive Web App (PWA):** Includes [`manifest.webmanifest`](frontend/public/manifest.webmanifest), offline-resilient [`sw.js`](frontend/public/sw.js), home-screen icons, safe-area viewport framing, and mobile-first touch controls.
- **🎙️ Soft Human-Like Female Neural Voiceovers:** Combines **Microsoft Edge-TTS** (`AvaMultilingual`, `Michelle`, `EmmaMultilingual`, `Sonia`, `Jenny`, `Aria`, `Clara`) with **pre-baked self-hosted Piper VITS (`en_US-hfc_female-medium`)** so cloud deployments never drop to robotic `espeak-ng` speech.
- **🖼️ Any-Product AI Imagery:** Dedicated product classifiers (`lighting_lamp`, `wearable_tech`, `skincare_beauty`, `audio_earbuds`, `footwear_apparel`, `coffee_beverage`, `saas_software`, `fintech_finance`, etc.) paired with **Gemini Native Image Generation** and **open-source Pollinations FLUX** so arbitrary custom briefs always match the real product.
- **🎭 3D WebGL Neural Mesh & Stickman Presenter:** Interactive **Three.js** neural mesh landing experience plus a 60fps Three.js stage and 2-bone IK Stickman presenter synchronized to Web Audio lip-sync visemes.
- **🔁 Human-in-the-Loop Control & Resilient Sync:** Chat directly in the **BAND Collaboration Room**, pin long-term memories to the Brand Vault, trigger targeted visual/copy revisions, and auto-recover from transient network `429`/`503` spikes without losing live session state.

---

## 🛠️ Repository Structure

<details>
<summary><strong>Click to expand full architecture tree</strong></summary>

```text
Agent-Pixelate/
├── shared/schemas.py                  # Strict Pydantic v2 contracts across UI, Backend & BAND
├── orchestrator/                      # FastAPI async backend (Python 3.11)
│   ├── main.py                        # REST routes, WebSockets, static PWA mount & startup warmup
│   ├── workflow.py                    # @orchestrator, @visual, @copy, Gemini & Pollinations FLUX
│   ├── publishers.py                  # OAuth Connect/Disconnect vault & LinkedIn/Meta/YouTube publishing
│   ├── band_client.py                 # BAND room lifecycle & @mention routing
│   ├── band_control_plane.py          # PolicyEngine, FocusProjector, LoopGuard & AuditLedger
│   ├── video_pipeline.py              # 5-stage parallel multi-format video pipeline
│   ├── video_renderer.py              # FFmpeg H.264 renderer, Stickman overlays & Edge-TTS / Piper VITS
│   ├── agent37_client.py              # Agent37 gVisor sandbox client & persistent volume jobs
│   └── storage.py                     # Per-campaign atomic JSON & media asset store
├── agents/                            # AI sponsor harnesses & skill modules
│   ├── adal_harness.py                # AdalFlow components, BM25 RAG & prompt trace exporter
│   ├── lyzr_harness.py                # Lyzr Studio v3 Creative IQ & competitor gap analysis
│   ├── skill_loader.py                # Progressive-disclosure *.SKILL.md parser (11 skills)
│   └── skills/                        # Domain playbooks (visual, copy, anti-slop, video, QA)
├── docs/                              # Architecture diagrams & presentation PDFs
└── frontend/                          # Next.js 14.2 App Router + React 18 + TypeScript + Zustand 5
    ├── public/                        # PWA manifest, service worker, icons & 44.1kHz demo MP4s
    └── src/                           # Components, 3D ThreeWorldStage, adPosterRenderer & Vitest suites
```

</details>

---

## 📦 Quickstart

### Option 1: Docker Compose (Recommended)

```bash
git clone https://github.com/skandakn/Agent-Pixelate.git
cd Agent-Pixelate
cp .env.example .env
docker compose up --build
```

- **Studio PWA:** `http://localhost:8000` (or `:3000` in separate dev mode)
- **FastAPI Docs:** `http://localhost:8000/docs`
- **Health Check:** `http://localhost:8000/health` (fast liveness probe)
- **Provider Diagnostics:** `http://localhost:8000/health/diagnostics` (detailed checks)

### Option 2: Local Development (`uv` + `npm`)

<details>
<summary><strong>Click to expand two-terminal local setup</strong></summary>

**Terminal 1 — Backend Orchestrator (`:8000`)**
```bash
uv pip install -r orchestrator/requirements.txt
uv pip install -r agents/requirements.txt
python -m uvicorn orchestrator.main:app --reload --port 8000
```

**Terminal 2 — Next.js Frontend (`:3000`)**
```bash
cd frontend
npm install --legacy-peer-deps
npm run dev -- -p 3000
```

</details>

---

## 🧪 Verification & Test Suites

All checks run cleanly across backend and frontend:

| Suite | Command | Latest Verified Result |
| :--- | :--- | :--- |
| **Backend (`pytest`)** | `python -m pytest -q` | **53 passed** (`orchestrator/tests` & `agents/tests`) |
| **Frontend (`vitest`)** | `cd frontend && npm test` | **87 passed** across **19 test files** |
| **TypeScript Check** | `cd frontend && npm run typecheck` | **0 errors** (`tsc --noEmit`) |
| **Production Export** | `cd frontend && npm run build` | **5/5 static pages** (`/` & `/onboarding`) |

---

## 🔒 Security & Engineering Standards

- **Zero Hardcoded Secrets:** All credentials (`GEMINI_API_KEY`, `BAND_API_KEY`, `AGENT37_API_KEY`, `LYZR_API_KEY`, `CLERK_SECRET_KEY`, OAuth client secrets) resolve dynamically through `SecretManager` (`orchestrator/security.py`).
- **Automated Log Sanitization & Correlation:** Structured JSON logging attaches `X-Correlation-ID` headers while masking sensitive tokens across `/api/security/audit` and traces.
- **Resilient Client State & Boundaries:** Shared state is centralized in Zustand (`useCampaignStore.ts`), routes are guarded by Next.js `error.tsx` boundaries, and transient `HTTP 429`/`503` responses retry automatically with backoff.

---

<div align="center">

Built by [@skandakn](https://github.com/skandakn)  
**[Launch Live PWA](https://agent-pixelate.onrender.com)** · **[Report an Issue](https://github.com/skandakn/Agent-Pixelate/issues)** · **[MIT License](LICENSE)**

</div>
