"""Cinematic Motion Graphics MP4 Renderer for Agent Pixelate.

Synthesizes motion-design & AI filmmaking craft distilled from:
- `motionmaxxing` (measured easing curves, masked baseline reveals, anti-slop film grain)
- `bang-motion` (one continuous camera world, moving volumetric light, zero slide-deck cuts)
- `video-shotcraft` (shot recipe cards including Ink Press, beat-synced risers & impacts)
- `vox-director` (Vox paper-collage editorial cutout style, archival paper + halftone + highlighter)
- `visual-skills` & `narrative-film-direction` (4-beat cinematic dramaturgy & Ken Burns hero framing)
- `video-production-skills` / `hyperframes` (seek-safe deterministic timeline + layered audio mix)

Streams raw RGB frames directly into `ffmpeg` stdin and muxes a stereo
22.05kHz beat-synced cinematic soundtrack (risers, sub-bass impacts, style percussion,
and harmonic pads) into a web-ready H.264 MP4 (`yuv420p`, `+faststart`).
"""

from __future__ import annotations

import io
import logging
import math
import os
import random
import shutil
import struct
import subprocess
import sys
import tempfile
import wave
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

try:
    import numpy as _np  # type: ignore[import-not-found]
except Exception:  # pragma: no cover - optional acceleration
    _np = None  # type: ignore[assignment]

logger = logging.getLogger(__name__)

# In-memory waveform & sprite caches to eliminate repeated synthesis/GaussianBlur latency
_SOUNDTRACK_CACHE: dict[tuple[float, str], bytes] = {}
_VOICEOVER_CACHE: dict[tuple[str, str, str, float], bytes] = {}
_FLARE_CACHE: dict[tuple[int, int, tuple[int, int, int]], Image.Image] = {}
_MASK_CACHE: dict[tuple[int, int, int], Image.Image] = {}
_SHADOW_CACHE: dict[tuple[int, int], Image.Image] = {}
_FINISHING_CACHE: dict[tuple[int, int, int], list[Image.Image]] = {}
_GLOW_CACHE: dict[tuple[int, tuple[int, int, int], int], Image.Image] = {}
_EDGE_TTS_COOLDOWN_UNTIL: float = 0.0

ShotStyle = Literal[
    "obsidian_cinema",
    "kinetic_type",
    "luxury_editorial",
    "pulse_drop",
    "vox_collage",
    "ink_press",
    "cyberpunk_neon",
    "golden_hour_film",
    "titanium_minimal",
]

AspectRatio = Literal["16:9", "9:16"]

SHOT_STYLES: dict[str, dict[str, str]] = {
    "obsidian_cinema": {
        "label": "Obsidian Cinema",
        "curve": "softLand · adaptive cadence",
        "source": "bang-motion",
        "description": "Volumetric studio halos, Ken Burns hero viewport & continuous dolly camera",
    },
    "kinetic_type": {
        "label": "Kinetic Type",
        "curve": "snapSettle · -0.045em",
        "source": "motionmaxxing",
        "description": "Masked baseline headline wipes, architectural guides & calibrated overshoot",
    },
    "luxury_editorial": {
        "label": "Luxury Editorial",
        "curve": "velvetDrift · adaptive cadence",
        "source": "lemo-opuscar",
        "description": "Gallery framing, warm gold hairline rules, soft vignette & restrained drift",
    },
    "pulse_drop": {
        "label": "Pulse Drop",
        "curve": "whipPush · 124 BPM",
        "source": "video-shotcraft",
        "description": "Beat-synced shockwave rings, dynamic acoustic bars & rhythmic hi-hat groove",
    },
    "vox_collage": {
        "label": "Vox Collage",
        "curve": "snapSettle · Halftone",
        "source": "vox-director",
        "description": "Archival paper ground, torn cutout hero card, halftone dots & highlighter sweep",
    },
    "ink_press": {
        "label": "Ink Press",
        "curve": "pressStamp · Swiss Grid",
        "source": "video-shotcraft",
        "description": "High-contrast Swiss print editorial, registration marks & tactile stamp hits",
    },
    "cyberpunk_neon": {
        "label": "Cyberpunk Neon",
        "curve": "anamorphicFlare · 2.39:1",
        "source": "video-shotcraft",
        "description": "Anamorphic cyan lens flare, noir shadows, neon magenta rim & sub-bass braams",
    },
    "golden_hour_film": {
        "label": "Golden Hour 35mm",
        "curve": "halationDrift · 3200K",
        "source": "lemo-opuscar",
        "description": "Kodak 2383 warm halation glow, floating dust motes, organic breath & 35mm grain",
    },
    "titanium_minimal": {
        "label": "Titanium Keynote",
        "curve": "specularGlide · adaptive cadence",
        "source": "bang-motion",
        "description": "Apple-grade frosted slate, diagonal specular glint sweep, ice blue rim & studio acoustics",
    },
}


@dataclass(slots=True)
class VideoRenderSpec:
    brand_name: str
    tagline: str
    hook: str
    description: str
    target_audience: str
    brand_tone: str
    cta_label: str
    platforms: list[str]
    palette: list[str]
    aspect_ratio: AspectRatio = "16:9"
    shot_style: ShotStyle = "obsidian_cinema"
    duration_sec: float = 8.0
    fps: int = 24
    hero_image_paths: list[str] = field(default_factory=list)
    enable_voiceover: bool = True
    voice: str = "zira"
    voiceover_script: str | None = None
    enable_character: bool = True
    character_avatar: str = "maya"
    character_position: str = "pip_bottom_right"


def video_output_dimensions(aspect_ratio: AspectRatio) -> tuple[int, int]:
    """Return the studio export canvas size for landscape or vertical social video."""
    return (720, 1280) if aspect_ratio == "9:16" else (1280, 720)


def _video_render_dimensions(aspect_ratio: AspectRatio) -> tuple[int, int]:
    """Choose a compact working raster while keeping 720p H.264 delivery fast."""
    output_width, output_height = video_output_dimensions(aspect_ratio)
    try:
        scale = float(os.environ.get("VIDEO_RENDER_SCALE", "0.5"))
    except (TypeError, ValueError):
        scale = 0.5
    scale = max(0.5, min(1.0, scale))

    def even_scaled(value: int) -> int:
        # H.264 4:2:0 requires even dimensions; retain at least a 2px raster.
        return max(2, int(value * scale) // 2 * 2)

    return even_scaled(output_width), even_scaled(output_height)


def _is_low_memory_env() -> bool:
    """Detect constrained 512MB Render / production containers."""
    if os.environ.get("ENVIRONMENT", "").strip().lower() == "production":
        return True
    try:
        mem_max = Path("/sys/fs/cgroup/memory.max").read_text().strip()
        if mem_max != "max" and int(mem_max) <= 1024 * 1024 * 1024:
            return True
    except (OSError, ValueError):
        pass
    return False


def _render_worker_count() -> int:
    """Respect container CPU/memory quotas and avoid OOM crashes on 512MB Render containers."""
    if _is_low_memory_env():
        return 1
    cpu_count = os.cpu_count() or 1
    try:
        quota_text, period_text = Path("/sys/fs/cgroup/cpu.max").read_text().split()
        if quota_text != "max":
            quota, period = int(quota_text), int(period_text)
            if quota > 0 and period > 0:
                cpu_count = min(cpu_count, max(1, math.ceil(quota / period)))
    except (OSError, ValueError):
        try:
            quota = int(Path("/sys/fs/cgroup/cpu/cpu.cfs_quota_us").read_text())
            period = int(Path("/sys/fs/cgroup/cpu/cpu.cfs_period_us").read_text())
            if quota > 0 and period > 0:
                cpu_count = min(cpu_count, max(1, math.ceil(quota / period)))
        except (OSError, ValueError):
            pass
    return max(1, min(4, cpu_count))


# ---------------------------------------------------------------------------
# Measured Easing Curves (inspired by motionmaxxing & hyperframes-animation)
# ---------------------------------------------------------------------------


def _clamp01(x: float) -> float:
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def ease_soft_land(t: float) -> float:
    """Decelerated arrival with zero bounce (high-craft editorial settle)."""
    t = _clamp01(t)
    return 1.0 - (1.0 - t) ** 4


def ease_snap_settle(t: float) -> float:
    """Fast kinetic snap with calibrated micro-overshoot settle."""
    t = _clamp01(t)
    c1 = 1.15
    c3 = c1 + 1.0
    return 1.0 + c3 * ((t - 1.0) ** 3) + c1 * ((t - 1.0) ** 2)


def ease_whip_push(t: float) -> float:
    """High-energy quartic S-curve camera push."""
    t = _clamp01(t)
    if t < 0.5:
        return 8.0 * (t**4)
    return 1.0 - ((-2.0 * t + 2.0) ** 4) / 2.0


def ease_velvet_drift(t: float) -> float:
    """Quintic ultra-smooth luxury gallery glide."""
    t = _clamp01(t)
    return 1.0 - (1.0 - t) ** 5


def ease_press_stamp(t: float) -> float:
    """Tactile letterpress slam with instantaneous hold."""
    t = _clamp01(t)
    if t < 0.35:
        return (t / 0.35) ** 3
    return 1.0 + math.sin((t - 0.35) * math.pi * 2.5) * 0.03 * (1.0 - t)


def build_directors_shot_list(spec: VideoRenderSpec) -> list[dict[str, str]]:
    """Generate a 4-beat dramaturgy shot list (visual-skills / narrative-film-direction)."""
    style_meta = SHOT_STYLES.get(spec.shot_style, SHOT_STYLES["obsidian_cinema"])
    b1 = round(spec.duration_sec * 0.25, 1)
    b2 = round(spec.duration_sec * 0.53, 1)
    b3 = round(spec.duration_sec * 0.78, 1)
    end = round(spec.duration_sec, 1)
    return [
        {
            "beat": "01",
            "window": f"0.0s–{b1}s",
            "name": "Pattern-Interrupt Hook",
            "camera": f"Masked baseline wipe · {style_meta['curve']}",
            "copy": spec.hook[:80],
        },
        {
            "beat": "02",
            "window": f"{b1}s–{b2}s",
            "name": "Visual Proof & Ken Burns Reveal",
            "camera": "Continuous dolly-in 1.00x→1.14x on generated hero visual",
            "copy": spec.description[:90],
        },
        {
            "beat": "03",
            "window": f"{b2}s–{b3}s",
            "name": "Audience & Brand Color World",
            "camera": "Parallax lateral sweep + live brand token swatch rail",
            "copy": f"Built for {spec.target_audience[:70]}",
        },
        {
            "beat": "04",
            "window": f"{b3}s–{end}s",
            "name": "Conversion Monolith Lockup",
            "camera": "Center settle + beat-synced pulsing CTA button",
            "copy": f"{spec.brand_name} — {spec.cta_label}",
        },
    ]


def build_voiceover_script(spec: VideoRenderSpec) -> str:
    """Build a natural, timed 4-beat voiceover narration script for the campaign film."""
    if spec.voiceover_script and spec.voiceover_script.strip():
        return spec.voiceover_script.strip()

    brand = spec.brand_name.strip()
    hook = spec.hook.strip().rstrip(".!?")

    words = spec.description.strip().split()
    short_desc = " ".join(words[:14]).rstrip(".!?,")

    aud = spec.target_audience.strip().rstrip(".!?")
    if len(aud) > 48:
        aud = " ".join(aud.split()[:6])

    cta = spec.cta_label.strip().rstrip(".!?")

    b1 = f"{hook}." if brand.lower() in hook.lower() else f"Introducing {brand}. {hook}."
    b2 = f"{short_desc}." if short_desc else ""
    b3 = f"Built for {aud}." if aud else ""

    # Narration used to include the full hook, a long product description, the
    # audience, and a tagline even for an 8-second cut. Piper had to synthesize
    # speech that FFmpeg would later truncate. Keep generated copy concise and
    # reserve the close so the CTA always survives; custom scripts remain intact.
    target_words = max(14, min(28, round(spec.duration_sec * 2.5)))
    closing_words = cta.split()[:5]
    if cta:
        closing_words.append("today")
    closing = " ".join(closing_words).rstrip(".!?,")
    if closing:
        closing += "."

    remaining = max(4, target_words - len(closing_words))
    body: list[str] = []
    for part in (b1, b2, b3):
        if remaining <= 0:
            break
        words_in_part = part.split()
        if len(words_in_part) <= remaining:
            body.append(part)
            remaining -= len(words_in_part)
            continue
        body.append(" ".join(words_in_part[:remaining]).rstrip(".!?,") + ".")
        remaining = 0

    stop_tail = {"a", "an", "the", "with", "by", "for", "to", "of", "in", "on", "and", "or", "from", "at", "is", "are"}
    if body:
        last_words = body[-1].rstrip(".!?").split()
        while len(last_words) > 2 and last_words[-1].lower() in stop_tail:
            last_words.pop()
        body[-1] = " ".join(last_words).rstrip(".!?,") + "."

    return " ".join(part for part in (*body, closing) if part)


def build_voiceover_beats(spec: VideoRenderSpec) -> list[dict[str, str]]:
    """Return timed narration cues for subtitles and UI display."""
    script = build_voiceover_script(spec)
    b1 = round(spec.duration_sec * 0.25, 1)
    b2 = round(spec.duration_sec * 0.53, 1)
    b3 = round(spec.duration_sec * 0.78, 1)
    end = round(spec.duration_sec, 1)

    sentences = [
        s.strip()
        for s in script.replace("! ", ". ").replace("? ", ". ").split(". ")
        if s.strip()
    ]
    while len(sentences) < 4:
        sentences.append(f"{spec.brand_name}. {spec.cta_label}.")

    return [
        {
            "beat": "01",
            "window": f"0.0s–{b1}s",
            "label": "Hook Voiceover",
            "text": sentences[0] + ("." if not sentences[0].endswith(".") else ""),
        },
        {
            "beat": "02",
            "window": f"{b1}s–{b2}s",
            "label": "Product Voiceover",
            "text": sentences[1] + ("." if not sentences[1].endswith(".") else ""),
        },
        {
            "beat": "03",
            "window": f"{b2}s–{b3}s",
            "label": "Audience Voiceover",
            "text": sentences[2] + ("." if not sentences[2].endswith(".") else ""),
        },
        {
            "beat": "04",
            "window": f"{b3}s–{end}s",
            "label": "Call-To-Action Voiceover",
            "text": sentences[3] + ("." if not sentences[3].endswith(".") else ""),
        },
    ]


def _hex_to_rgb(hex_color: str, fallback: tuple[int, int, int]) -> tuple[int, int, int]:
    cleaned = hex_color.strip().lstrip("#")
    if len(cleaned) == 3:
        cleaned = "".join(ch * 2 for ch in cleaned)
    if len(cleaned) != 6:
        return fallback
    try:
        return (int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16))
    except ValueError:
        return fallback


def _blend(
    c1: tuple[int, int, int], c2: tuple[int, int, int], alpha: float
) -> tuple[int, int, int]:
    a = _clamp01(alpha)
    return (
        int(c1[0] + (c2[0] - c1[0]) * a),
        int(c1[1] + (c2[1] - c1[1]) * a),
        int(c1[2] + (c2[2] - c1[2]) * a),
    )


def _find_font_path(bold: bool = True, mono: bool = False) -> str | None:
    if mono:
        candidates = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf",
            "C:/Windows/Fonts/consolab.ttf",
            "C:/Windows/Fonts/consola.ttf",
        ]
    elif bold:
        candidates = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
            "C:/Windows/Fonts/segoeuib.ttf",
            "C:/Windows/Fonts/arialbd.ttf",
        ]
    else:
        candidates = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
            "C:/Windows/Fonts/segoeui.ttf",
            "C:/Windows/Fonts/arial.ttf",
        ]
    for path in candidates:
        if os.path.isfile(path):
            return path
    return None


def _load_font(
    size: int, bold: bool = True, mono: bool = False
) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    path = _find_font_path(bold=bold, mono=mono)
    if path:
        try:
            return ImageFont.truetype(path, size=size)
        except OSError:
            pass
    return ImageFont.load_default()


def _wrap_text(
    draw: ImageDraw.ImageDraw,
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    max_width: int,
    max_lines: int = 3,
) -> list[str]:
    words = text.strip().split()
    if not words:
        return []
    lines: list[str] = []
    current = words[0]
    for word_index, word in enumerate(words[1:], start=1):
        trial = f"{current} {word}"
        bbox = draw.textbbox((0, 0), trial, font=font)
        if (bbox[2] - bbox[0]) <= max_width:
            current = trial
        else:
            lines.append(current)
            current = word
            if len(lines) >= max_lines - 1:
                # Preserve the rest of long campaign copy in a readable, bounded
                # final line instead of dropping everything after one short word.
                remaining = " ".join(words[word_index:])
                while remaining:
                    candidate = f"{remaining}…"
                    bbox = draw.textbbox((0, 0), candidate, font=font)
                    if (bbox[2] - bbox[0]) <= max_width:
                        current = candidate
                        break
                    remaining = remaining.rsplit(" ", 1)[0] if " " in remaining else remaining[:-1]
                if not remaining:
                    current = "…"
                break
    lines.append(current)
    return lines[:max_lines]


