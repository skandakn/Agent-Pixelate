---
name: lyzr-market-intelligence
version: "1.0.0"
displayName: "Lyzr Pre-Launch Creative IQ & Competitor Intelligence"
description: >-
  Directs Lyzr Studio v3 agents to forecast Creative IQ scores, surface category
  competitor positioning gaps, and rank A/B copy variants by predicted CTR lift
  before final copy synthesis.
author: "Agent Pixelate Team"
license: "MIT"
category: "marketing-intelligence"
provider: "finchtech.ai"
compatibility:
  - lyzr-python-sdk
  - adal-agent-harness
  - band-shared-memory
  - finch-agent-cli
triggers:
  - pre_launch_scoring
  - competitor_gap_analysis
  - ab_variant_ranking
inputs:
  - campaign_brief
  - visual_brief_markdown
  - target_audience
outputs:
  - creative_iq_score
  - ctr_likelihood
  - competitor_archetypes
  - ranked_copy_variants
metadata:
  access: public
  pricing: free
  schema_standard: "finch-skill-v1"
---

# Lyzr Market Intelligence Skill (`lyzr_market_intelligence`)

## Purpose
Bridge `LyzrCampaignAnalyst` (`lyzr.ai` v3 inference API) with `@copy_pixelate` and BAND Room Memory so every generated campaign benefits from pre-launch scoring and competitive positioning.

## 1. Three-Pillar Pre-Launch Audit
1. **Creative IQ (0-100):** Evaluates hook urgency, sensory specificity, CTA clarity, and channel alignment.
2. **Competitor Gap Radar:** Contrasts the product against commodity discount incumbents and spec-heavy competitors to highlight whitespace.
3. **Ranked Copy Lift Variants:** Produces 3 scored tone variants (`aspirational`, `performance`, `social-proof`) and selects `best_variant_id`.

## 2. BAND Memory Injection Protocol
Persist synthesized market insights under BAND memory key `lyzr_market_intel` so `@copy_pixelate` injects top-ranked hook angles directly into Instagram, LinkedIn, and Paid Ad decks.
