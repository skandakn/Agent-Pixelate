---
name: anti-slop-humanizer
version: "1.1.0"
displayName: "Anti-Slop Humanizer & Direct-Response Filter"
description: Eliminates 26+ AI writing giveaways, enforces scored hook formulas, validates 125-char Instagram above-the-fold hooks, and computes a 0-100 humanizer quality score (distilled from blader/humanizer, coreyhaines31/marketingskills, pbakaus/impeccable, and Jakeschincariol platform skills).
author: "Agent Pixelate Team"
license: "MIT"
category: "marketing-copy-quality"
provider: "finchtech.ai"
compatibility:
  - adal-agent-harness
  - adalflow
  - finch-agent-cli
  - agent-pixelate
triggers:
  - copy_humanization
  - anti_slop_filter
  - hook_formula_validation
inputs:
  - draft_copy
  - hook_line
  - cta_label
outputs:
  - cleaned_copy
  - human_quality_score
  - detected_slop_phrases
metadata:
  access: public
  pricing: free
  schema_standard: "finch-skill-v1"
---

# Anti-Slop Humanizer & Direct-Response Copy Skill

## Purpose
Replace generic LLM filler with crisp, grounded, human-sounding advertising copy tailored to product reality and platform scroll behavior.

## Banned AI Slop Patterns (26-Point Filter)
Reject or deterministically rewrite these signatures whenever present:
1. Contrastive crutch frames: `"not just X, it's Y"`, `"it's not about X, it's about Y"`
2. Artificial mic-drop endings: `"let that sink in"`, `"full stop"`
3. Empty profundity: `"at its core"`, `"in essence"`, `"when all is said and done"`
4. Inflated ad clichés: `"elevate your game"`, `"game-changer"`, `"unleash the power"`, `"revolutionary synergy"`, `"redefine the future"`, `"unlock your potential"`, `"take X to the next level"`, `"crafted to perfection"`
5. Robotic filler transitions: `"in today's fast-paced world"`, `"it's worth noting"`, `"moreover,"`, `"furthermore,"`, `"delve into"`
6. Vague prestige words: `"tapestry of"`, `"testament to"`, `"seamless ecosystem"`, `"holistic experience"`, `"paradigm shift"`, `"cutting-edge"`
7. Punctuation tell: more than two em-dashes (`—`) in a single short ad caption.

## Scored Hook Formulas
Every platform hook should intentionally deploy one measurable opener formula:
- **Contrast Hook**: Specific mundane friction contrasted with crisp product benefit.
- **Specific Proof**: Concrete metric, formulation detail, time window, or sensory texture.
- **Direct Question**: Reader-centered question naming the everyday moment.
- **Outcome Promise**: Concrete before/after shift in plain spoken language.
- **Pattern Interrupt**: Short 3–6 word observation that breaks feed sameness.

## Platform Surface Rules
- **Instagram**: Keep opening hook at or under **125 characters** so the core value proposition lands above the `"more"` fold.
- **LinkedIn**: Open with one clear thesis line, back it with concrete category proof, end with a focused conversation/CTA prompt.
- **Meta Ads**: Pair visual focal cues with scannable benefit copy and zero fluff before the Call to Action.

## Deterministic 5-Check Quality Score (0–100)
Each campaign caption deck is scored 0–100 (20 points per check):
1. Zero detected banned AI-slop patterns.
2. Em-dash count `<= 2` per block.
3. Concrete specificity (contains sensory/material/metric detail rather than pure adjectives).
4. Instagram hook strictly `<= 125` characters.
5. Clear, direct non-generic CTA (no vague `"learn everything today"`).