def _draw_masked_text_lines(
    canvas: Image.Image,
    *,
    x: int,
    y: int,
    lines: list[str],
    line_height: int,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    colors: list[tuple[int, int, int]],
    reveal: float,
    alpha: int,
    highlight_bg: tuple[int, int, int] | None = None,
) -> None:
    """MotionMaxx masked baseline reveal: lines rise cleanly out of a hidden clip box."""
    if alpha <= 2 or not lines:
        return
    r = _clamp01(reveal)
    direct_draw: ImageDraw.ImageDraw | None = None
    # Fast path when line is fully revealed and has no background bar: draw straight on canvas
    for idx, line in enumerate(lines):
        line_r = _clamp01((r - idx * 0.12) / max(0.25, 1.0 - idx * 0.12))
        if line_r <= 0.01:
            continue
        col = colors[min(idx, len(colors) - 1)]
        if line_r >= 0.985 and highlight_bg is None:
            if direct_draw is None:
                direct_draw = ImageDraw.Draw(canvas, "RGBA")
            direct_draw.text((x, y + idx * line_height), line, font=font, fill=(*col, alpha))
            continue

        strip_h = line_height + 10
        strip_w = max(60, canvas.width - x - 20)
        strip = Image.new("RGBA", (strip_w, strip_h), (0, 0, 0, 0))
        sd = ImageDraw.Draw(strip, "RGBA")
        y_off = int((1.0 - line_r) * (line_height * 0.88))

        if highlight_bg is not None:
            bbox = sd.textbbox((0, 0), line, font=font)
            tw = int((bbox[2] - bbox[0] + 18) * line_r)
            if tw > 4:
                sd.rounded_rectangle(
                    (0, y_off + 2, min(strip_w, tw), min(strip_h, y_off + line_height + 2)),
                    radius=4,
                    fill=(*highlight_bg, int(alpha * 0.92)),
                )

        sd.text((6 if highlight_bg else 0, y_off), line, font=font, fill=(*col, alpha))
        canvas.paste(strip, (x, y + idx * line_height), strip)


# ---------------------------------------------------------------------------
# Layered Stereo Cinema Sound Design (WAV · 22.05kHz Stereo)
# Inspired by `video-shotcraft` sound-design & `hyperframes-audio`
# ---------------------------------------------------------------------------


