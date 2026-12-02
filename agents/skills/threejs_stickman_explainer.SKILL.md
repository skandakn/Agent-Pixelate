---
name: threejs_stickman_explainer
version: "1.0.0"
displayName: "Three.js 3D Stage & Articulated Stickman Product Explainer"
description: Directs continuous Three.js 3D stage worlds, 2-bone IK stickman product explainers, progressive whiteboard stroke diagrams, and audio-synced lip-sync narration (distilled from mrdoob/three.js, Alchemist0823/three.quarks, JDhruv14/line-art-animation, hi-nikola/hand-drawn-explainer-video-nikola, geeklee/srt-whiteboard-animation, CK42BB/vox-explainer-skill, JohnHeibel/ClaudeAnimationBase, Leonxlnx/cinetic, wyzowl/sfx-kit, and NVIDIA/Audio2Face-3D).
author: "Agent Pixelate Team"
license: "MIT"
category: "video-3d-explainer"
provider: "finchtech.ai"
owner: "@visual_pixelate"
compatibility:
  - threejs-webgl
  - ffmpeg-renderer
  - finch-agent-cli
  - agent-pixelate
triggers:
  - threejs_world
  - stickman_explainer
  - product_walkthrough_video
  - ik_character_rig
inputs:
  - product_name
  - feature_pills
  - brand_palette
  - voiceover_script
outputs:
  - threejs_stage_camera_rig
  - stickman_ik_choreography
  - whiteboard_stroke_callouts
metadata:
  access: public
  pricing: free
  schema_standard: "finch-skill-v1"
---

# Three.js 3D World & Articulated Stickman Explainer Skill

## Core Principles (Distilled from Starred Repos)
1. **Continuous 3D Architectural Stage (`mrdoob/three.js` + `Alchemist0823/three.quarks` + `Leonxlnx/cinetic`):**
   - Ground every scene inside a continuous GPU-rendered Three.js environment: perspective cyclorama grid floor, dual concentric pulse rings, floating brand-palette plinth pillars, bokeh `THREE.Points` depth particles, and a central levitating 3D holographic product showcase frame textured with the campaign hero visual.
   - Choreograph camera position and look-at targets across the 4 narrative beats using eased cubic/quartic transitions (`softLand`, `snapSettle`, `velvetDrift`), never jarring hard cuts.

2. **Analytical 2-Bone IK Stickman Storytelling (`JDhruv14/line-art-animation` + `hi-nikola/hand-drawn-explainer-video-nikola`):**
   - Never keep a presenter trapped in a tiny corner box during explainer commercials. Give the articulated Stickman a persistent stage role with smooth 2-bone inverse kinematics (`solveTwoBoneIK`) for arms and legs:
     - **Beat 1 (Hook Walk-In):** Stride onto the stage with heel-toe arc, counter-swinging arms, squash-and-stretch settle, and open wave toward camera.
     - **Beat 2 (Feature Walkthrough):** Turn toward the whiteboard explainer panel, hold a glowing pointer wand, and move the tip sequentially from Feature 1 -> Feature 2 -> Feature 3 with eye-gaze tracking ahead of the pointer.
     - **Beat 3 (Brand & Audience Bridge):** Open two-hand presenter posture gesturing across brand palette orbs and target audience card.
     - **Beat 4 (Launch Celebration):** Spring hop / triumphant baton raise beside the pulsing CTA lockup.

3. **Progressive Stroke Diagrams (`geeklee/srt-whiteboard-animation` + `motion-canvas` + `cloveric/claude-drawing-skill`):**
   - Reveal explainer callout cards, feature connectors, and checkmarks using progressive stroke-dash (`ink -> fill`) reveals synchronized to the voiceover timeline.

4. **Expressive Acting & Audio-Driven Lip-Sync (`JohnHeibel/ClaudeAnimationBase` + `NVIDIA/Audio2Face-3D` + `wyzowl/sfx-kit`):**
   - Route live neural speech through Web Audio `AnalyserNode` (with clean sinusoidal fallback when muted) to drive real-time mouth visemes (`open_a`, `round_o`, `wide_e`, `smile`, `rest`), eyebrow raises, blink cycles, and trailing secondary motion (scarf/cape/antenna), plus routed `MediaStreamAudioDestinationNode` audio capture for `.webm` recording.
