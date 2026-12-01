---
name: brand-qa-critic-governance
version: "1.0.0"
displayName: "Brand QA Critic & BAND Dual-Scope Governance"
description: >-
  Encodes WCAG 2.1 palette contrast thresholds, asset-to-copy visual pairing,
  anti-cliche copy compliance, and BAND Dual-Scope human/me vs agent/runtime
  policy verification rules for @critic_pixelate.
author: "Agent Pixelate Team"
license: "MIT"
category: "governance-quality-assurance"
provider: "finchtech.ai"
compatibility:
  - band-control-plane
  - adal-agent-harness
  - finch-agent-cli
  - agent-pixelate
triggers:
  - wcag_contrast_audit
  - brand_guardrail_verification
  - loop_guard_policy_check
inputs:
  - color_palette
  - platform_copies
  - pinned_band_memories
outputs:
  - critic_scorecard
  - audit_chain_entry
  - recommended_mention
metadata:
  access: public
  pricing: free
  schema_standard: "finch-skill-v1"
---

# Brand QA Critic & Governance Skill (`brand_qa_critic_governance`)

## Purpose
Ensure independent Builder-vs-Judge separation via `@critic_pixelate` inside the BAND Control Plane before a campaign kit ships to production export.

## 1. Five Automated Audit Gates
1. **WCAG 2.1 Palette Contrast (`>= 4.5:1`):** Compute relative luminance ratio across hero text and background tokens.
2. **Visual System Completeness:** Verify 5 validated `#RRGGBB` hex tokens paired with multi-aspect creative renders.
3. **Conversion Craft & Anti-Slop Scan:** Zero banned AI clichés (`game-changer`, `elevate your game`, `delve into`, `seamless ecosystem`).
4. **Asset-to-Copy Pairing:** Every `PlatformCopy` block explicitly references a rendered `linked_asset_id`.
5. **Pinned BAND Guardrail Enforcement:** Verify negative and stylistic constraints pinned in BAND Room Memory.

## 2. Dual-Scope Authority Separation
Autonomous agents operate strictly inside `agent_runtime_api` and receive `HTTP 403` on Human `/me` operations (`approve_handoff`, `promote_brand_memory`, `update_governance`).