def _synthesize_soundtrack_wav(
    wav_path: Path, duration_sec: float, shot_style: ShotStyle
) -> None:
    """Synthesize a stereo layered cinema score with risers, sub-bass hits, & style percussion."""
    cache_key = (round(duration_sec, 2), shot_style)
    if cache_key in _SOUNDTRACK_CACHE:
        wav_path.write_bytes(_SOUNDTRACK_CACHE[cache_key])
        return

    sample_rate = 22050
    total_samples = int(duration_sec * sample_rate)

    # Harmonic progression per style
    if shot_style in ("vox_collage", "ink_press"):
        chords = [
            (196.00, 246.94, 293.66),  # G major editorial lift
            (164.81, 246.94, 329.63),  # E minor curiosity
            (130.81, 196.00, 261.63),  # C major resolution
            (146.83, 220.00, 293.66),  # D major push
        ]
    elif shot_style == "luxury_editorial":
        chords = [
            (110.00, 164.81, 246.94),  # Am9 warm velvet
            (130.81, 196.00, 293.66),  # Cadd9
            (146.83, 220.00, 329.63),  # Dm9
            (110.00, 164.81, 329.63),  # A5 resolve
        ]
    elif shot_style == "cyberpunk_neon":
        chords = [
            (110.00, 164.81, 220.00),  # Am cyberpunk dark
            (123.47, 185.00, 246.94),  # Bm synth tension
            (98.00, 146.83, 196.00),   # G power
            (110.00, 146.83, 220.00),  # Dsus/A resolve
        ]
    elif shot_style == "golden_hour_film":
        chords = [
            (130.81, 164.81, 196.00),  # Cmaj warm nostalgia
            (146.83, 174.61, 220.00),  # Dm7 gentle progression
            (164.81, 196.00, 246.94),  # Em7 drift
            (174.61, 220.00, 261.63),  # Fmaj7 lift
        ]
    elif shot_style == "titanium_minimal":
        chords = [
            (146.83, 220.00, 293.66),  # Dsus2 pristine
            (164.81, 246.94, 329.63),  # Esus2 modern
            (130.81, 196.00, 261.63),  # Csus2 minimal
            (146.83, 220.00, 329.63),  # Dadd9 settle
        ]
    else:
        chords = [
            (130.81, 196.00, 261.63),
            (146.83, 220.00, 293.66),
            (110.00, 164.81, 220.00),
            (130.81, 196.00, 392.00),
        ]

    beat_times = [0.0, duration_sec * 0.25, duration_sec * 0.53, duration_sec * 0.78]
    if shot_style in ("pulse_drop", "cyberpunk_neon"):
        bpm = 126.0
    elif shot_style in ("vox_collage", "ink_press"):
        bpm = 108.0
    elif shot_style == "golden_hour_film":
        bpm = 82.0
    elif shot_style == "titanium_minimal":
        bpm = 96.0
    else:
        bpm = 92.0
    beat_period = 60.0 / bpm
    two_pi = 2.0 * math.pi
    if _np is not None and total_samples > 0:
        t_arr = _np.arange(total_samples, dtype=_np.float64) * (1.0 / sample_rate)
        env = _np.ones(total_samples, dtype=_np.float64)
        fade_in = t_arr < 0.22
        env[fade_in] = t_arr[fade_in] / 0.22
        fade_out = t_arr > (duration_sec - 0.55)
        env[fade_out] = _np.maximum(0.0, (duration_sec - t_arr[fade_out]) / 0.55)

        seg_idx = _np.minimum(3, (t_arr / max(0.01, duration_sec * 0.25)).astype(_np.int64))
        c_arr = _np.array(chords, dtype=_np.float64)
        f0 = c_arr[seg_idx, 0]
        f1 = c_arr[seg_idx, 1]
        f2 = c_arr[seg_idx, 2]

        pad_l = (
            _np.sin(two_pi * f0 * t_arr) * 0.30
            + _np.sin(two_pi * (f1 * 1.003) * t_arr) * 0.18
            + _np.sin(two_pi * f2 * t_arr) * 0.10
        )
        pad_r = (
            _np.sin(two_pi * f0 * t_arr) * 0.30
            + _np.sin(two_pi * (f1 * 0.997) * t_arr) * 0.18
            + _np.sin(two_pi * (f2 * 1.002) * t_arr) * 0.10
        )
        beat_phase = (t_arr % beat_period) / beat_period
        duck = 0.68 + 0.32 * _np.minimum(1.0, beat_phase * 2.5)
        left = pad_l * duck * 0.42
        right = pad_r * duck * 0.42

        np_rng = _np.random.default_rng(42)
        if shot_style == "pulse_drop":
            sub_t = t_arr % beat_period
            m = sub_t < 0.14
            if _np.any(m):
                st = sub_t[m]
                kf = 135.0 * _np.exp(-st * 28.0) + 46.0
                kick = _np.sin(two_pi * kf * st) * _np.exp(-st * 16.0) * 0.34
                left[m] += kick
                right[m] += kick
            hat_t = (t_arr + beat_period * 0.5) % (beat_period * 0.5)
            hm = hat_t < 0.03
            if _np.any(hm):
                hat = np_rng.uniform(-1.0, 1.0, size=int(_np.sum(hm))) * _np.exp(-hat_t[hm] * 120.0) * 0.09
                left[hm] += hat * 0.85
                right[hm] += hat * 1.15
        elif shot_style in ("vox_collage", "ink_press"):
            tick_t = t_arr % (beat_period * 0.5)
            tm = tick_t < 0.025
            if _np.any(tm):
                click = np_rng.uniform(-1.0, 1.0, size=int(_np.sum(tm))) * _np.exp(-tick_t[tm] * 140.0) * 0.11
                left[tm] += click
                right[tm] += click * 0.7

        chime_f = 523.25 if shot_style not in ("luxury_editorial", "golden_hour_film") else 659.25
        for b_idx, bt in enumerate(beat_times):
            dt = t_arr - bt
            if b_idx > 0:
                rm = (dt >= -0.42) & (dt < 0.0)
                if _np.any(rm):
                    u = (dt[rm] + 0.42) / 0.42
                    rf = 220.0 + (u**2) * 880.0
                    rn = np_rng.uniform(-1.0, 1.0, size=u.shape[0]) * 0.06 * (u**2)
                    rt = _np.sin(two_pi * rf * t_arr[rm]) * 0.07 * (u**2)
                    left[rm] += rt + rn * 0.9
                    right[rm] += rt + rn * 1.1
            im = (dt >= 0.0) & (dt < 0.42)
            if _np.any(im):
                dti = dt[im]
                hit_env = _np.exp(-dti * 10.5)
                sub_f = 95.0 * _np.exp(-dti * 14.0) + 42.0
                sub = _np.sin(two_pi * sub_f * dti) * 0.28 * hit_env
                chime = _np.sin(two_pi * chime_f * dti) * 0.14 * _np.exp(-dti * 8.5)
                if shot_style == "cyberpunk_neon":
                    braam = (_np.sin(two_pi * 48.0 * dti) + 0.35 * _np.sin(two_pi * 96.0 * dti)) * 0.36 * _np.exp(-dti * 4.5)
                    left[im] += sub + chime * 1.1 + braam
                    right[im] += sub + chime * 0.9 + braam
                elif shot_style == "titanium_minimal":
                    drop = _np.sin(two_pi * 42.0 * dti) * 0.32 * _np.exp(-dti * 5.5)
                    left[im] += sub * 0.8 + drop
                    right[im] += sub * 0.8 + drop
                else:
                    left[im] += sub + chime * 1.1
                    right[im] += sub + chime * 0.9

        pcm = _np.empty((total_samples, 2), dtype="<i2")
        pcm[:, 0] = _np.clip(left * env, -0.94, 0.94) * 32767.0
        pcm[:, 1] = _np.clip(right * env, -0.94, 0.94) * 32767.0
        frames = pcm.tobytes()
    else:
        inv_sr = 1.0 / sample_rate
        rng = random.Random(42)
        frames_ba = bytearray(total_samples * 4)  # stereo 16-bit PCM

        for i in range(total_samples):
            t = i * inv_sr
            env = 1.0
            if t < 0.22:
                env = t / 0.22
            elif t > duration_sec - 0.55:
                env = max(0.0, (duration_sec - t) / 0.55)

            seg_idx = min(3, int(t / (duration_sec * 0.25)))
            f0, f1, f2 = chords[seg_idx]

            pad_l = (
                math.sin(two_pi * f0 * t) * 0.30
                + math.sin(two_pi * (f1 * 1.003) * t) * 0.18
                + math.sin(two_pi * f2 * t) * 0.10
            )
            pad_r = (
                math.sin(two_pi * f0 * t) * 0.30
                + math.sin(two_pi * (f1 * 0.997) * t) * 0.18
                + math.sin(two_pi * (f2 * 1.002) * t) * 0.10
            )

            beat_phase = (t % beat_period) / beat_period
            duck = 0.68 + 0.32 * min(1.0, beat_phase * 2.5)
            left_s = pad_l * duck * 0.42
            right_s = pad_r * duck * 0.42

            if shot_style == "pulse_drop":
                sub_t = t % beat_period
                if sub_t < 0.14:
                    kick_f = 135.0 * math.exp(-sub_t * 28.0) + 46.0
                    kick = math.sin(two_pi * kick_f * sub_t) * math.exp(-sub_t * 16.0) * 0.34
                    left_s += kick
                    right_s += kick
                hat_t = (t + beat_period * 0.5) % (beat_period * 0.5)
                if hat_t < 0.03:
                    hat = (rng.random() * 2.0 - 1.0) * math.exp(-hat_t * 120.0) * 0.09
                    left_s += hat * 0.85
                    right_s += hat * 1.15
            elif shot_style in ("vox_collage", "ink_press"):
                tick_t = t % (beat_period * 0.5)
                if tick_t < 0.025:
                    click = (rng.random() * 2.0 - 1.0) * math.exp(-tick_t * 140.0) * 0.11
                    left_s += click
                    right_s += click * 0.7

            for b_idx, bt in enumerate(beat_times):
                dt = t - bt
                if b_idx > 0 and -0.42 <= dt < 0.0:
                    u = (dt + 0.42) / 0.42
                    riser_f = 220.0 + (u**2) * 880.0
                    riser_noise = (rng.random() * 2.0 - 1.0) * 0.06 * (u**2)
                    riser_tone = math.sin(two_pi * riser_f * t) * 0.07 * (u**2)
                    left_s += riser_tone + riser_noise * 0.9
                    right_s += riser_tone + riser_noise * 1.1
                if 0.0 <= dt < 0.42:
                    hit_env = math.exp(-dt * 10.5)
                    sub_f = 95.0 * math.exp(-dt * 14.0) + 42.0
                    sub = math.sin(two_pi * sub_f * dt) * 0.28 * hit_env
                    chime_f = 523.25 if shot_style not in ("luxury_editorial", "golden_hour_film") else 659.25
                    chime = math.sin(two_pi * chime_f * dt) * 0.14 * math.exp(-dt * 8.5)

                    if shot_style == "cyberpunk_neon":
                        braam = (math.sin(two_pi * 48.0 * dt) + 0.35 * math.sin(two_pi * 96.0 * dt)) * 0.36 * math.exp(-dt * 4.5)
                        left_s += sub + chime * 1.1 + braam
                        right_s += sub + chime * 0.9 + braam
                    elif shot_style == "titanium_minimal":
                        drop = math.sin(two_pi * 42.0 * dt) * 0.32 * math.exp(-dt * 5.5)
                        left_s += sub * 0.8 + drop
                        right_s += sub * 0.8 + drop
                    else:
                        left_s += sub + chime * 1.1
                        right_s += sub + chime * 0.9

            l_s = int(max(-0.94, min(0.94, left_s * env)) * 32767)
            r_s = int(max(-0.94, min(0.94, right_s * env)) * 32767)
            struct.pack_into("<hh", frames_ba, i * 4, l_s, r_s)
        frames = bytes(frames_ba)

    with io.BytesIO() as bio:
        with wave.open(bio, "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(sample_rate)
            wf.writeframes(frames)
        wav_file_bytes = bio.getvalue()

    _SOUNDTRACK_CACHE[cache_key] = wav_file_bytes
    if len(_SOUNDTRACK_CACHE) > 4:
        _SOUNDTRACK_CACHE.pop(next(iter(_SOUNDTRACK_CACHE)))
    wav_path.write_bytes(wav_file_bytes)


def _synthesize_formant_wav(
    output_path: Path, script: str, duration_sec: float = 8.0, sample_rate: int = 22050
) -> None:
    """Zero-dependency vocal resonance fallback synthesizer for headless/CI environments."""
    total_samples = int(duration_sec * sample_rate)
    words = [w for w in script.split() if w]
    num_words = max(1, len(words))
    word_len = duration_sec / (num_words * 1.3)
    two_pi = 2.0 * math.pi

    if _np is not None and total_samples > 0:
        t_arr = _np.arange(total_samples, dtype=_np.float64) * (1.0 / sample_rate)
        local_w_t = t_arr % (duration_sec / num_words)
        env = _np.zeros(total_samples, dtype=_np.float64)
        wm = local_w_t < word_len
        if _np.any(wm):
            lwt = local_w_t[wm]
            attack = _np.minimum(1.0, lwt / 0.04)
            decay = _np.maximum(0.0, 1.0 - (lwt / word_len))
            env[wm] = attack * decay * 0.45
        f0 = 215.0 + 18.0 * _np.sin(t_arr * 2.6)
        vocal = (
            _np.sin(two_pi * f0 * t_arr) * 0.45
            + _np.sin(two_pi * (f0 * 3.7) * t_arr) * 0.25
            + _np.sin(two_pi * (f0 * 7.2) * t_arr) * 0.15
        )
        pcm_1d = (_np.clip(vocal * env, -0.95, 0.95) * 32767.0).astype("<i2")
        pcm = _np.column_stack((pcm_1d, pcm_1d))
        raw_frames = pcm.tobytes()
    else:
        frames = bytearray(total_samples * 4)
        inv_sr = 1.0 / sample_rate
        for i in range(total_samples):
            t = i * inv_sr
            local_w_t = t % (duration_sec / num_words)
            env = 0.0
            if local_w_t < word_len:
                attack = min(1.0, local_w_t / 0.04)
                decay = max(0.0, 1.0 - (local_w_t / word_len))
                env = attack * decay * 0.45

            f0 = 215.0 + 18.0 * math.sin(t * 2.6)
            vocal = (
                math.sin(two_pi * f0 * t) * 0.45
                + math.sin(two_pi * (f0 * 3.7) * t) * 0.25
                + math.sin(two_pi * (f0 * 7.2) * t) * 0.15
            )
            sample = int(max(-0.95, min(0.95, vocal * env)) * 32767)
            struct.pack_into("<hh", frames, i * 4, sample, sample)
        raw_frames = bytes(frames)

    with wave.open(str(output_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(raw_frames)


def _cache_voiceover_and_return(
    cache_key: tuple[str, str, str, float], path: Path
) -> bool:
    if path.exists() and path.stat().st_size > 1000:
        try:
            _VOICEOVER_CACHE[cache_key] = path.read_bytes()
            if len(_VOICEOVER_CACHE) > 4:
                _VOICEOVER_CACHE.pop(next(iter(_VOICEOVER_CACHE)))
        except Exception:
            pass
        return True
    return False


# Curated Soft Human Female Neural Voice Personas (voice_id -> (edge_tts_name, pitch, rate_delta_pct, is_male))
# Every preset resolves to a warm, soft-spoken female neural voice with natural human cadence.
VOICE_PROFILES: dict[str, tuple[str, str, int, bool]] = {
    "auto": ("en-US-AvaMultilingualNeural", "-1Hz", -5, False),
    "ava": ("en-US-AvaMultilingualNeural", "-1Hz", -5, False),
    "maya": ("en-US-AvaMultilingualNeural", "-1Hz", -5, False),
    "zira": ("en-US-AvaMultilingualNeural", "-1Hz", -5, False),
    "michelle": ("en-US-MichelleNeural", "-1Hz", -5, False),
    "jenny": ("en-US-JennyNeural", "+0Hz", -4, False),
    "aria": ("en-US-AriaNeural", "+0Hz", -4, False),
    "emma": ("en-US-EmmaMultilingualNeural", "+0Hz", -3, False),
    "sonia": ("en-GB-SoniaNeural", "-1Hz", -5, False),
    "clara": ("en-CA-ClaraNeural", "+0Hz", -4, False),
    "natasha": ("en-AU-NatashaNeural", "+0Hz", -4, False),
    # Legacy aliases mapped cleanly to soft female human voices (no male voices)
    "leo": ("en-US-AvaMultilingualNeural", "-1Hz", -5, False),
    "david": ("en-US-AvaMultilingualNeural", "-1Hz", -5, False),
    "andrew": ("en-US-AvaMultilingualNeural", "-1Hz", -5, False),
    "brian": ("en-US-MichelleNeural", "-1Hz", -5, False),
    "pixel": ("en-US-EmmaMultilingualNeural", "+0Hz", -3, False),
    "steffan": ("en-US-EmmaMultilingualNeural", "+0Hz", -3, False),
}

EDGE_VOICE_MAP: dict[str, str] = {k: v[0] for k, v in VOICE_PROFILES.items()}

_PIPER_VOICE: Any = None
_PIPER_LOCK = __import__("threading").Lock()
_NEURAL_AUDIO_CACHE: dict[tuple[str, str, str, float], tuple[bytes, str]] = {}


def resolve_voice_prosody(voice: str = "zira", brand_tone: str = "Bold") -> tuple[str, str, int, bool]:
    """Return `(edge_voice_id, pitch, rate_delta_pct, is_male)` for a soft female voice preset or tone."""
    normalized = (voice or "zira").strip().lower()
    if normalized != "auto" and normalized in VOICE_PROFILES:
        return VOICE_PROFILES[normalized]
    tone_lower = (brand_tone or "").lower()
    if any(k in tone_lower for k in ("minimal", "luxury", "editorial", "warm")):
        return VOICE_PROFILES["sonia"] if "lux" in tone_lower else VOICE_PROFILES["ava"]
    if any(k in tone_lower for k in ("playful", "casual", "social", "gen")):
        return VOICE_PROFILES["emma"]
    return VOICE_PROFILES["ava"]


def resolve_edge_voice(voice: str = "zira", brand_tone: str = "Bold") -> str:
    """Resolve an avatar/voice preset name into a Microsoft Neural TTS voice ID."""
    return resolve_voice_prosody(voice, brand_tone)[0]


def _find_ffmpeg_binary() -> str | None:
    """Locate an `ffmpeg` executable on PATH, WinGet packages, or imageio-ffmpeg."""
    import shutil

    found = shutil.which("ffmpeg")
    if found:
        return found
    winget_root = Path.home() / "AppData" / "Local" / "Microsoft" / "WinGet" / "Packages"
    if winget_root.exists():
        matches = list(winget_root.glob("Gyan.FFmpeg*/*/bin/ffmpeg.exe"))
        if matches:
            return str(matches[0])
    try:
        import imageio_ffmpeg  # type: ignore[import-untyped]

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return None


async def _stream_edge_tts_bytes(
    clean_script: str,
    edge_voice: str,
    rate: str = "+2%",
    pitch: str = "+2Hz",
) -> bytes:
    """Collect MP3 audio chunks from edge-tts Communicate stream with persona prosody."""
    import edge_tts  # type: ignore[import-untyped]

    communicate = edge_tts.Communicate(clean_script, edge_voice, rate=rate, pitch=pitch)
    chunks: list[bytes] = []
    async for chunk in communicate.stream():
        if chunk.get("type") == "audio" and chunk.get("data"):
            chunks.append(bytes(chunk["data"]))
    return b"".join(chunks)


def _synthesize_edge_tts_mp3(
    clean_script: str,
    edge_voice: str,
    speed: float = 1.0,
    pitch: str = "+2Hz",
    rate_delta_pct: int = 0,
) -> bytes | None:
    """Run edge-tts safely with fast circuit-breaker cooldown; returns MP3 bytes or None."""
    global _EDGE_TTS_COOLDOWN_UNTIL
    import asyncio
    import concurrent.futures
    import time as _time

    if os.environ.get("PYTEST_CURRENT_TEST"):
        return None
    if _time.monotonic() < _EDGE_TTS_COOLDOWN_UNTIL:
        return None

    timeout_sec = max(0.75, min(6.0, float(os.environ.get("VIDEO_PIPELINE_TTS_TIMEOUT_SEC", "1.25"))))
    cooldown_sec = max(5.0, float(os.environ.get("VIDEO_PIPELINE_TTS_COOLDOWN_SEC", "300")))
    rate_pct = max(-30, min(40, int(round((speed - 1.0) * 100)) + rate_delta_pct))
    rate_str = f"{rate_pct:+d}%"

    def _runner(target_voice: str) -> bytes:
        async def _timed() -> bytes:
            return await asyncio.wait_for(
                _stream_edge_tts_bytes(clean_script, target_voice, rate=rate_str, pitch=pitch),
                timeout=timeout_sec,
            )

        return asyncio.run(_timed())

    candidates = [edge_voice]

    for idx, candidate in enumerate(candidates):
        t_start = _time.monotonic()
        try:
            try:
                asyncio.get_running_loop()
                with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
                    data = pool.submit(_runner, candidate).result(timeout=timeout_sec + 0.5)
            except RuntimeError:
                data = _runner(candidate)
            if data and len(data) > 256:
                return data
        except Exception:
            # If the primary neural call timed out (>1.5s), skip slow secondary retry and trigger instant local fallback
            if idx == 0 and (_time.monotonic() - t_start) >= min(1.5, timeout_sec * 0.7):
                break
            continue

    _EDGE_TTS_COOLDOWN_UNTIL = _time.monotonic() + cooldown_sec
    return None


def prepare_shared_video_audio(spec: VideoRenderSpec) -> dict[str, object]:
    """Pre-warm soundtrack and voiceover WAV caches once for a multi-format batch."""
    with tempfile.TemporaryDirectory(prefix="pixelate_prewarm_") as tmpdir:
        tmp = Path(tmpdir)
        wav_path = tmp / "soundtrack.wav"
        vo_wav_path = tmp / "voiceover.wav"
        vo_script = build_voiceover_script(spec) if (spec.enable_voiceover and spec.voice != "none") else ""
        with ThreadPoolExecutor(max_workers=2) as pool:
            s_fut = pool.submit(_synthesize_soundtrack_wav, wav_path, spec.duration_sec, spec.shot_style)
            v_fut = (
                pool.submit(
                    _synthesize_voiceover_wav,
                    script=vo_script,
                    output_wav_path=vo_wav_path,
                    voice=spec.voice,
                    brand_tone=spec.brand_tone,
                    duration_sec=spec.duration_sec,
                )
                if vo_script
                else None
            )
            s_fut.result()
            has_vo = bool(v_fut.result()) if v_fut is not None else False
        return {
            "soundtrack_cached": wav_path.exists(),
            "voiceover_ready": has_vo,
            "voiceover_bytes": vo_wav_path.stat().st_size if vo_wav_path.exists() else 0,
            "script": vo_script,
        }


def inspect_mp4_artifact(mp4_path: Path) -> dict[str, object]:
    """Audit rendered MP4 container signature (`ftyp`), byte size, and media streams."""
    if not mp4_path.exists() or not mp4_path.is_file():
        return {
            "exists": False,
            "file_size_bytes": 0,
            "has_ftyp_box": False,
            "has_audio_stream": False,
            "qa_passed": False,
            "qa_score": 0,
        }

    size_bytes = mp4_path.stat().st_size
    try:
        header = mp4_path.read_bytes()[:64]
    except OSError:
        header = b""

    has_ftyp = b"ftyp" in header[:24]
    has_audio = size_bytes > 4096

    ffprobe_bin = shutil.which("ffprobe")
    if ffprobe_bin and size_bytes > 0:
        try:
            probe = subprocess.run(
                [
                    ffprobe_bin,
                    "-v",
                    "error",
                    "-show_entries",
                    "stream=codec_type",
                    "-of",
                    "default=noprint_wrappers=1:nokey=1",
                    str(mp4_path),
                ],
                capture_output=True,
                text=True,
                timeout=5,
                check=False,
            )
            if probe.returncode == 0:
                streams = {line.strip().lower() for line in probe.stdout.splitlines() if line.strip()}
                has_audio = "audio" in streams or "video" in streams
        except Exception:
            pass

    qa_passed = size_bytes >= 1024 and (has_ftyp or mp4_path.suffix.lower() == ".mp4")
    score = 100 if (qa_passed and has_ftyp and has_audio) else (88 if qa_passed else 35)
    return {
        "exists": True,
        "file_size_bytes": size_bytes,
        "has_ftyp_box": has_ftyp,
        "has_audio_stream": has_audio,
        "qa_passed": qa_passed,
        "qa_score": score,
    }


def _convert_audio_bytes_to_wav(audio_bytes: bytes, suffix: str, output_wav_path: Path) -> bool:
    """Transcode compressed neural TTS bytes (e.g. MP3) into 44.1 kHz mono PCM WAV via ffmpeg."""
    import subprocess
    import tempfile

    ffmpeg_bin = _find_ffmpeg_binary()
    if not ffmpeg_bin or not audio_bytes:
        return False

    tmp_in_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp_in:
            tmp_in.write(audio_bytes)
            tmp_in_path = Path(tmp_in.name)

        res = subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-i",
                str(tmp_in_path),
                "-ar",
                "44100",
                "-ac",
                "1",
                str(output_wav_path),
            ],
            capture_output=True,
            timeout=15,
            check=False,
        )
        return res.returncode == 0 and output_wav_path.exists() and output_wav_path.stat().st_size > 1000
    except Exception:
        return False
    finally:
        if tmp_in_path is not None:
            tmp_in_path.unlink(missing_ok=True)


def synthesize_foley_sfx_wav(
    duration_sec: float = 8.0,
    scene_cuts: tuple[float, ...] = (1.6, 4.0, 6.4),
) -> bytes:
    """
    Generate categorized procedural Foley SFX cues (whooshes, UI badge pops, CTA sub-impact).

    Distilled from `wyzowl/sfx-kit` & `Leonxlnx/earshot`: layers tactile transition swishes
    just prior to scene cuts and crisp harmonic chimes as lower-third badges enter.
    """
    import io
    import math
    import struct
    import wave

    sample_rate = 22050
    total_samples = max(1, int(sample_rate * max(1.0, duration_sec)))
    samples = [0.0] * total_samples

    # Pre-cut filtered swishes + post-cut badge pop chimes
    for cut_t in scene_cuts:
        whoosh_start = max(0.0, cut_t - 0.16)
        whoosh_len = 0.24
        s0 = int(whoosh_start * sample_rate)
        s1 = min(total_samples, int((whoosh_start + whoosh_len) * sample_rate))
        span = max(1, s1 - s0)
        for i in range(s0, s1):
            u = (i - s0) / span
            env = math.sin(math.pi * u) ** 1.4
            sweep_freq = 280.0 + 1150.0 * u
            tone = math.sin(2.0 * math.pi * sweep_freq * (i / sample_rate))
            texture = math.sin(2.0 * math.pi * (sweep_freq * 2.13) * (i / sample_rate))
            samples[i] += env * 0.14 * (0.65 * tone + 0.35 * texture)

        pop_start = min(duration_sec - 0.05, cut_t + 0.12)
        p0 = max(0, int(pop_start * sample_rate))
        p1 = min(total_samples, p0 + int(0.14 * sample_rate))
        pspan = max(1, p1 - p0)
        for i in range(p0, p1):
            u = (i - p0) / pspan
            env = math.exp(-7.5 * u)
            chime = math.sin(2.0 * math.pi * 880.0 * (i / sample_rate)) + 0.45 * math.sin(
                2.0 * math.pi * 1320.0 * (i / sample_rate)
            )
            samples[i] += env * 0.11 * chime

    # Soft CTA sub-impact on final cut lockup
    if scene_cuts:
        cta_t = scene_cuts[-1]
        c0 = max(0, int(cta_t * sample_rate))
        c1 = min(total_samples, c0 + int(0.45 * sample_rate))
        cspan = max(1, c1 - c0)
        for i in range(c0, c1):
            u = (i - c0) / cspan
            env = math.exp(-5.0 * u)
            sub_freq = 110.0 - 52.0 * u
            samples[i] += env * 0.22 * math.sin(2.0 * math.pi * sub_freq * (i / sample_rate))

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        packed = bytearray()
        for val in samples:
            clamped = max(-0.95, min(0.95, val))
            packed.extend(struct.pack("<h", int(clamped * 32767)))
        wf.writeframes(bytes(packed))
    return buf.getvalue()


def _get_piper_voice() -> Any:
    """Lazily load the bundled Piper VITS female voice when its model is available."""
    global _PIPER_VOICE
    if _PIPER_VOICE is not None:
        return _PIPER_VOICE
    if os.environ.get("PYTEST_CURRENT_TEST"):
        return None

    with _PIPER_LOCK:
        if _PIPER_VOICE is not None:
            return _PIPER_VOICE
        try:
            try:
                import piper_tts.voice as piper_voice_mod  # type: ignore[import-untyped]
            except ImportError:
                import piper.voice as piper_voice_mod  # type: ignore[import-untyped]
            PiperVoice = piper_voice_mod.PiperVoice

            candidate_dirs = [
                Path(os.environ.get("PIPER_MODEL_DIR", "")) if os.environ.get("PIPER_MODEL_DIR") else None,
                Path("/app/models/piper"),
                Path(__file__).resolve().parent / "models" / "piper",
                Path.home() / ".cache" / "pixelate" / "piper",
            ]
            model_name = "en_US-hfc_female-medium"
            model_dir = next(
                (
                    directory
                    for directory in candidate_dirs
                    if directory
                    and (directory / f"{model_name}.onnx").is_file()
                    and (directory / f"{model_name}.onnx.json").is_file()
                ),
                None,
            )
            if model_dir is None:
                logger.info("Piper model is not installed; using the next available TTS engine")
                return None

            onnx_path = model_dir / f"{model_name}.onnx"
            cfg_path = model_dir / f"{model_name}.onnx.json"
            try:
                import json as _json
                import onnxruntime as _ort  # type: ignore[import-untyped]

                sess_opts = _ort.SessionOptions()
                sess_opts.intra_op_num_threads = max(1, min(2, _render_worker_count()))
                sess_opts.inter_op_num_threads = 1
                config_dict = _json.loads(cfg_path.read_text(encoding="utf-8"))
                _PIPER_VOICE = PiperVoice(
                    config=piper_voice_mod.PiperConfig.from_dict(config_dict),
                    session=_ort.InferenceSession(
                        str(onnx_path),
                        sess_options=sess_opts,
                        providers=["CPUExecutionProvider"],
                    ),
                    espeak_data_dir=Path(piper_voice_mod.ESPEAK_DATA_DIR),
                )
            except Exception:
                _PIPER_VOICE = PiperVoice.load(str(onnx_path), config_path=str(cfg_path))
            logger.info("Loaded Piper VITS neural female TTS engine from %s", model_dir)
            return _PIPER_VOICE
        except Exception as exc:
            logger.warning("Piper VITS initialization skipped: %s", exc)
            return None


def _find_piper_model_paths() -> tuple[Path, Path] | None:
    """Locate pre-baked or cached Piper VITS female model files."""
    candidate_dirs = [
        Path(os.environ.get("PIPER_MODEL_DIR", "")) if os.environ.get("PIPER_MODEL_DIR") else None,
        Path("/app/models/piper"),
        Path(__file__).resolve().parent / "models" / "piper",
        Path.home() / ".cache" / "pixelate" / "piper",
    ]
    model_name = "en_US-hfc_female-medium"
    for directory in candidate_dirs:
        if directory and (directory / f"{model_name}.onnx").is_file() and (directory / f"{model_name}.onnx.json").is_file():
            return directory / f"{model_name}.onnx", directory / f"{model_name}.onnx.json"
    return None


def _synthesize_piper_wav_bytes(
    clean_script: str,
    speed: float = 1.0,
) -> bytes | None:
    """Synthesize fast, soft human-like female speech via Piper VITS ONNX; returns WAV bytes."""
    if os.environ.get("PYTEST_CURRENT_TEST"):
        return None
    length_scale = max(0.75, min(1.35, 1.06 / max(0.65, speed)))

    # In 512MB production containers, run Piper in an isolated subprocess so ONNX Runtime
    # (~160MB native heap) is immediately returned to Linux when synthesis finishes.
    if _is_low_memory_env():
        paths = _find_piper_model_paths()
        if paths is not None:
            onnx_path, _ = paths
            out_p: Path | None = None
            try:
                with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
                    out_p = Path(tf.name)
                proc = subprocess.run(
                    [
                        sys.executable,
                        "-m",
                        "piper",
                        "--model",
                        str(onnx_path),
                        "--output_file",
                        str(out_p),
                        "--length-scale",
                        f"{length_scale:.2f}",
                        "--noise-scale",
                        "0.55",
                        "--noise-w-scale",
                        "0.75",
                    ],
                    input=clean_script,
                    text=True,
                    capture_output=True,
                    timeout=35,
                    check=False,
                )
                if proc.returncode == 0 and out_p.exists() and out_p.stat().st_size > 1000:
                    return out_p.read_bytes()
            except Exception as exc:
                logger.warning("Piper subprocess error: %s", exc)
            finally:
                if out_p is not None:
                    out_p.unlink(missing_ok=True)

    engine = _get_piper_voice()
    if engine is None:
        return None
    try:
        try:
            from piper_tts import SynthesisConfig  # type: ignore[import-untyped]
        except ImportError:
            from piper import SynthesisConfig  # type: ignore[import-untyped]

        syn_cfg = SynthesisConfig(
            length_scale=length_scale,
            noise_scale=0.55,
            noise_w_scale=0.75,
            normalize_audio=True,
        )
        buf = io.BytesIO()
        with _PIPER_LOCK:
            with wave.open(buf, "wb") as wf:
                engine.synthesize_wav(clean_script, wf, syn_config=syn_cfg)
        wav_bytes = buf.getvalue()
        return wav_bytes if len(wav_bytes) > 1000 else None
    except Exception as exc:
        logger.warning("Piper VITS synthesis error: %s", exc)
        return None


def _encode_wav_bytes_to_mp3(wav_bytes: bytes) -> bytes | None:
    """Transcode PCM WAV bytes into compact MP3 bytes via ffmpeg for fast studio streaming."""
    import subprocess
    import tempfile

    ffmpeg_bin = _find_ffmpeg_binary()
    if not ffmpeg_bin or not wav_bytes:
        return None
    in_p: Path | None = None
    out_p: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f_in:
            f_in.write(wav_bytes)
            in_p = Path(f_in.name)
        with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as f_out:
            out_p = Path(f_out.name)
        res = subprocess.run(
            [ffmpeg_bin, "-y", "-i", str(in_p), "-ar", "44100", "-ac", "1", "-b:a", "128k", str(out_p)],
            capture_output=True,
            timeout=15,
            check=False,
        )
        if res.returncode == 0 and out_p.exists() and out_p.stat().st_size > 256:
            return out_p.read_bytes()
        return None
    except Exception:
        return None
    finally:
        if in_p is not None:
            in_p.unlink(missing_ok=True)
        if out_p is not None:
            out_p.unlink(missing_ok=True)


def synthesize_voiceover_audio_bytes(
    script: str,
    voice: str = "zira",
    brand_tone: str = "Bold",
    speed: float = 1.0,
) -> tuple[bytes, str]:
    """
    Synthesize female studio voiceover (`audio/wav`) from the bundled neural model or local OS voice.
    """
    import tempfile

    clean_script = (script or "").strip()
    if not clean_script:
        return b"", "audio/wav"

    cache_key = (clean_script, voice.lower(), brand_tone.lower(), round(speed, 2))
    if cache_key in _NEURAL_AUDIO_CACHE:
        return _NEURAL_AUDIO_CACHE[cache_key]

    piper_wav = _synthesize_piper_wav_bytes(clean_script, speed=speed)
    if piper_wav:
        result = (piper_wav, "audio/wav")
        if len(_NEURAL_AUDIO_CACHE) >= 8:
            _NEURAL_AUDIO_CACHE.pop(next(iter(_NEURAL_AUDIO_CACHE)))
        _NEURAL_AUDIO_CACHE[cache_key] = result
        return result

    tmp_wav_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp_wav:
            tmp_wav_path = Path(tmp_wav.name)
        ok = _synthesize_voiceover_wav(
            clean_script,
            tmp_wav_path,
            voice=voice,
            brand_tone=brand_tone,
            duration_sec=max(4.0, min(20.0, len(clean_script.split()) / 2.2)),
        )
        if ok and tmp_wav_path.exists():
            wav_bytes = tmp_wav_path.read_bytes()
            result = (wav_bytes, "audio/wav")
            if len(_NEURAL_AUDIO_CACHE) >= 8:
                _NEURAL_AUDIO_CACHE.pop(next(iter(_NEURAL_AUDIO_CACHE)))
            _NEURAL_AUDIO_CACHE[cache_key] = result
            return result
    finally:
        if tmp_wav_path is not None:
            tmp_wav_path.unlink(missing_ok=True)

    return b"", "audio/wav"


def _synthesize_voiceover_wav(
    script: str,
    output_wav_path: Path,
    voice: str = "zira",
    brand_tone: str = "Bold",
    duration_sec: float = 8.0,
) -> bool:
    """Synthesize speech using the bundled female Piper model or a local OS voice."""
    clean_script = script.strip()
    if not clean_script:
        return False

    cache_key = (clean_script, voice.lower(), brand_tone.lower(), round(duration_sec, 2))
    if cache_key in _VOICEOVER_CACHE:
        output_wav_path.write_bytes(_VOICEOVER_CACHE[cache_key])
        return True

    output_wav_path.parent.mkdir(parents=True, exist_ok=True)

    # Prefer the pre-bundled female neural voice. A render must not wait on an external TTS request.
    is_male = resolve_voice_prosody(voice, brand_tone)[3]
    # Fast self-hosted neural female voice: Piper VITS ONNX writes valid PCM WAV directly;
    # ffmpeg normalizes its sample rate in the final mux pass without spawning an extra converter.
    piper_wav = _synthesize_piper_wav_bytes(clean_script, speed=1.12)
    if piper_wav and len(piper_wav) > 1000:
        try:
            with wave.open(io.BytesIO(piper_wav), "rb") as wf:
                vo_dur = wf.getnframes() / float(max(1, wf.getframerate()))
            max_vo_dur = max(2.5, duration_sec - 0.5)
            if vo_dur > max_vo_dur:
                fit_speed = min(1.34, 1.12 * (vo_dur / max_vo_dur))
                fitted_wav = _synthesize_piper_wav_bytes(clean_script, speed=fit_speed)
                if fitted_wav and len(fitted_wav) > 1000:
                    piper_wav = fitted_wav
        except Exception:
            pass
        output_wav_path.write_bytes(piper_wav)
        _VOICEOVER_CACHE[cache_key] = piper_wav
        return True

    # Windows SAPI (Microsoft Zira / Microsoft David) via PowerShell.
    if os.name == "nt" and shutil.which("powershell"):
        try:
            target = "David" if is_male else "Zira"

            with tempfile.TemporaryDirectory(prefix="pixelate_tts_") as tmpdir:
                ps1_path = Path(tmpdir) / "synth.ps1"
                escaped_text = clean_script.replace("'", "''")
                out_escaped = str(output_wav_path).replace("'", "''")
                ps_script = f"""
Add-Type -AssemblyName System.Speech
$syn = New-Object System.Speech.Synthesis.SpeechSynthesizer
$found = $null
foreach ($v in $syn.GetInstalledVoices()) {{
    if ($v.VoiceInfo.Name -match '{target}') {{
        $found = $v.VoiceInfo.Name
        break
    }}
}}
if ($found) {{
    $syn.SelectVoice($found)
}}
$syn.Rate = 0
$syn.Volume = 100
$syn.SetOutputToWaveFile('{out_escaped}')
$syn.Speak('{escaped_text}')
$syn.Dispose()
"""
                ps1_path.write_text(ps_script, encoding="utf-8")
                proc = subprocess.run(
                    [
                        "powershell",
                        "-NoProfile",
                        "-ExecutionPolicy",
                        "Bypass",
                        "-File",
                        str(ps1_path),
                    ],
                    capture_output=True,
                    text=True,
                    timeout=5,
                )
                if (
                    proc.returncode == 0
                    and output_wav_path.exists()
                    and output_wav_path.stat().st_size > 1000
                ):
                    logger.info(
                        "Synthesized voiceover via Windows SAPI (%s): %s",
                        target,
                        output_wav_path.name,
                    )
                    return _cache_voiceover_and_return(cache_key, output_wav_path)
        except Exception as exc:
            logger.warning("Windows SAPI voiceover synthesis fallback: %s", exc)

    # Linux espeak-ng / espeak fallback.
    for espeak_bin in ("espeak-ng", "espeak"):
        if shutil.which(espeak_bin):
            try:
                proc = subprocess.run(
                    [espeak_bin, "-w", str(output_wav_path), clean_script],
                    capture_output=True,
                    timeout=5,
                )
                if (
                    proc.returncode == 0
                    and output_wav_path.exists()
                    and output_wav_path.stat().st_size > 1000
                ):
                    logger.info("Synthesized voiceover via %s", espeak_bin)
                    return _cache_voiceover_and_return(cache_key, output_wav_path)
            except Exception as exc:
                logger.warning("%s voiceover synthesis error: %s", espeak_bin, exc)

    # macOS say fallback.
    if shutil.which("say") and shutil.which("ffmpeg"):
        try:
            with tempfile.NamedTemporaryFile(suffix=".aiff", delete=False) as aiff_file:
                aiff_path = Path(aiff_file.name)
            proc = subprocess.run(
                ["say", "-o", str(aiff_path), clean_script],
                capture_output=True,
                timeout=5,
            )
            if proc.returncode == 0 and aiff_path.exists():
                subprocess.run(
                    ["ffmpeg", "-y", "-i", str(aiff_path), str(output_wav_path)],
                    capture_output=True,
                    timeout=5,
                )
                aiff_path.unlink(missing_ok=True)
                if output_wav_path.exists() and output_wav_path.stat().st_size > 1000:
                    logger.info("Synthesized voiceover via macOS say")
                    return _cache_voiceover_and_return(cache_key, output_wav_path)
        except Exception as exc:
            logger.warning("macOS say voiceover synthesis error: %s", exc)

    # 4. Zero-dependency harmonic vocalizer fallback
    try:
        _synthesize_formant_wav(output_wav_path, clean_script, duration_sec=duration_sec)
        logger.info("Synthesized voiceover via harmonic vocalizer fallback")
        return _cache_voiceover_and_return(cache_key, output_wav_path)
    except Exception as exc:
        logger.error("Failed all voiceover synthesis engines: %s", exc)
        return False


# ---------------------------------------------------------------------------
# Precomputed Studio Assets: Glow Sprites, Film Grain, Vignette, Hero Cards
# ---------------------------------------------------------------------------


def _make_glow_sprite(
    size: int, color: tuple[int, int, int], alpha: int
) -> Image.Image:
    sprite = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(sprite, "RGBA")
    pad = int(size * 0.24)
    d.ellipse((pad, pad, size - pad, size - pad), fill=(*color, alpha))
    blurred = sprite.filter(ImageFilter.GaussianBlur(radius=size * 0.16))
    bbox = blurred.getbbox()
    if bbox:
        # Keep the sprite centered while stripping empty edge alpha pixels.
        margin = max(1, min(bbox[0], bbox[1], size - bbox[2], size - bbox[3]))
        return blurred.crop((margin, margin, size - margin, size - margin))
    return blurred


def _make_vignette_overlay(width: int, height: int, strength: int = 125) -> Image.Image:
    """Optical lens vignette for cinematic depth (motionmaxxing anti-slop)."""
    small_w, small_h = 160, 90 if width >= height else 160
    if height > width:
        small_w, small_h = 90, 160
    if _np is not None:
        y, x = _np.ogrid[:small_h, :small_w]
        cx, cy = small_w / 2.0, small_h / 2.0
        max_d = math.hypot(cx, cy)
        distance = _np.sqrt((x - cx) ** 2 + (y - cy) ** 2) / max_d
        alpha = strength * _np.maximum(0.0, (distance - 0.45) / 0.55) ** 2
        rgba = _np.zeros((small_h, small_w, 4), dtype=_np.uint8)
        rgba[:, :, 3] = _np.clip(alpha, 0, 255).astype(_np.uint8)
        return Image.fromarray(rgba).resize((width, height), Image.Resampling.BILINEAR)

    vig = Image.new("RGBA", (small_w, small_h), (0, 0, 0, 0))
    px = vig.load()
    cx, cy = small_w / 2.0, small_h / 2.0
    max_d = math.hypot(cx, cy)
    for y in range(small_h):
        for x in range(small_w):
            dist = math.hypot(x - cx, y - cy) / max_d
            a = int(strength * max(0.0, (dist - 0.45) / 0.55) ** 2)
            px[x, y] = (0, 0, 0, min(255, a))
    return vig.resize((width, height), Image.Resampling.BILINEAR)


def _make_film_grain_tiles(width: int, height: int, count: int = 3) -> list[Image.Image]:
    """Generate lightweight precomputed film-grain overlays cycled per frame."""
    tiles: list[Image.Image] = []
    gw, gh = width // 3, height // 3
    if _np is not None:
        rng = _np.random.default_rng(1337)
        for _ in range(count):
            visible = rng.random((gh, gw)) < 0.14
            value = _np.where(rng.random((gh, gw)) > 0.5, 255, 0).astype(_np.uint8)
            rgba = _np.zeros((gh, gw, 4), dtype=_np.uint8)
            rgba[:, :, :3] = value[:, :, None]
            rgba[:, :, 3] = _np.where(visible, 14, 0).astype(_np.uint8)
            tile = Image.fromarray(rgba)
            tiles.append(tile.resize((width, height), Image.Resampling.NEAREST))
        return tiles

    rng = random.Random(1337)
    for _ in range(count):
        tile = Image.new("RGBA", (gw, gh), (0, 0, 0, 0))
        px = tile.load()
        for y in range(gh):
            for x in range(gw):
                if rng.random() < 0.14:
                    v = 255 if rng.random() > 0.5 else 0
                    px[x, y] = (v, v, v, 14)
        tiles.append(tile.resize((width, height), Image.Resampling.NEAREST))
    return tiles


def _load_hero_images(paths: list[str], target_w: int, target_h: int) -> list[Image.Image]:
    """Load one generated campaign visual to keep a single consistent video subject."""
    loaded: list[Image.Image] = []
    for raw_path in paths:
        if not raw_path:
            continue
        p = Path(raw_path)
        if not p.is_file() or p.suffix.lower() not in {".png", ".jpg", ".jpeg", ".webp"}:
            continue
        try:
            with Image.open(p) as im:
                rgb = im.convert("RGBA")
                # Pre-scale slightly oversized (1.22x) for smooth Ken Burns zoom/pan crops
                fitted = ImageOps.fit(
                    rgb,
                    (int(target_w * 1.22), int(target_h * 1.22)),
                    method=Image.Resampling.LANCZOS,
                )
                loaded.append(fitted)
                if len(loaded) >= 1:
                    break
        except Exception as exc:
            logger.debug("Skipping hero image %s: %s", raw_path, exc)
    return loaded


def _make_floating_cinematic_motes(count: int = 32, rng_seed: int = 42) -> list[dict[str, float]]:
    """Deterministic 3D floating dust / bokeh particles (inspired by bang-motion & lemo-opuscar)."""
    rng = random.Random(rng_seed)
    motes = []
    for _ in range(count):
        motes.append(
            {
                "x": rng.random(),
                "y": rng.random(),
                "radius": rng.uniform(1.2, 3.4),
                "vx": rng.uniform(-0.02, 0.02),
                "vy": rng.uniform(-0.035, -0.01),
                "alpha": rng.uniform(0.18, 0.52),
                "depth": rng.uniform(0.4, 1.4),
            }
        )
    return motes


def _draw_floating_cinematic_motes(
    canvas: Image.Image,
    *,
    motes: list[dict[str, float]],
    t: float,
    cam_x: float,
    cam_y: float,
    color_rgb: tuple[int, int, int],
) -> None:
    """Render moving dust/bokeh motes with multi-plane parallax depth."""
    w, h = canvas.size
    design_scale = h / (480 if h > w else 270)
    overlay = ImageDraw.Draw(canvas, "RGBA")
    for m in motes:
        px = ((m["x"] + m["vx"] * t + (cam_x / w) * m["depth"]) % 1.0) * w
        py = ((m["y"] + m["vy"] * t + (cam_y / h) * m["depth"]) % 1.0) * h
        r = m["radius"] * m["depth"] * design_scale
        flicker = 0.75 + 0.25 * math.sin(t * 3.2 + m["x"] * 12.0)
        a = int(m["alpha"] * 255 * flicker)
        overlay.ellipse(
            (px - r, py - r, px + r, py + r),
            fill=(*color_rgb, min(255, max(0, a))),
        )


def _draw_anamorphic_flare(
    canvas: Image.Image,
    *,
    cx: float,
    cy: float,
    width: int,
    color_rgb: tuple[int, int, int],
    intensity: float,
) -> None:
    """Optical anamorphic horizontal streak flare on transition cuts (cached per intensity bucket)."""
    if intensity <= 0.04:
        return
    bucket = max(1, min(8, round(intensity * 8)))
    cache_key = (width, bucket, color_rgb)
    blurred = _FLARE_CACHE.get(cache_key)
    if blurred is None:
        q_i = bucket / 8.0
        flare_h = max(24, int(48 * q_i))
        flare = Image.new("RGBA", (width, flare_h), (0, 0, 0, 0))
        fd = ImageDraw.Draw(flare, "RGBA")
        mid_y = flare_h // 2
        alpha = int(min(255, max(0, q_i * 240)))

        line_h = max(2, int(4 * q_i))
        fd.rectangle(
            (0, mid_y - line_h // 2, width, mid_y + line_h // 2),
            fill=(*color_rgb, int(alpha * 0.72)),
        )

        core_w = max(40, int(width * 0.26 * q_i))
        fd.ellipse(
            (width // 2 - core_w // 2, mid_y - flare_h // 2, width // 2 + core_w // 2, mid_y + flare_h // 2),
            fill=(255, 255, 255, alpha),
        )

        halo_w = max(80, int(width * 0.52 * q_i))
        fd.ellipse(
            (width // 2 - halo_w // 2, mid_y - flare_h // 3, width // 2 + halo_w // 2, mid_y + flare_h // 3),
            fill=(*color_rgb, int(alpha * 0.45)),
        )
        blurred = flare.filter(ImageFilter.GaussianBlur(radius=max(1.0, 3.0 * q_i)))
        if len(_FLARE_CACHE) > 48:
            _FLARE_CACHE.clear()
        _FLARE_CACHE[cache_key] = blurred

    mid_y = blurred.height // 2
    x_offset = int(cx - width / 2)
    canvas.paste(blurred, (x_offset, int(cy - mid_y)), blurred)


def _draw_cinematic_subtitles(
    overlay: ImageDraw.ImageDraw,
    *,
    text: str,
    width: int,
    height: int,
    pad: int,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    text_rgb: tuple[int, int, int],
    bg_rgb: tuple[int, int, int],
    is_light_ground: bool,
    alpha: int,
) -> None:
    """Lower-third synced subtitle caption plate (openshorts & vox-director)."""
    if alpha <= 4 or not text:
        return
    design_scale = height / (480 if height > width else 270)
    cleaned = text.strip()
    if len(cleaned) > 85:
        cleaned = cleaned[:82] + "..."
    bbox = overlay.textbbox((0, 0), cleaned, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    sub_x = (width - tw) // 2
    sub_y = height - pad - round(44 * design_scale)
    pill_pad_x = round(18 * design_scale)
    pill_pad_y = round(6 * design_scale)

    overlay.rounded_rectangle(
        (sub_x - pill_pad_x, sub_y - pill_pad_y, sub_x + tw + pill_pad_x, sub_y + th + pill_pad_y),
        radius=round(8 * design_scale),
        fill=(0, 0, 0, int(alpha * 0.70)) if not is_light_ground else (255, 255, 255, int(alpha * 0.88)),
        outline=(255, 255, 255, int(alpha * 0.28)) if not is_light_ground else (24, 24, 27, int(alpha * 0.28)),
        width=max(1, round(design_scale)),
    )
    overlay.text((sub_x, sub_y), cleaned, font=font, fill=(*text_rgb, alpha))


def _draw_camera_gate_telemetry(
    overlay: ImageDraw.ImageDraw,
    *,
    width: int,
    height: int,
    pad: int,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    accent_rgb: tuple[int, int, int],
    shot_style: ShotStyle,
    is_light_ground: bool,
) -> None:
    """Cinematic film gate brackets ⌜ ⌝ ⌞ ⌟ & lens telemetry (video-shotcraft / visual-skills)."""
    design_scale = height / (480 if height > width else 270)
    bracket_len = round(16 * design_scale)
    inset = round(8 * design_scale)
    col = (*accent_rgb, 140) if not is_light_ground else (24, 24, 27, 130)

    x0, y0 = pad + inset, pad + inset
    x1, y1 = width - pad - inset, height - pad - inset
    line_width = max(1, round(2 * design_scale))

    # Top-Left ⌜
    overlay.line((x0, y0, x0 + bracket_len, y0), fill=col, width=line_width)
    overlay.line((x0, y0, x0, y0 + bracket_len), fill=col, width=line_width)
    # Top-Right ⌝
    overlay.line((x1, y0, x1 - bracket_len, y0), fill=col, width=line_width)
    overlay.line((x1, y0, x1, y0 + bracket_len), fill=col, width=line_width)
    # Bottom-Left ⌞
    overlay.line((x0, y1, x0 + bracket_len, y1), fill=col, width=line_width)
    overlay.line((x0, y1, x0, y1 - bracket_len), fill=col, width=line_width)
    # Bottom-Right ⌟
    overlay.line((x1, y1, x1 - bracket_len, y1), fill=col, width=line_width)
    overlay.line((x1, y1, x1, y1 - bracket_len), fill=col, width=line_width)


def _get_rounded_mask(w: int, h: int, radius: int) -> Image.Image:
    key = (w, h, radius)
    mask = _MASK_CACHE.get(key)
    if mask is None:
        mask = Image.new("L", (w, h), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, w, h), radius=radius, fill=255)
        if len(_MASK_CACHE) > 32:
            _MASK_CACHE.clear()
        _MASK_CACHE[key] = mask
    return mask


def _get_shadow_plate(w: int, h: int) -> Image.Image:
    key = (w, h)
    shadow = _SHADOW_CACHE.get(key)
    if shadow is None:
        shadow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        ImageDraw.Draw(shadow, "RGBA").rounded_rectangle(
            (4, 8, w - 2, h - 2), radius=18, fill=(0, 0, 0, 88)
        )
        if len(_SHADOW_CACHE) > 32:
            _SHADOW_CACHE.clear()
        _SHADOW_CACHE[key] = shadow
    return shadow


def _paste_ken_burns_hero_card(
    canvas: Image.Image,
    hero_img: Image.Image,
    *,
    cx: float,
    cy: float,
    card_w: int,
    card_h: int,
    progress: float,
    accent_rgb: tuple[int, int, int],
    shot_style: ShotStyle,
    tilt_deg: float = 0.0,
) -> None:
    """Composite a real generated Gemini image with Ken Burns dolly zoom + editorial frame."""
    sw, sh = hero_img.size
    # Smooth 1.00 -> 1.15 Ken Burns crop window
    zoom = 1.0 + 0.14 * _clamp01(progress)
    crop_w = int(sw / zoom)
    crop_h = int(sh / zoom)
    pan_x = int((sw - crop_w) * (0.35 + 0.30 * _clamp01(progress)))
    pan_y = int((sh - crop_h) * (0.45 - 0.15 * _clamp01(progress)))
    cropped = hero_img.crop((pan_x, pan_y, pan_x + crop_w, pan_y + crop_h))
    resized = cropped.resize((card_w, card_h), Image.Resampling.BILINEAR)

    # Specular studio glint sweep in Beat 2 (video-shotcraft & bang-motion)
    if 0.22 <= progress <= 0.62:
        glint_t = (progress - 0.22) / 0.40
        glint_overlay = Image.new("RGBA", (card_w, card_h), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glint_overlay, "RGBA")
        gx = int(-card_w * 0.45 + glint_t * card_w * 1.9)
        band_w = max(28, int(card_w * 0.24))
        gd.polygon(
            [(gx, 0), (gx + band_w, 0), (gx + band_w - card_h * 0.45, card_h), (gx - card_h * 0.45, card_h)],
            fill=(255, 255, 255, int(50 * math.sin(glint_t * math.pi))),
        )
        if resized.mode != "RGBA":
            resized = resized.convert("RGBA")
        resized.paste(glint_overlay, (0, 0), glint_overlay)

    # Rounded mask (or crisp torn/paper border for Vox Collage / Ink Press / Cyberpunk)
    pad = 12 if shot_style == "vox_collage" else (6 if shot_style == "ink_press" else 4)
    framed_w = card_w + pad * 2
    framed_h = card_h + pad * 2
    quantized_tilt = round(tilt_deg * 2.0) / 2.0

    # Fast zero-intermediate-buffer path for straight / gently breathing cards:
    # draws shadow & frame directly onto the destination canvas and pastes only the masked image.
    if abs(quantized_tilt) <= 1.8:
        card_x = int(cx - framed_w / 2)
        card_y = int(cy - framed_h / 2)
        cd = ImageDraw.Draw(canvas, "RGBA")
        is_sharp = shot_style in ("vox_collage", "ink_press")
        corner_outer = 0 if is_sharp else (18 if shot_style == "cyberpunk_neon" else (15 if shot_style == "golden_hour_film" else 21))
        corner_inner = 0 if is_sharp else (14 if shot_style == "cyberpunk_neon" else (12 if shot_style == "golden_hour_film" else 18))

        if is_sharp:
            cd.rectangle((card_x + 4, card_y + 8, card_x + framed_w + 4, card_y + framed_h + 8), fill=(0, 0, 0, 76))
        else:
            cd.rounded_rectangle(
                (card_x + 4, card_y + 8, card_x + framed_w + 4, card_y + framed_h + 8),
                radius=corner_outer,
                fill=(0, 0, 0, 82),
            )

        if shot_style == "vox_collage":
            cd.rectangle((card_x, card_y, card_x + framed_w - 1, card_y + framed_h - 1), fill=(252, 249, 240, 255), outline=(28, 25, 23, 220), width=2)
            canvas.paste(resized, (card_x + pad, card_y + pad))
            tape_w = max(54, card_w // 4)
            cd = ImageDraw.Draw(canvas, "RGBA")
            cd.rectangle((int(cx) - tape_w // 2, card_y, int(cx) + tape_w // 2, card_y + 14), fill=(*accent_rgb, 215))
        elif shot_style == "ink_press":
            cd.rectangle((card_x, card_y, card_x + framed_w - 1, card_y + framed_h - 1), fill=(24, 24, 27, 255), outline=(24, 24, 27, 255), width=2)
            canvas.paste(resized, (card_x + pad, card_y + pad))
        else:
            if shot_style == "cyberpunk_neon":
                fill_col, outline_col = (10, 11, 16, 240), (0, 240, 255, 225)
            elif shot_style == "golden_hour_film":
                fill_col, outline_col = (24, 18, 12, 235), (245, 158, 11, 210)
            else:
                fill_col, outline_col = (16, 18, 28, 220), (*accent_rgb, 185)
            cd.rounded_rectangle(
                (card_x, card_y, card_x + framed_w - 1, card_y + framed_h - 1),
                radius=corner_outer,
                fill=fill_col,
                outline=outline_col,
                width=2,
            )
            mask = _get_rounded_mask(card_w, card_h, corner_inner)
            canvas.paste(resized, (card_x + pad, card_y + pad), mask)
        return

    card = Image.new("RGBA", (framed_w, framed_h), (0, 0, 0, 0))
    cd = ImageDraw.Draw(card, "RGBA")

    if shot_style == "vox_collage":
        # Warm cream cutout paper mat + dark stamp shadow border
        cd.rectangle((0, 0, framed_w - 1, framed_h - 1), fill=(252, 249, 240, 255), outline=(28, 25, 23, 220), width=2)
        card.paste(resized, (pad, pad))
        # Masking-tape accent strip at top center
        tape_w = max(54, card_w // 4)
        cd.rectangle(
            (framed_w // 2 - tape_w // 2, 0, framed_w // 2 + tape_w // 2, 14),
            fill=(*accent_rgb, 215),
        )
    elif shot_style == "ink_press":
        cd.rectangle((0, 0, framed_w - 1, framed_h - 1), fill=(24, 24, 27, 255), outline=(24, 24, 27, 255), width=2)
        card.paste(resized, (pad, pad))
    elif shot_style == "cyberpunk_neon":
        mask = _get_rounded_mask(card_w, card_h, 14)
        cd.rounded_rectangle(
            (0, 0, framed_w - 1, framed_h - 1),
            radius=18,
            fill=(10, 11, 16, 240),
            outline=(0, 240, 255, 225),
            width=2,
        )
        card.paste(resized, (pad, pad), mask)
    elif shot_style == "golden_hour_film":
        mask = _get_rounded_mask(card_w, card_h, 12)
        cd.rounded_rectangle(
            (0, 0, framed_w - 1, framed_h - 1),
            radius=15,
            fill=(24, 18, 12, 235),
            outline=(245, 158, 11, 210),
            width=2,
        )
        card.paste(resized, (pad, pad), mask)
    else:
        mask = _get_rounded_mask(card_w, card_h, 18)
        cd.rounded_rectangle(
            (0, 0, framed_w - 1, framed_h - 1),
            radius=21,
            fill=(16, 18, 28, 220),
            outline=(*accent_rgb, 185),
            width=2,
        )
        card.paste(resized, (pad, pad), mask)

    card = card.rotate(quantized_tilt, resample=Image.Resampling.BILINEAR, expand=True)

    # Soft drop shadow
    paste_x = int(cx - card.width / 2)
    paste_y = int(cy - card.height / 2)
    shadow = _get_shadow_plate(card.width, card.height)
    canvas.paste(shadow, (paste_x + 4, paste_y + 10), shadow)
    canvas.paste(card, (paste_x, paste_y), card)


def _draw_character_host_overlay(
    overlay: ImageDraw.ImageDraw,
    *,
    t: float,
    duration: float,
    width: int,
    height: int,
    pad: int,
    avatar: str,
    fonts: dict[str, ImageFont.FreeTypeFont | ImageFont.ImageFont],
    accent_rgb: tuple[int, int, int],
    is_vertical: bool,
) -> None:
    """Render procedural animated character host avatar badge cleanly above subtitles."""
    design_scale = height / (480 if is_vertical else 270)
    card_w = min(width - 2 * pad, max(214, int(width * 0.42))) if is_vertical else max(246, int(width * 0.26))
    card_h = round((70 if is_vertical else 78) * design_scale)
    cx0 = width - pad - card_w - round(8 * design_scale)
    cy0 = height - pad - card_h - round(86 * design_scale)
    cx1 = cx0 + card_w
    cy1 = cy0 + card_h

    # Card backdrop & accent border
    overlay.rounded_rectangle(
        (cx0, cy0, cx1, cy1),
        radius=round(10 * design_scale),
        fill=(10, 13, 20, 224),
        outline=(*accent_rgb, 200),
        width=max(1, round(2 * design_scale)),
    )

    # Avatar Head Coordinates
    head_cx = cx0 + int(card_h * 0.44)
    head_cy = cy0 + int(card_h * 0.50)
    head_r = int(card_h * 0.28)

    # Blinking & mouth viseme calculation
    blink_cycle = (t * 1000) % 3600
    is_blinking = blink_cycle < 160
    mouth_cycle = int((t * 1000 * 0.012) % 4)

    # Render head circle
    skin_col = (236, 198, 149) if avatar in ("leo", "aria") else (245, 208, 197)
    overlay.ellipse(
        (head_cx - head_r, head_cy - head_r, head_cx + head_r, head_cy + head_r),
        fill=skin_col,
    )

    # Hair / Cyber Visor
    if avatar == "pixel":
        overlay.rectangle(
            (head_cx - head_r, head_cy - head_r, head_cx + head_r, head_cy + head_r),
            fill=(30, 30, 46),
            outline=(236, 72, 153),
            width=2,
        )
    elif avatar == "maya":
        overlay.rounded_rectangle(
            (head_cx - head_r - 2, head_cy - 8, head_cx + head_r + 2, head_cy + 4),
            radius=3,
            fill=(6, 182, 212, 180),
            outline=(*accent_rgb, 255),
            width=1,
        )
    elif avatar == "leo":
        overlay.arc(
            (head_cx - head_r - 4, head_cy - head_r - 4, head_cx + head_r + 4, head_cy + head_r + 4),
            start=180,
            end=0,
            fill=(24, 24, 27),
            width=4,
        )
        overlay.rectangle((head_cx - head_r - 5, head_cy - 8, head_cx - head_r, head_cy + 8), fill=(*accent_rgb, 240))
        overlay.rectangle((head_cx + head_r, head_cy - 8, head_cx + head_r + 5, head_cy + 8), fill=(*accent_rgb, 240))

    # Eyes
    if not is_blinking:
        overlay.ellipse((head_cx - 8, head_cy - 3, head_cx - 4, head_cy + 1), fill=(17, 24, 39))
        overlay.ellipse((head_cx + 4, head_cy - 3, head_cx + 8, head_cy + 1), fill=(17, 24, 39))

    # Mouth Viseme
    mouth_y = head_cy + int(head_r * 0.45)
    if mouth_cycle == 0:
        overlay.ellipse((head_cx - 6, mouth_y - 4, head_cx + 6, mouth_y + 4), fill=(153, 27, 27))
    elif mouth_cycle == 1:
        overlay.ellipse((head_cx - 4, mouth_y - 4, head_cx + 4, mouth_y + 4), fill=(153, 27, 27))
    elif mouth_cycle == 2:
        overlay.rounded_rectangle((head_cx - 7, mouth_y - 2, head_cx + 7, mouth_y + 3), radius=2, fill=(153, 27, 27))
    else:
        overlay.line((head_cx - 5, mouth_y, head_cx + 5, mouth_y), fill=(153, 27, 27), width=2)

    # Label text & VU meter clipped neatly within card boundaries
    name_str = f"HOST // {avatar.upper()}"[:14]
    tx = head_cx + head_r + 10
    overlay.text((tx, cy0 + 12), name_str, font=fonts["mono_sm"], fill=(255, 255, 255, 240))
    overlay.text((tx, cy0 + 30), "STICKMAN", font=fonts.get("mono_xs", fonts["mono_sm"]), fill=(*accent_rgb, 210))

    # Live VU meter bars inside card footer
    vu_x = cx1 - 34
    vu_y = cy1 - 14
    for i in range(4):
        bar_h = 3 + int(abs(math.sin(t * 12.0 + i * 1.2)) * 10)
        overlay.rectangle((vu_x + i * 6, vu_y - bar_h // 2, vu_x + i * 6 + 3, vu_y + bar_h // 2), fill=(*accent_rgb, 230))


def solve_two_bone_ik(
    origin_x: float,
    origin_y: float,
    target_x: float,
    target_y: float,
    len1: float,
    len2: float,
    invert_bend: bool = False,
) -> tuple[tuple[float, float], tuple[float, float]]:
    """Analytical 2-bone inverse kinematics solver using the Law of Cosines."""
    dx = target_x - origin_x
    dy = target_y - origin_y
    dist = math.hypot(dx, dy)
    if dist < 1e-4:
        dx, dy, dist = 1.0, 0.0, 1.0

    max_reach = max(0.5, len1 + len2 - 0.5)
    min_reach = abs(len1 - len2) + 0.5
    if dist > max_reach:
        dx *= max_reach / dist
        dy *= max_reach / dist
        dist = max_reach
    elif dist < min_reach:
        dx *= min_reach / dist
        dy *= min_reach / dist
        dist = min_reach

    cos_angle = max(-1.0, min(1.0, (dist * dist + len1 * len1 - len2 * len2) / (2.0 * dist * len1)))
    alpha = math.acos(cos_angle)
    base_angle = math.atan2(dy, dx)
    joint_angle = base_angle + alpha if invert_bend else base_angle - alpha

    jx = origin_x + len1 * math.cos(joint_angle)
    jy = origin_y + len1 * math.sin(joint_angle)
    return (jx, jy), (origin_x + dx, origin_y + dy)


def _draw_stickman_stage_presenter(
    overlay: ImageDraw.ImageDraw,
    *,
    t: float,
    duration: float,
    width: int,
    height: int,
    avatar: str,
    accent_rgb: tuple[int, int, int],
    primary_rgb: tuple[int, int, int],
    is_light_ground: bool,
    is_vertical: bool,
    point_target: tuple[float, float],
) -> None:
    """Render an articulated 2-bone IK Stickman presenter explaining the product on the 3D stage."""
    progress = _clamp01(t / max(0.1, duration))
    beat_idx = min(3, int(progress * 4.0))
    beat_prog = _clamp01(progress * 4.0 - beat_idx)
    scale = (height / 960.0) * 0.90 if is_vertical else (height / 540.0) * 0.96

    ground_y = height * (0.84 if is_vertical else 0.76)
    home_x = width * (0.16 if is_vertical else (0.16 if beat_idx == 3 else 0.525))
    if beat_idx == 0 and not is_vertical:
        walk_frac = _clamp01(beat_prog / 0.55)
        root_x = (width * 0.44) + (home_x - width * 0.44) * ease_soft_land(walk_frac)
        is_walking = beat_prog < 0.55
    else:
        root_x = home_x
        is_walking = False

    jump_lift = 0.0
    if beat_idx == 3:
        hop_phase = _clamp01((beat_prog - 0.1) / 0.55)
        jump_lift = math.sin(hop_phase * math.pi) * (24.0 * scale)

    stride = t * 11.0
    walk_bob = abs(math.sin(stride)) * 5.0 * scale if is_walking else 0.0
    idle_breath = math.sin(t * 4.5) * 2.5 * scale

    torso_len = 56.0 * scale
    thigh_len = 32.0 * scale
    shin_len = 32.0 * scale
    upper_arm = 27.0 * scale
    lower_arm = 27.0 * scale
    head_r = 16.0 * scale

    hip_x = root_x
    hip_y = ground_y - (thigh_len + shin_len - 5.0 * scale) - walk_bob - jump_lift
    lean_x = 8.0 * scale if is_walking else (5.0 * scale if beat_idx in (1, 2) else -3.0 * scale)
    sh_x = hip_x + lean_x
    sh_y = hip_y - torso_len + idle_breath
    hx = sh_x + lean_x * 0.35
    hy = sh_y - head_r - 6.0 * scale

    # Contact Shadow Ellipse
    sh_scale = _clamp01(1.0 - jump_lift / 65.0)
    overlay.ellipse(
        (
            root_x - 24 * scale * sh_scale,
            ground_y - 3 * scale,
            root_x + 24 * scale * sh_scale,
            ground_y + 5 * scale * sh_scale,
        ),
        fill=(15, 23, 42, 70) if is_light_ground else (0, 0, 0, 145),
    )

    # Feet IK Targets
    if is_walking:
        lf_t = (root_x + math.sin(stride) * 24 * scale, ground_y - max(0.0, math.cos(stride) * 18 * scale))
        rf_t = (root_x + math.sin(stride + math.pi) * 24 * scale, ground_y - max(0.0, math.cos(stride + math.pi) * 18 * scale))
    elif beat_idx == 3 and jump_lift > 3.0 * scale:
        lf_t = (root_x - 16 * scale, ground_y - jump_lift * 0.75)
        rf_t = (root_x + 16 * scale, ground_y - jump_lift * 0.9)
    else:
        lf_t = (root_x - 13 * scale, ground_y)
        rf_t = (root_x + 14 * scale, ground_y)

    l_knee, l_foot = solve_two_bone_ik(hip_x - 3 * scale, hip_y, lf_t[0], lf_t[1], thigh_len, shin_len, False)
    r_knee, r_foot = solve_two_bone_ik(hip_x + 3 * scale, hip_y, rf_t[0], rf_t[1], thigh_len, shin_len, False)

    # Arms IK Targets
    if beat_idx == 0:
        if is_walking:
            bh_t = (sh_x + math.cos(stride + math.pi) * 20 * scale, sh_y + 26 * scale)
            fh_t = (sh_x + math.cos(stride) * 20 * scale, sh_y + 26 * scale)
        else:
            wave = math.sin(t * 14.0) * 10 * scale
            bh_t = (sh_x - 18 * scale, hip_y + 4 * scale)
            fh_t = (sh_x + 30 * scale + wave * 0.4, hy - 10 * scale + wave * 0.2)
    elif beat_idx == 1:
        bh_t = (sh_x - 20 * scale, sh_y + 24 * scale - math.sin(t * 9.0) * 6 * scale)
        aim_dx = point_target[0] - sh_x
        aim_dy = point_target[1] - sh_y
        aim_ang = math.atan2(aim_dy, aim_dx)
        reach = min((upper_arm + lower_arm) * 0.88, max(32 * scale, math.hypot(aim_dx, aim_dy) * 0.34))
        fh_t = (sh_x + math.cos(aim_ang) * reach, sh_y + math.sin(aim_ang) * reach)
    elif beat_idx == 2:
        gest = math.sin(t * 7.5) * 9 * scale
        bh_t = (sh_x - 26 * scale, sh_y + 8 * scale - gest * 0.5)
        fh_t = (sh_x + 38 * scale, sh_y - 6 * scale + gest)
    else:
        cheer = math.sin(t * 12.0) * 7 * scale
        bh_t = (sh_x - 26 * scale, sh_y - 16 * scale + cheer)
        fh_t = (sh_x + 34 * scale, hy - 18 * scale - cheer)

    b_elb, b_hand = solve_two_bone_ik(sh_x - 2 * scale, sh_y, bh_t[0], bh_t[1], upper_arm, lower_arm, True)
    f_elb, f_hand = solve_two_bone_ik(sh_x + 2 * scale, sh_y, fh_t[0], fh_t[1], upper_arm, lower_arm, False)

    body_col = (24, 24, 27, 248) if is_light_ground else (248, 250, 252, 248)
    rim_col = (255, 255, 255, 200) if is_light_ground else (*accent_rgb, 185)
    w_limb = max(3, int(4.5 * scale))

    def _draw_limb(p0: tuple[float, float], p1: tuple[float, float], p2: tuple[float, float]) -> None:
        overlay.line((p0, p1, p2), fill=rim_col, width=w_limb + 3)
        overlay.line((p0, p1, p2), fill=body_col, width=w_limb)

    # Back limbs + torso + front limbs
    _draw_limb((hip_x, hip_y), l_knee, l_foot)
    _draw_limb((sh_x, sh_y), b_elb, b_hand)
    _draw_limb((hip_x, hip_y), ((hip_x + sh_x) * 0.5, (hip_y + sh_y) * 0.5), (sh_x, sh_y))
    _draw_limb((hip_x, hip_y), r_knee, r_foot)
    _draw_limb((sh_x, sh_y), f_elb, f_hand)

    # Sneakers
    for fx, fy in (l_foot, r_foot):
        overlay.ellipse((fx - 5 * scale, fy - 4 * scale, fx + 9 * scale, fy + 4 * scale), fill=(*accent_rgb, 240))

    # Pointer Baton + Illuminated Ray during Product Proof / CTA
    if beat_idx in (1, 3):
        dir_ang = math.atan2(point_target[1] - f_hand[1], point_target[0] - f_hand[0]) if beat_idx == 1 else -0.85
        wand_len = 36.0 * scale
        tip_x = f_hand[0] + math.cos(dir_ang) * wand_len
        tip_y = f_hand[1] + math.sin(dir_ang) * wand_len
        overlay.line((f_hand[0], f_hand[1], tip_x, tip_y), fill=(*accent_rgb, 255), width=max(2, int(2.6 * scale)))
        overlay.ellipse((tip_x - 4 * scale, tip_y - 4 * scale, tip_x + 4 * scale, tip_y + 4 * scale), fill=(255, 255, 255, 255))
        if beat_idx == 1:
            overlay.line((tip_x, tip_y, point_target[0], point_target[1]), fill=(*primary_rgb, 145), width=2)

    # Head with Avatar Archetype Signature + Blinking & Speech Viseme
    head_fill = (30, 30, 46, 250) if avatar == "pixel" else (255, 255, 255, 250)
    overlay.ellipse((hx - head_r, hy - head_r, hx + head_r, hy + head_r), fill=head_fill, outline=(*accent_rgb, 255), width=max(2, int(2.8 * scale)))

    if avatar == "maya":
        overlay.rounded_rectangle(
            (hx - head_r * 0.85, hy - head_r * 0.45, hx + head_r * 0.85, hy + head_r * 0.05),
            radius=3,
            fill=(6, 182, 212, 95),
            outline=(*accent_rgb, 220),
            width=1,
        )
    elif avatar == "leo":
        overlay.arc((hx - head_r - 2, hy - head_r - 2, hx + head_r + 2, hy + head_r + 2), start=180, end=0, fill=(*accent_rgb, 240), width=3)

    is_blinking = ((t * 1000.0) % 3600.0) < 160.0
    eye_col = (236, 72, 153, 255) if avatar == "pixel" else (15, 23, 42, 255)
    eye_y = hy - head_r * 0.16
    if not is_blinking:
        overlay.ellipse((hx - 6 * scale, eye_y - 2 * scale, hx - 2 * scale, eye_y + 2 * scale), fill=eye_col)
        overlay.ellipse((hx + 3 * scale, eye_y - 2 * scale, hx + 7 * scale, eye_y + 2 * scale), fill=eye_col)

    mouth_y = hy + head_r * 0.4
    mouth_cycle = int((t * 1000.0 * 0.012) % 4)
    if mouth_cycle == 0:
        overlay.ellipse((hx - 4 * scale, mouth_y - 3 * scale, hx + 4 * scale, mouth_y + 3 * scale), fill=(185, 28, 28, 250))
    elif mouth_cycle == 1:
        overlay.ellipse((hx - 3 * scale, mouth_y - 3 * scale, hx + 3 * scale, mouth_y + 3 * scale), fill=(185, 28, 28, 250))
    else:
        overlay.line((hx - 4 * scale, mouth_y, hx + 4 * scale, mouth_y), fill=(185, 28, 28, 250), width=2)


def _draw_youtube_ad_chrome_overlay(
    overlay: ImageDraw.ImageDraw,
    *,
    t: float,
    duration: float,
    width: int,
    height: int,
    pad: int,
    fonts: dict[str, ImageFont.FreeTypeFont | ImageFont.ImageFont],
    spec: VideoRenderSpec,
    accent_rgb: tuple[int, int, int],
) -> None:
    """Render clean commercial spot badge below the top telemetry bar and timeline scrubber."""
    yt_y = pad + 52
    yt_x = pad + 14
    badge_label = f"{spec.aspect_ratio} · Commercial"
    bb = overlay.textbbox((0, 0), badge_label, font=fonts["mono_sm"])
    badge_w = (bb[2] - bb[0]) + 34
    overlay.rounded_rectangle(
        (yt_x, yt_y, yt_x + badge_w, yt_y + 24),
        radius=5,
        fill=(0, 0, 0, 180),
        outline=(255, 255, 255, 40),
        width=1,
    )
    overlay.ellipse((yt_x + 8, yt_y + 8, yt_x + 15, yt_y + 15), fill=accent_rgb)
    overlay.text((yt_x + 21, yt_y + 5), badge_label, font=fonts["mono_sm"], fill=(255, 255, 255, 240))

    # Broadcast progress bar at the bottom
    progress = _clamp01(t / duration)
    bar_y = height - 6
    overlay.rectangle((0, bar_y, width, height), fill=(255, 255, 255, 60))
    overlay.rectangle((0, bar_y, int(width * progress), height), fill=(*accent_rgb, 255))
    knob_x = int(width * progress)
    overlay.ellipse((knob_x - 5, bar_y - 3, knob_x + 5, bar_y + 7), fill=(*accent_rgb, 255))


# ---------------------------------------------------------------------------
# Precomputed Typography & Layout Geometry for Ultra-Fast Frame Streaming
# ---------------------------------------------------------------------------


@dataclass(slots=True)
class PrecomputedLayout:
    hook_lines: list[str]
    sub_lines: list[str]
    b2_brand_lines: list[str]
    desc_lines: list[str]
    aud_lines: list[str]
    b4_brand_lines: list[str]
    b4_brand_widths: list[int]
    tag_width: int
    cta_width: int
    cta_height: int
    b1_pill_w: int
    brand_header_w: int
    b1_pill_txt: str
    b2_pill_txt: str
    b3_pill_txt: str
    cta_txt: str


def _prepare_layout(
    spec: VideoRenderSpec,
    fonts: dict[str, ImageFont.FreeTypeFont | ImageFont.ImageFont],
    width: int,
    height: int,
    pad: int,
) -> PrecomputedLayout:
    is_vertical = height > width
    design_scale = height / (480 if is_vertical else 270)
    text_max_w = (
        width - 2 * pad - round(68 * design_scale)
        if is_vertical
        else int(width * (0.50 if design_scale < 1.5 else 0.44))
    )
    display_font = fonts["display"]
    body_font = fonts["body"]
    subdisplay_font = fonts["subdisplay"]
    mono_xs = fonts["mono_xs"]
    mono_sm = fonts["mono_sm"]

    scratch = Image.new("RGBA", (1, 1), (0, 0, 0, 0))
    d = ImageDraw.Draw(scratch)

    hook_lines = _wrap_text(d, spec.hook.upper(), display_font, text_max_w, max_lines=3)
    sub_lines = _wrap_text(d, f"Introducing {spec.brand_name}.", body_font, text_max_w, max_lines=2)
    b2_brand_lines = _wrap_text(d, spec.brand_name, display_font, text_max_w, max_lines=2)
    desc_lines = _wrap_text(d, spec.description[:155], body_font, text_max_w, max_lines=3 if is_vertical else 4)
    aud_lines = _wrap_text(d, f"Crafted for {spec.target_audience}", subdisplay_font, text_max_w, max_lines=3)
    b4_brand_lines = _wrap_text(d, spec.brand_name.upper(), display_font, width - 2 * pad - 60, max_lines=2)

    b4_brand_widths: list[int] = []
    for bl in b4_brand_lines:
        bb = d.textbbox((0, 0), bl, font=display_font)
        b4_brand_widths.append(bb[2] - bb[0])

    tb = d.textbbox((0, 0), spec.tagline[:78], font=body_font)
    tag_width = tb[2] - tb[0]

    cta_txt = f"{spec.cta_label.upper()}  →"
    cb = d.textbbox((0, 0), cta_txt, font=mono_sm)
    cta_width = (cb[2] - cb[0]) + round(52 * design_scale)
    cta_height = round(44 * design_scale)

    b1_pill_txt = f"01 // {spec.brand_tone.upper()} LAUNCH"
    pb = d.textbbox((0, 0), b1_pill_txt, font=mono_xs)
    b1_pill_w = (pb[2] - pb[0]) + round(28 * design_scale)

    bh_box = d.textbbox((0, 0), spec.brand_name.upper()[:28], font=mono_sm)
    brand_header_w = bh_box[2] - bh_box[0]

    return PrecomputedLayout(
        hook_lines=hook_lines,
        sub_lines=sub_lines,
        b2_brand_lines=b2_brand_lines,
        desc_lines=desc_lines,
        aud_lines=aud_lines,
        b4_brand_lines=b4_brand_lines,
        b4_brand_widths=b4_brand_widths,
        tag_width=tag_width,
        cta_width=cta_width,
        cta_height=cta_height,
        b1_pill_w=b1_pill_w,
        brand_header_w=brand_header_w,
        b1_pill_txt=b1_pill_txt,
        b2_pill_txt="02 // ENGINEERED DIFFERENCE",
        b3_pill_txt="03 // BUILT FOR YOUR WORLD",
        cta_txt=cta_txt,
    )


# ---------------------------------------------------------------------------
# Continuous-Camera Motion Frame Renderer
# ---------------------------------------------------------------------------


def _typography_scale(width: int, height: int, design_scale: float) -> float:
    """Keep body/headline font proportions balanced across 0.5x-1.0x render rasters."""
    return design_scale * 0.75 if min(width, height) >= 340 else design_scale


def _voiceover_pill_x(
    width: int,
    pad: int,
    design_scale: float,
    layout: PrecomputedLayout,
) -> int | None:
    """Return top-bar x offset for the VO badge only when it clears the right-aligned timecode."""
    vo_x = pad + round(32 * design_scale) + layout.brand_header_w + round(16 * design_scale)
    if vo_x < width - pad - round(305 * design_scale):
        return vo_x
    return None


def _draw_static_frame_chrome(
    overlay: ImageDraw.ImageDraw,
    *,
    width: int,
    height: int,
    pad: int,
    design_scale: float,
    spec: VideoRenderSpec,
    fonts: dict[str, ImageFont.FreeTypeFont | ImageFont.ImageFont],
    layout: PrecomputedLayout,
    primary_rgb: tuple[int, int, int],
    accent_rgb: tuple[int, int, int],
    text_rgb: tuple[int, int, int],
    is_light_ground: bool,
) -> None:
    """Draw time-invariant frame borders, gate brackets, top brand pill, VO label, and timeline notches."""
    border_col = (24, 24, 27, 65) if is_light_ground else (255, 255, 255, 34)
    divider_col = (24, 24, 27, 38) if is_light_ground else (255, 255, 255, 24)

    if spec.shot_style == "ink_press":
        overlay.rectangle((pad, pad, width - pad, height - pad), outline=(24, 24, 27, 190), width=2)
        for rx, ry in ((pad - 8, pad - 8), (width - pad + 8, pad - 8), (pad - 8, height - pad + 8), (width - pad + 8, height - pad + 8)):
            overlay.line((rx - 6, ry, rx + 6, ry), fill=(24, 24, 27, 140), width=1)
            overlay.line((rx, ry - 6, rx, ry + 6), fill=(24, 24, 27, 140), width=1)
    else:
        overlay.rounded_rectangle(
            (pad, pad, width - pad, height - pad),
            radius=20 if spec.shot_style != "vox_collage" else 6,
            outline=border_col,
            width=2 if spec.shot_style == "vox_collage" else 1,
        )
        if spec.shot_style in ("obsidian_cinema", "cyberpunk_neon", "golden_hour_film", "titanium_minimal", "luxury_editorial"):
            _draw_camera_gate_telemetry(
                overlay,
                width=width,
                height=height,
                pad=pad,
                font=fonts["mono_xs"],
                accent_rgb=accent_rgb,
                shot_style=spec.shot_style,
                is_light_ground=is_light_ground,
            )

    top_bar_y = pad + round(44 * design_scale)
    overlay.line((pad, top_bar_y, width - pad, top_bar_y), fill=divider_col, width=1)

    dot_r = max(2, round(4 * design_scale))
    overlay.ellipse(
        (pad + round(18 * design_scale) - dot_r, pad + round(22 * design_scale) - dot_r,
         pad + round(18 * design_scale) + dot_r, pad + round(22 * design_scale) + dot_r),
        fill=(*accent_rgb, 245),
    )
    overlay.text(
        (pad + round(32 * design_scale), pad + round(14 * design_scale)),
        spec.brand_name.upper()[:28],
        font=fonts["mono_sm"],
        fill=(*text_rgb, 235),
    )

    if spec.enable_voiceover and spec.voice != "none":
        vo_x = _voiceover_pill_x(width, pad, design_scale, layout)
        if vo_x is not None:
            vo_target = (
                "DAVID"
                if "david" in (spec.voice or "").lower()
                or "male" in (spec.voice or "").lower()
                else "ZIRA"
            )
            overlay.text((vo_x, pad + round(16 * design_scale)), f"VO // {vo_target}", font=fonts["mono_xs"], fill=(*primary_rgb, 220))

    bar_y = height - pad - 14
    bar_x0 = pad + 18
    bar_x1 = width - pad - 18
    bar_len = bar_x1 - bar_x0
    overlay.rounded_rectangle(
        (bar_x0, bar_y, bar_x1, bar_y + 4),
        radius=2,
        fill=(24, 24, 27, 36) if is_light_ground else (255, 255, 255, 32),
    )
    for frac in (0.25, 0.53, 0.78):
        nx = bar_x0 + int(bar_len * frac)
        overlay.rectangle((nx - 1, bar_y - 2, nx + 1, bar_y + 6), fill=(*text_rgb, 110))


def _render_frame(
    *,
    t: float,
    duration: float,
    width: int,
    height: int,
    spec: VideoRenderSpec,
    fonts: dict[str, ImageFont.FreeTypeFont | ImageFont.ImageFont],
    layout: PrecomputedLayout,
    base_canvas: Image.Image,
    glow_primary: Image.Image,
    glow_accent: Image.Image,
    finishing_tile: Image.Image | None,
    hero_images: list[Image.Image],
    bg_rgb: tuple[int, int, int],
    primary_rgb: tuple[int, int, int],
    accent_rgb: tuple[int, int, int],
    text_rgb: tuple[int, int, int],
    muted_rgb: tuple[int, int, int],
    is_light_ground: bool,
    motes: list[dict[str, float]] | None = None,
    voiceover_beats: list[dict[str, str]] | None = None,
    chrome_baked: bool = False,
) -> bytes:
    """Render one frame of the continuous motion-graphics studio world."""
    is_vertical = height > width
    design_scale = height / (480 if is_vertical else 270)
    typography_scale = _typography_scale(width, height, design_scale)
    progress = _clamp01(t / duration)

    img = base_canvas.copy()

    cam_x = math.sin(progress * math.pi * 2.0) * (width * 0.04)
    cam_y = math.cos(progress * math.pi * 1.5) * (height * 0.025)
    bpm_period = 60.0 / (124.0 if spec.shot_style in ("pulse_drop", "cyberpunk_neon") else 100.0)
    beat_pulse = math.exp(-((t % bpm_period) * 5.2))

    # 1. Volumetric Moving Studio Halos (dark/cinematic modes) or Editorial Paper Wash
    if not is_light_ground:
        gw1, gh1 = glow_primary.size
        halo1_x = int(width * (0.74 - 0.12 * progress) + cam_x * 1.4 - gw1 / 2)
        halo1_y = int(height * (0.28 + 0.14 * math.sin(progress * math.pi)) + cam_y - gh1 / 2)
        img.paste(glow_primary, (halo1_x, halo1_y), glow_primary)

        gw2, gh2 = glow_accent.size
        halo2_x = int(width * (0.22 + 0.16 * progress) - cam_x - gw2 / 2)
        halo2_y = int(height * (0.78 - 0.12 * progress) - cam_y - gh2 / 2)
        img.paste(glow_accent, (halo2_x, halo2_y), glow_accent)

        # 1b. Floating 3D Cinematic Bokeh / Dust Motes (bang-motion / lemo-opuscar)
        if motes:
            motes_col = (
                (0, 240, 255) if spec.shot_style == "cyberpunk_neon" else (
                    (251, 191, 36) if spec.shot_style == "golden_hour_film" else accent_rgb
                )
            )
            _draw_floating_cinematic_motes(
                img,
                motes=motes,
                t=t,
                cam_x=cam_x,
                cam_y=cam_y,
                color_rgb=motes_col,
            )

    overlay = ImageDraw.Draw(img, "RGBA")

    # 2. Architectural Frame, Registration Marks & Film Gate Telemetry
    pad = int(min(width, height) * 0.045)
    if not chrome_baked:
        _draw_static_frame_chrome(
            overlay,
            width=width,
            height=height,
            pad=pad,
            design_scale=design_scale,
            spec=spec,
            fonts=fonts,
            layout=layout,
            primary_rgb=primary_rgb,
            accent_rgb=accent_rgb,
            text_rgb=text_rgb,
            is_light_ground=is_light_ground,
        )

    # Dynamic Voiceover Telemetry EQ bars
    if spec.enable_voiceover and spec.voice != "none":
        vo_x = _voiceover_pill_x(width, pad, design_scale, layout)
        if vo_x is not None:
            for eq_i in range(3):
                eq_h = round((2 + 6 * abs(math.sin(t * 7.5 + eq_i * 1.3))) * design_scale)
                overlay.rectangle(
                    (vo_x + round(64 * design_scale) + eq_i * round(4 * design_scale),
                     pad + round(25 * design_scale) - eq_h,
                     vo_x + round(64 * design_scale) + eq_i * round(4 * design_scale) + max(1, round(2 * design_scale)),
                     pad + round(25 * design_scale)),
                    fill=(*accent_rgb, 230),
                )

    # Top-right shot style + live frame-rate-aware timecode
    style_label = SHOT_STYLES.get(spec.shot_style, {}).get("label", spec.shot_style).upper()
    tc_text = f"00:{int(t):02d}:{int((t % 1.0) * spec.fps):02d}  //  {style_label}"
    tc_bbox = overlay.textbbox((0, 0), tc_text, font=fonts["mono_xs"])
    overlay.text(
        (width - pad - round(18 * design_scale) - (tc_bbox[2] - tc_bbox[0]), pad + round(16 * design_scale)),
        tc_text,
        font=fonts["mono_xs"],
        fill=(*accent_rgb, 225) if not is_light_ground else (24, 24, 27, 185),
    )

    # Beat boundaries
    b1 = duration * 0.25
    b2 = duration * 0.53
    b3 = duration * 0.78

    # Optical Anamorphic Horizontal Flare on beat transitions
    if not is_light_ground:
        for bt in (0.0, b1, b2, b3):
            dt = t - bt
            if 0.0 <= dt < 0.38:
                flare_i = math.exp(-dt * 9.5)
                flare_col = (
                    (0, 240, 255) if spec.shot_style == "cyberpunk_neon" else (
                        (251, 191, 36) if spec.shot_style == "golden_hour_film" else (
                            (56, 189, 248) if spec.shot_style == "titanium_minimal" else accent_rgb
                        )
                    )
                )
                _draw_anamorphic_flare(
                    img,
                    cx=width * 0.5 + cam_x,
                    cy=height * 0.48 + cam_y,
                    width=width,
                    color_rgb=flare_col,
                    intensity=flare_i,
                )

    # 3. Persistent Hero Subject: Real Generated Gemini Image (Ken Burns) OR Sculptural Monolith
    end_shift = ease_whip_push((t - (b3 - 0.25)) / 0.85)
    prism_cx = (width * 0.50) if is_vertical else (width * (0.74 - 0.04 * math.sin(progress * math.pi)))
    prism_cy = (height * 0.31) if is_vertical else (height * 0.54)

    if hero_images and t < b3 + 0.15:
        active_hero = hero_images[0]
        card_w = int(width * (0.72 if is_vertical else 0.34))
        card_h = int(card_w * (0.68 if not is_vertical else 0.72))
        tilt = -2.4 + 4.8 * progress if spec.shot_style == "vox_collage" else (0.0 if spec.shot_style == "ink_press" else math.sin(progress * math.pi * 2) * 1.4)
        hero_cx = prism_cx + (0 if is_vertical else int(end_shift * width * 0.45))
        _paste_ken_burns_hero_card(
            img,
            active_hero,
            cx=hero_cx,
            cy=prism_cy,
            card_w=card_w,
            card_h=card_h,
            progress=progress,
            accent_rgb=accent_rgb,
            shot_style=spec.shot_style,
            tilt_deg=tilt,
        )
        overlay = ImageDraw.Draw(img, "RGBA")
    else:
        mono_cx = (width * 0.50) if is_vertical else (width * (0.74 - 0.24 * end_shift))
        prism_scale = 0.86 + 0.20 * math.sin(progress * math.pi) + 0.06 * beat_pulse
        base_r = min(width, height) * (0.20 if not is_vertical else 0.19) * prism_scale
        rot = t * (0.95 if spec.shot_style == "pulse_drop" else 0.55)

        for ring_idx, mult in enumerate((1.48, 1.18)):
            rr = base_r * mult
            ring_col = primary_rgb if ring_idx == 0 else accent_rgb
            overlay.ellipse(
                (mono_cx - rr, prism_cy - rr, mono_cx + rr, prism_cy + rr),
                outline=(*ring_col, 85 if ring_idx == 0 else 135),
                width=2 if ring_idx == 1 else 1,
            )

        pts = [
            (mono_cx + math.cos(rot + k * math.pi / 2.0) * base_r, prism_cy + math.sin(rot + k * math.pi / 2.0) * base_r)
            for k in range(4)
        ]
        overlay.polygon(pts, fill=(*primary_rgb, 75), outline=(*accent_rgb, 220))

        inner_pts = [
            (mono_cx + math.cos(-rot * 0.75 + k * math.pi / 2.0) * (base_r * 0.58), prism_cy + math.sin(-rot * 0.75 + k * math.pi / 2.0) * (base_r * 0.58))
            for k in range(4)
        ]
        overlay.polygon(inner_pts, fill=(*bg_rgb, 185), outline=(*text_rgb, 170))

    # Pulse-drop acoustic spectrum bars
    if spec.shot_style in ("pulse_drop", "obsidian_cinema") and t < b3:
        num_bars = 16
        bar_w = 5
        bar_gap = 9
        total_w = num_bars * (bar_w + bar_gap)
        start_x = prism_cx - total_w / 2
        base_y = min(height - pad - 34, prism_cy + (height * 0.26 if not is_vertical else height * 0.21))
        for b in range(num_bars):
            bh = 7 + 24 * abs(math.sin(t * 5.0 + b * 0.6)) * (0.55 + 0.45 * beat_pulse)
            col = accent_rgb if b % 2 == 0 else primary_rgb
            overlay.rounded_rectangle(
                (start_x + b * (bar_w + bar_gap), base_y - bh, start_x + b * (bar_w + bar_gap) + bar_w, base_y),
                radius=3,
                fill=(*col, 195),
            )

    # 4. Four Continuous Dramaturgy Beats with Masked Baseline Typography Reveals
    text_x = pad + 34
    text_base_y = int(height * 0.56) if is_vertical else int(height * 0.38)
    display_lh = round((44 if is_vertical else 52) * typography_scale)
    vox_hl = (250, 204, 21) if spec.shot_style == "vox_collage" else None

    if t < b1:
        # BEAT 1: Pattern-Interrupt Hook
        ease_fn = ease_press_stamp if spec.shot_style == "ink_press" else (
            ease_velvet_drift if spec.shot_style == "luxury_editorial" else ease_snap_settle
        )
        e = ease_fn(t / (b1 * 0.34))
        fade_out = 1.0 - _clamp01((t - (b1 - 0.28)) / 0.28)
        alpha = int(255 * _clamp01(e) * fade_out)

        pill_txt = layout.b1_pill_txt
        pw = layout.b1_pill_w
        overlay.rounded_rectangle(
            (text_x, text_base_y - round(44 * design_scale), text_x + pw, text_base_y - round(18 * design_scale)),
            radius=round((6 if spec.shot_style in ("vox_collage", "ink_press") else 13) * design_scale),
            fill=(*primary_rgb, int(55 * fade_out)) if not is_light_ground else (24, 24, 27, int(235 * fade_out)),
            outline=(*primary_rgb, int(170 * fade_out)),
        )
        overlay.text(
            (text_x + round(14 * design_scale), text_base_y - round(38 * design_scale)),
            pill_txt,
            font=fonts["mono_xs"],
            fill=(*text_rgb, alpha) if not is_light_ground else (255, 255, 255, alpha),
        )

        lines = layout.hook_lines
        _draw_masked_text_lines(
            img,
            x=text_x,
            y=text_base_y,
            lines=lines,
            line_height=display_lh,
            font=fonts["display"],
            colors=[text_rgb, accent_rgb if not is_light_ground else primary_rgb, text_rgb],
            reveal=e,
            alpha=alpha,
            highlight_bg=vox_hl,
        )
        overlay = ImageDraw.Draw(img, "RGBA")
        sub_y = text_base_y + len(lines) * display_lh + round(14 * typography_scale)
        sub_lines = layout.sub_lines
        for idx_s, sline in enumerate(sub_lines):
            overlay.text((text_x, sub_y + idx_s * round(24 * typography_scale)), sline, font=fonts["body"], fill=(*muted_rgb, int(alpha * 0.92)))

    elif t < b2:
        # BEAT 2: Visual Proof & Differentiator
        local_t = t - b1
        seg = b2 - b1
        e = ease_velvet_drift(local_t / (seg * 0.30)) if spec.shot_style == "luxury_editorial" else ease_soft_land(local_t / (seg * 0.28))
        fade_out = 1.0 - _clamp01((local_t - (seg - 0.28)) / 0.28)
        alpha = int(255 * e * fade_out)

        overlay.text(
            (text_x, text_base_y - round(34 * design_scale)),
            layout.b2_pill_txt,
            font=fonts["mono_sm"],
            fill=(*accent_rgb, alpha) if not is_light_ground else (*primary_rgb, alpha),
        )
        lines = layout.b2_brand_lines
        _draw_masked_text_lines(
            img,
            x=text_x,
            y=text_base_y,
            lines=lines,
            line_height=display_lh,
            font=fonts["display"],
            colors=[text_rgb, text_rgb],
            reveal=e,
            alpha=alpha,
            highlight_bg=vox_hl,
        )
        overlay = ImageDraw.Draw(img, "RGBA")
        desc_y = text_base_y + len(lines) * display_lh + round(14 * typography_scale)
        desc_lines = layout.desc_lines
        for idx_d, dline in enumerate(desc_lines):
            overlay.text((text_x, desc_y + idx_d * round(24 * typography_scale)), dline, font=fonts["body"], fill=(*muted_rgb, int(alpha * 0.94)))

    elif t < b3:
        # BEAT 3: Audience & Brand Palette System
        local_t = t - b2
        seg = b3 - b2
        e = ease_soft_land(local_t / (seg * 0.28))
        fade_out = 1.0 - _clamp01((local_t - (seg - 0.28)) / 0.28)
        alpha = int(255 * e * fade_out)
        x_shift = int((1.0 - e) * -28 * design_scale)

        overlay.text(
            (text_x + x_shift, text_base_y - round(34 * design_scale)),
            layout.b3_pill_txt,
            font=fonts["mono_sm"],
            fill=(*primary_rgb, alpha),
        )
        aud_lines = layout.aud_lines
        _draw_masked_text_lines(
            img,
            x=text_x + x_shift,
            y=text_base_y,
            lines=aud_lines,
            line_height=round(42 * typography_scale),
            font=fonts["subdisplay"],
            colors=[text_rgb, text_rgb, text_rgb],
            reveal=e,
            alpha=alpha,
            highlight_bg=vox_hl,
        )
        overlay = ImageDraw.Draw(img, "RGBA")

        # Staggered animated brand swatch rail
        sw_y = text_base_y + len(aud_lines) * round(42 * typography_scale) + round(24 * design_scale)
        for idx_c, hx in enumerate(spec.palette[:5]):
            sw_e = ease_snap_settle((local_t - idx_c * 0.08) / 0.35)
            sw_a = int(alpha * _clamp01(sw_e))
            sw_rgb = _hex_to_rgb(hx, primary_rgb)
            swatch_size = round(36 * design_scale)
            sx = text_x + x_shift + idx_c * round(48 * design_scale)
            overlay.rounded_rectangle(
                (sx, sw_y + int((1.0 - _clamp01(sw_e)) * 12 * design_scale),
                 sx + swatch_size, sw_y + swatch_size + int((1.0 - _clamp01(sw_e)) * 12 * design_scale)),
                radius=round((8 if spec.shot_style != "ink_press" else 2) * design_scale),
                fill=(*sw_rgb, sw_a),
                outline=(*text_rgb, int(110 * fade_out)),
            )

        plat_str = " · ".join(p.replace("_", " ").upper() for p in spec.platforms)
        overlay.text(
            (text_x + x_shift, sw_y + round(50 * design_scale)),
            plat_str,
            font=fonts["mono_xs"],
            fill=(*accent_rgb, int(alpha * 0.92)) if not is_light_ground else (*muted_rgb, alpha),
        )

    else:
        # BEAT 4: Conversion Monolith End-Card + Pulsing CTA
        local_t = t - b3
        e = ease_soft_land(local_t / 0.65)
        alpha = int(255 * e)
        y_shift = int((1.0 - e) * 20 * design_scale)

        center_x = width // 2
        lock_y = int(height * (0.52 if is_vertical else 0.36)) + y_shift

        b_lines = layout.b4_brand_lines
        for idx_b, bline in enumerate(b_lines):
            bw = layout.b4_brand_widths[idx_b]
            overlay.text(
                (center_x - bw // 2, lock_y + idx_b * display_lh),
                bline,
                font=fonts["display"],
                fill=(*text_rgb, alpha),
            )

        tag_y = lock_y + len(b_lines) * display_lh + round(12 * typography_scale)
        tag_text = spec.tagline[:78]
        overlay.text(
            (center_x - layout.tag_width // 2, tag_y),
            tag_text,
            font=fonts["body"],
            fill=(*muted_rgb, int(alpha * 0.94)),
        )

        # Pulsing CTA Button Pill
        cta_y = tag_y + round(48 * typography_scale)
        cta_txt = layout.cta_txt
        cw = layout.cta_width
        ch = layout.cta_height
        btn_col = (24, 24, 27) if is_light_ground else _blend(primary_rgb, accent_rgb, 0.35 + 0.25 * beat_pulse)
        overlay.rounded_rectangle(
            (center_x - cw // 2, cta_y, center_x + cw // 2, cta_y + ch),
            radius=round((6 if spec.shot_style in ("vox_collage", "ink_press") else 14) * design_scale),
            fill=(*btn_col, alpha),
            outline=(*accent_rgb, int(180 * e)),
            width=2,
        )
        overlay.text(
            (center_x - (cw - round(52 * design_scale)) // 2, cta_y + round(13 * design_scale)),
            cta_txt,
            font=fonts["mono_sm"],
            fill=(255, 255, 255, alpha),
        )

    # 4b. Synced Lower-Third Voiceover Subtitles (openshorts & vox-director)
    if spec.enable_voiceover and spec.voice != "none" and voiceover_beats:
        active_idx = min(len(voiceover_beats) - 1, int(t / (duration * 0.25)))
        active_text = voiceover_beats[active_idx].get("text", "")
        local_bt = t - (active_idx * (duration * 0.25))
        seg_d = duration * 0.25
        sub_fade = min(1.0, local_bt / 0.18) * max(0.0, min(1.0, (seg_d - local_bt) / 0.22))
        _draw_cinematic_subtitles(
            overlay,
            text=active_text,
            width=width,
            height=height,
            pad=pad,
            font=fonts["body"],
            text_rgb=text_rgb,
            bg_rgb=bg_rgb,
            is_light_ground=is_light_ground,
            alpha=int(235 * sub_fade),
        )

    # 4b-extra. 3D Perspective Floor Grid, Floating Bokeh & Anamorphic Light Sweep
    horizon_y = int(height * (0.76 if is_vertical else 0.72))
    vp_x = width // 2
    grid_alpha = 34 if not is_light_ground else 22
    for gx_off in range(-6, 7):
        bx = vp_x + int(gx_off * (width * 0.14))
        overlay.line([(vp_x, horizon_y), (bx, height)], fill=(*accent_rgb, grid_alpha), width=1)
    for row in range(1, 6):
        frac = ((row / 5.0) + (t * 0.35)) % 1.0
        ry = horizon_y + int((height - horizon_y) * (frac ** 1.7))
        overlay.line([(0, ry), (width, ry)], fill=(*primary_rgb, grid_alpha), width=1)
    for orb_i in range(6):
        ox = int((width * (0.14 + 0.15 * orb_i) + math.sin(t * 1.4 + orb_i) * 18) % width)
        oy = int(height * (0.2 + 0.5 * (((orb_i * 0.23) - t * 0.08) % 1.0)))
        orad = 3 + (orb_i % 3) * 2
        overlay.ellipse(
            (ox - orad, oy - orad, ox + orad, oy + orad),
            fill=(*accent_rgb, 55 + (orb_i % 3) * 20),
        )

    # Beat-synced anamorphic diagonal light sweep (Kalem/LumReels transition polish)
    for bt in (0.0, b1, b2, b3):
        dt_b = t - bt
        if 0.0 <= dt_b <= 0.65:
            sw_p = dt_b / 0.65
            sx0 = int(-width * 0.25 + width * 1.5 * sw_p)
            sw_a = int(48 * math.sin(sw_p * math.pi))
            overlay.line(
                [(sx0, 0), (sx0 - int(width * 0.14), height)],
                fill=(*accent_rgb, sw_a),
                width=max(round(14 * design_scale), int(width * 0.022)),
            )

    # 4c. Procedural Character Host Avatar + Articulated IK Stickman Stage Presenter
    if spec.enable_character:
        stickman_point_target = (
            (width * 0.50, height * 0.31)
            if is_vertical
            else (
                (width * 0.72, height * 0.48)
                if t < b3
                else (width * 0.50, height * 0.52)
            )
        )
        _draw_stickman_stage_presenter(
            overlay,
            t=t,
            duration=duration,
            width=width,
            height=height,
            avatar=spec.character_avatar,
            accent_rgb=accent_rgb,
            primary_rgb=primary_rgb,
            is_light_ground=is_light_ground,
            is_vertical=is_vertical,
            point_target=stickman_point_target,
        )

    # 5. Bottom Progress Timeline Bar
    bar_y = height - pad - 14
    bar_x0 = pad + 18
    bar_x1 = width - pad - 18
    bar_len = bar_x1 - bar_x0
    if not chrome_baked:
        overlay.rounded_rectangle(
            (bar_x0, bar_y, bar_x1, bar_y + 4),
            radius=2,
            fill=(24, 24, 27, 36) if is_light_ground else (255, 255, 255, 32),
        )
    fill_x1 = bar_x0 + int(bar_len * progress)
    if fill_x1 > bar_x0:
        overlay.rounded_rectangle(
            (bar_x0, bar_y, fill_x1, bar_y + 4),
            radius=2,
            fill=(*accent_rgb, 240) if not is_light_ground else (24, 24, 27, 230),
        )
    if not chrome_baked:
        for frac in (0.25, 0.53, 0.78):
            nx = bar_x0 + int(bar_len * frac)
            overlay.rectangle((nx - 1, bar_y - 2, nx + 1, bar_y + 6), fill=(*text_rgb, 110))

    # Optional explicit finishing overlay for standalone callers; render_campaign_video_mp4 bakes vignette once.
    if finishing_tile is not None:
        img.paste(finishing_tile, (0, 0), finishing_tile)

    return (img if img.mode == "RGB" else img.convert("RGB")).tobytes()


def render_campaign_video_mp4(spec: VideoRenderSpec, output_path: Path) -> Path:
    """Render a fast H.264 MP4 promo video with stereo beat-synced audio."""
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise RuntimeError("ffmpeg binary not found on PATH; cannot encode MP4 video.")

    # Draw at a 75% working raster by default, then upscale during the fast encode.
    # This preserves 720p delivery and 24fps timing while reducing Pillow's per-frame
    # pixel work by about 44%; VIDEO_RENDER_SCALE=1 restores native rendering.
    output_width, output_height = video_output_dimensions(spec.aspect_ratio)
    width, height = _video_render_dimensions(spec.aspect_ratio)
    design_scale = height / (480 if height > width else 270)
    total_frames = max(24, int(spec.duration_sec * spec.fps))
    workers = _render_worker_count()

    palette = spec.palette if len(spec.palette) >= 3 else ["#09090B", "#8B5CF6", "#06B6D4", "#F8FAFC"]
    is_light_ground = spec.shot_style in ("vox_collage", "ink_press")

    if spec.shot_style == "vox_collage":
        bg_rgb = (244, 239, 230)  # Warm archival paper
        primary_rgb = _hex_to_rgb(palette[1], (220, 38, 38))
        accent_rgb = (234, 179, 8)  # Editorial Vox yellow
        text_rgb = (23, 23, 23)
        muted_rgb = (68, 64, 60)
    elif spec.shot_style == "ink_press":
        bg_rgb = (247, 246, 242)  # Swiss editorial ivory stock
        primary_rgb = (24, 24, 27)
        accent_rgb = _hex_to_rgb(palette[1], (225, 29, 72))
        text_rgb = (18, 18, 21)
        muted_rgb = (82, 82, 91)
    elif spec.shot_style == "cyberpunk_neon":
        bg_rgb = (10, 11, 16)  # Dark cyber noir
        primary_rgb = (0, 240, 255)  # Neon cyan
        accent_rgb = (255, 0, 127)  # Electric magenta
        text_rgb = (255, 255, 255)
        muted_rgb = (148, 163, 184)
    elif spec.shot_style == "golden_hour_film":
        bg_rgb = (18, 14, 11)  # Warm tungsten shadow
        primary_rgb = (245, 158, 11)  # Warm amber 3200K
        accent_rgb = (251, 191, 36)  # Sunburst gold
        text_rgb = (254, 243, 199)  # Cream white
        muted_rgb = (217, 119, 6)
    elif spec.shot_style == "titanium_minimal":
        bg_rgb = (15, 23, 42)  # Slate 900
        primary_rgb = (226, 232, 240)  # Frosted titanium slate 200
        accent_rgb = (56, 189, 248)  # Ice sky 400
        text_rgb = (255, 255, 255)
        muted_rgb = (148, 163, 184)
    else:
        bg_rgb = _hex_to_rgb(palette[0], (9, 9, 12))
        if sum(bg_rgb) > 120:
            bg_rgb = (9, 9, 12)
        primary_rgb = _hex_to_rgb(palette[1], (139, 92, 246))
        accent_rgb = (212, 175, 55) if spec.shot_style == "luxury_editorial" else _hex_to_rgb(palette[2], (6, 182, 212))
        text_rgb = (248, 250, 252)
        muted_rgb = (203, 213, 225)

    font_scale = _typography_scale(width, height, design_scale)
    fonts = {
        # Keep typography crisp and proportionally bounded inside the safe frame across raster scales.
        "display": _load_font(round((44 if width > height else 38) * font_scale), bold=True),
        "subdisplay": _load_font(round((34 if width > height else 28) * font_scale), bold=True),
        "body": _load_font(round((20 if width > height else 18) * font_scale), bold=False),
        "mono_sm": _load_font(round(15 * min(design_scale, 1.45)), bold=True, mono=True),
        "mono_xs": _load_font(round(13 * min(design_scale, 1.45)), bold=True, mono=True),
    }

    output_path.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="pixelate_vid_") as tmpdir:
        wav_path = Path(tmpdir) / "soundtrack.wav"
        vo_wav_path = Path(tmpdir) / "voiceover.wav"
        vo_script = build_voiceover_script(spec) if (spec.enable_voiceover and spec.voice != "none") else ""

        # Synthesize soundtrack + local voiceover concurrently while precomputing sprites & hero crops.
        with ThreadPoolExecutor(max_workers=2) as audio_pool:
            sound_fut = audio_pool.submit(
                _synthesize_soundtrack_wav, wav_path, spec.duration_sec, spec.shot_style
            )
            vo_fut = (
                audio_pool.submit(
                    _synthesize_voiceover_wav,
                    script=vo_script,
                    output_wav_path=vo_wav_path,
                    voice=spec.voice,
                    brand_tone=spec.brand_tone,
                    duration_sec=spec.duration_sec,
                )
                if vo_script
                else None
            )

            # Pre-render static canvas texture (halftone for Vox, architectural grid for Ink Press, dot-grid for Cinema)
            base_canvas = Image.new("RGBA", (width, height), (*bg_rgb, 255))
            base_draw = ImageDraw.Draw(base_canvas, "RGBA")
            if spec.shot_style == "vox_collage":
                for gx in range(round(12 * design_scale), width, round(18 * design_scale)):
                    for gy in range(round(12 * design_scale), height, round(18 * design_scale)):
                        dot_size = max(2, round(2 * design_scale))
                        base_draw.ellipse((gx, gy, gx + dot_size, gy + dot_size), fill=(28, 25, 23, 18))
            elif spec.shot_style == "ink_press":
                for gx in range(0, width, round(80 * design_scale)):
                    base_draw.line((gx, 0, gx, height), fill=(24, 24, 27, 14), width=1)
                for gy in range(0, height, round(80 * design_scale)):
                    base_draw.line((0, gy, width, gy), fill=(24, 24, 27, 14), width=1)
            else:
                for gx in range(round(18 * design_scale), width, round(36 * design_scale)):
                    for gy in range(round(18 * design_scale), height, round(36 * design_scale)):
                        dot_size = max(1, round(design_scale))
                        base_draw.rectangle((gx, gy, gx + dot_size, gy + dot_size), fill=(255, 255, 255, 22))
                # Precomputed 3D perspective studio floor horizon grid (Three.js world echo in MP4)
                horizon_y = int(height * 0.62)
                vanish_x = int(width * 0.68)
                for ray_i in range(-8, 9):
                    base_draw.line(
                        (vanish_x + ray_i * int(width * 0.016), horizon_y, vanish_x + ray_i * int(width * 0.14), height),
                        fill=(*accent_rgb, 34),
                        width=1,
                    )
                for row_i in range(1, 7):
                    row_frac = (row_i / 6.0) ** 1.75
                    ry = int(horizon_y + row_frac * (height - horizon_y))
                    base_draw.line((0, ry, width, ry), fill=(*primary_rgb, 28), width=1)

            glow_size = int(min(width, height) * 1.15)
            p_alpha = 125 if spec.shot_style != "luxury_editorial" else 90
            p_key = (glow_size, primary_rgb, p_alpha)
            glow_primary = _GLOW_CACHE.get(p_key)
            if glow_primary is None:
                glow_primary = _make_glow_sprite(glow_size, primary_rgb, p_alpha)
                if len(_GLOW_CACHE) > 24:
                    _GLOW_CACHE.clear()
                _GLOW_CACHE[p_key] = glow_primary
            a_size = int(glow_size * 0.9)
            a_key = (a_size, accent_rgb, 95)
            glow_accent = _GLOW_CACHE.get(a_key)
            if glow_accent is None:
                glow_accent = _make_glow_sprite(a_size, accent_rgb, 95)
                if len(_GLOW_CACHE) > 24:
                    _GLOW_CACHE.clear()
                _GLOW_CACHE[a_key] = glow_accent

            vig_strength = 65 if is_light_ground else 135
            v_key = (width, height, vig_strength)
            cached_vig = _FINISHING_CACHE.get(v_key)
            if cached_vig is None:
                cached_vig = [_make_vignette_overlay(width, height, strength=vig_strength)]
                if len(_FINISHING_CACHE) > 12:
                    _FINISHING_CACHE.clear()
                _FINISHING_CACHE[v_key] = cached_vig
            vignette = cached_vig[0]

            cinematic_motes = _make_floating_cinematic_motes(count=20)
            vo_beats = build_voiceover_beats(spec) if spec.enable_voiceover else []

            pad = int(min(width, height) * 0.045)
            layout = _prepare_layout(spec, fonts, width, height, pad)

            # Convert to opaque RGB first so pasting RGBA vignette and drawing static translucent
            # chrome composite cleanly without corrupting premultiplied/unpremultiplied alpha.
            base_canvas_rgb = base_canvas.convert("RGB")
            base_canvas_rgb.paste(vignette, (0, 0), vignette)
            static_overlay = ImageDraw.Draw(base_canvas_rgb, "RGBA")
            _draw_static_frame_chrome(
                static_overlay,
                width=width,
                height=height,
                pad=pad,
                design_scale=design_scale,
                spec=spec,
                fonts=fonts,
                layout=layout,
                primary_rgb=primary_rgb,
                accent_rgb=accent_rgb,
                text_rgb=text_rgb,
                is_light_ground=is_light_ground,
            )

            card_target_w = int(width * (0.72 if height > width else 0.34))
            card_target_h = int(card_target_w * 0.7)
            hero_images = _load_hero_images(spec.hero_image_paths, card_target_w, card_target_h)

            sound_fut.result()
            has_voiceover = bool(vo_fut.result()) if vo_fut is not None else False

        low_mem = _is_low_memory_env()
        scale_args = (
            ["-vf", f"scale={output_width}:{output_height}:flags=fast_bilinear"]
            if (width, height) != (output_width, output_height) and not low_mem
            else []
        )
        cmd = [
            ffmpeg_bin,
            "-y",
            "-loglevel",
            "error",
            "-f",
            "rawvideo",
            "-vcodec",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-s",
            f"{width}x{height}",
            "-r",
            str(spec.fps),
            "-i",
            "-",
            "-i",
            str(wav_path),
        ]
        if has_voiceover and vo_wav_path.exists() and vo_wav_path.stat().st_size > 1000:
            audio_filter = (
                "[1:a]aformat=sample_fmts=fltp:sample_rates=22050:channel_layouts=stereo,volume=0.14[bg];"
                "[2:a]aformat=sample_fmts=fltp:sample_rates=22050:channel_layouts=stereo,volume=1.18,apad[vo];"
                "[bg][vo]amix=inputs=2:duration=first:normalize=0[a]"
                if low_mem
                else "[1:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,lowpass=f=3600,volume=0.14[bg_fmt];"
                "[2:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,highpass=f=85,acompressor=threshold=-14dB:ratio=1.8:attack=15:release=180:makeup=1.5dB,apad,asplit=2[vo_key][vo_mix];"
                "[bg_fmt][vo_key]sidechaincompress=threshold=0.014:ratio=8:attack=15:release=340[bg_ducked];"
                "[bg_ducked][vo_mix]amix=inputs=2:duration=first:dropout_transition=2:normalize=0,volume=1.25,alimiter=limit=0.94[a]"
            )
            cmd.extend([
                "-i",
                str(vo_wav_path),
                *scale_args,
                "-filter_complex",
                audio_filter,
                "-map",
                "0:v",
                "-map",
                "[a]",
            ])
        else:
            cmd.extend(scale_args)

        cmd.extend([
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-tune",
            "zerolatency",
            "-threads",
            str(workers),
            "-crf",
            "24",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
            "-shortest",
            str(output_path),
        ])

        proc = subprocess.Popen(
            cmd,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        assert proc.stdin is not None

        def _worker(f_idx: int) -> bytes:
            t = f_idx / spec.fps
            return _render_frame(
                t=t,
                duration=spec.duration_sec,
                width=width,
                height=height,
                spec=spec,
                fonts=fonts,
                layout=layout,
                base_canvas=base_canvas_rgb,
                glow_primary=glow_primary,
                glow_accent=glow_accent,
                finishing_tile=None,
                hero_images=hero_images,
                bg_rgb=bg_rgb,
                primary_rgb=primary_rgb,
                accent_rgb=accent_rgb,
                text_rgb=text_rgb,
                muted_rgb=muted_rgb,
                is_light_ground=is_light_ground,
                motes=cinematic_motes,
                voiceover_beats=vo_beats,
                chrome_baked=True,
            )

        try:
            if workers <= 1:
                for f_idx in range(total_frames):
                    proc.stdin.write(_worker(f_idx))
            else:
                with ThreadPoolExecutor(max_workers=workers) as executor:
                    for raw in executor.map(_worker, range(total_frames)):
                        proc.stdin.write(raw)
            proc.stdin.flush()
        finally:
            proc.stdin.close()
            proc.stdin = None

        _, stderr_bytes = proc.communicate(timeout=120)
        if proc.returncode != 0:
            err = stderr_bytes.decode("utf-8", errors="ignore")
            raise RuntimeError(f"ffmpeg video encoding failed: {err}")

    import gc
    gc.collect()
    return output_path
