---
name: audience-persona-builder
version: "1.0.0"
displayName: "Audience Persona & Scroll-Trigger Architect"
description: >-
  Distills brief demographics into actionable buyer psychographics, acute daily
  friction points, channel attention windows, and objection-handling copy hooks
  for @visual_pixelate, @copy_pixelate, and Lyzr market intelligence.
author: "Agent Pixelate Team"
license: "MIT"
category: "marketing-audience-strategy"
provider: "finchtech.ai"
compatibility:
  - adal-agent-harness
  - adalflow
  - lyzr-campaign-analyst
  - finch-agent-cli
  - agent-pixelate
triggers:
  - audience_segmentation
  - persona_pain_mapping
  - scroll_trigger_design
inputs:
  - target_audience
  - product_description
  - campaign_goal
  - platforms
outputs:
  - primary_persona_profile
  - friction_to_proof_map
  - channel_hook_angles
metadata:
  access: public
  pricing: free
  schema_standard: "finch-skill-v1"
---

# Audience Persona Builder Skill (`audience_persona_builder`)

## Purpose
Prevent generic one-size-fits-all ad messaging by grounding visual cues and direct-response copy in concrete buyer routines, objections, and proof expectations.

## 1. Psychographic Extraction Matrix
For any `target_audience` string, identify:
1. **Primary Environment:** Where and when they encounter the ad (late-night desk build, morning commute, studio review).
2. **Sharpest Daily Friction:** The concrete inefficiency or annoyance the product eliminates without vague buzzwords.
3. **Skepticism Filter:** What claim they will immediately ignore unless backed by material, sensory, or numeric proof.

## 2. Channel Attention Mapping
- **Instagram (`4:5` / `1:1`):** Stops scroll in 0.4s via tactile contrast and an opening hook strictly `<= 125` characters.
- **LinkedIn (`16:9`):** Rewards operator candor, design rationale, and quantified workflow outcomes in the first two lines.
- **Meta Paid Ads:** Pairs visual proof with immediate PAS agitation and 2-4 word zero-friction CTAs.
