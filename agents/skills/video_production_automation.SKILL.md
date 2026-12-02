---
name: video_production_automation
version: "1.0.0"
displayName: "Automated Multi-Stage Video Production Pipeline"
description: Orchestrates an end-to-end 5-stage automated video workflow — brand-aware Director planning, single-pass shared TTS/Foley mastering, parallel multi-ratio H.264 rendering (16:9 + 9:16 + A/B variants), Agent37 sandbox QA verification, and live BAND asset publishing.
author: "Agent Pixelate Team"
license: "MIT"
category: "video-automation-pipeline"
provider: "finchtech.ai"
owner: "@visual_pixelate"
compatibility:
  - ffmpeg-renderer
  - band-protocol
  - adalflow-tracing
  - agent37-sandbox
  - lyzr-studio
triggers:
  - auto_video_pipeline
  - multi_format_video
  - ab_video_suite
  - render_video_batch
inputs:
  - brand_tone
  - product_description
  - target_audience
  - pipeline_preset
  - voiceover_script
outputs:
  - director_choreography_plan
  - mastered_audio_assets
  - multi_format_mp4_cuts
  - agent37_qa_audit
metadata:
  access: public
  pricing: free
  schema_standard: "finch-skill-v1"
---

# Automated Video Production Pipeline Skill

## Pipeline Stages (5-Stage Automated Architecture)
1. **Stage 1 — Director AI Choreography (`director_plan`):**
   - Inspects brand tone (`Bold`, `Minimalist`, `Luxury`, `Playful`), category, and Lyzr Creative IQ positioning to select optimal shot style (`obsidian_cinema`, `cyberpunk_neon`, `luxury_editorial`, `titanium_minimal`, `vox_collage`), matching voice persona (`auto`/`zira`/`david`/`aria`), and Stickman host archetype (`maya`/`leo`/`aria`/`pixel`).
2. **Stage 2 — Single-Pass Audio & Foley Mastering (`audio_mastering`):**
   - Synthesizes voiceover and procedural soundtrack/Foley SFX once per batch into shared memory caches (`_VOICEOVER_CACHE`, `_SOUNDTRACK_CACHE`) with circuit-broken Edge-TTS timeout + local Windows SAPI/formant fallback so parallel cuts incur zero duplicate TTS delay.
3. **Stage 3 — Parallel Multi-Format Rendering (`parallel_render`):**
   - Renders campaign-matched MP4s concurrently (bounded by worker semaphore): `social_duo` (`16:9` Cinema + `9:16` Shorts), `ab_suite` (`16:9` + `9:16` + stylistic A/B variant), or single-format masters.
4. **Stage 4 — Agent37 Sandbox & Stream QA (`agent37_qa`):**
   - Validates file existence, byte threshold (`>= 8 KB`), MP4 `ftyp` header integrity, and audio/video stream presence (`ffprobe` when available), posting an audited `Agent37JobResult`.
5. **Stage 5 — Atomic Publish & BAND Telemetry (`publish_assets`):**
   - Atomically appends verified MP4 assets into `CampaignStore`, records AdaL tracing spans, and broadcasts `video_pipeline_stage` + `asset_generated` WebSocket events.
