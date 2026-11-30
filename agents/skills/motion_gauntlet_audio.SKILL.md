---
name: motion-gauntlet-audio
description: Directs neural cross-platform voiceover cadence, FFmpeg sidechain dialogue ducking, procedural Foley SFX, real-time audio-driven character lip-sync, and builder-vs-judge Critic Gauntlet gates (distilled from Vincentwei1021/anything2explainer, video-talkcraft, kajisho5/ffmpeg-skill, echris6/motion-video-kit, wyzowl/sfx-kit, and Leonxlnx/earshot).
provider: finchtech.ai
---

# Motion Direction, Dialogue Ducking & Critic Gauntlet Skill

## Purpose
Ensure every rendered commercial MP4 and live studio preview delivers genuine neural speech, balanced broadcast audio mixing, intentional Foley cues, responsive character animation, and clean ad presentation free of synthetic vanity chrome.

## 1. Cross-Platform Neural Voiceover Engine
- Primary engine: Microsoft Neural TTS (`edge-tts`) with persona routing:
  - `maya` / `zira` -> `en-US-JennyNeural` (warm editorial female)
  - `aria` -> `en-US-AriaNeural` (bright crisp female)
  - `leo` / `david` -> `en-US-AndrewNeural` (grounded baritone male)
  - `pixel` -> `en-US-SteffanNeural` (articulate studio narrator)
- Offline/container fallback chain: `espeak-ng` (Linux container), Windows SAPI, macOS `say`, and clean formant bed only as last offline test resort.
- Live studio preview plays real audio from `POST /api/voiceover/synthesize` through Web Audio `AnalyserNode`, driving real-time mouth visemes and equalizer telemetry.

## 2. Active Sidechain Dialogue Ducking & Broadcast Polish
- Never drown spoken copy behind uniform backing synths.
- Route narration (`[vo]`) as the sidechain key into FFmpeg `sidechaincompress` over the soundtrack + Foley bed (`[bg]`), attenuating music smoothly during speech and recovering between phrases.

## 3. Categorized Procedural Foley SFX
Layer subtle, studio-calibrated synthesized micro-cues synchronized to scene cuts:
- **Transition Whoosh/Swish**: Filtered stereo noise sweep leading into major scene switches.
- **UI Pop / Chime**: Crisp tonal transient when proof badges or callout pills lock in.
- **Hero Sub-Impact**: Warm low-end envelope at logo & CTA resolution.

## 4. Critic Gauntlet (Builder != Judge)
Independent post-render quality verification checks before shipping to user:
1. Voiceover buffer verified non-empty and audible.
2. Copy passes the 26-pattern Anti-Slop filter.
3. Video player header displays clean studio aspect/metadata (zero fake subscriber/view counters or bogus social buttons).
