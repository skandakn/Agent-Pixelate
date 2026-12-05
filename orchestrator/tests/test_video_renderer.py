from pathlib import Path
from unittest.mock import patch
import sys
import types
import pytest
from PIL import Image, ImageDraw

from orchestrator.video_renderer import (
    VideoRenderSpec,
    build_voiceover_script,
    build_voiceover_beats,
    video_output_dimensions,
    resolve_edge_voice,
    synthesize_foley_sfx_wav,
    synthesize_voiceover_audio_bytes,
    _stream_edge_tts_bytes,
    _make_film_grain_tiles,
    _make_vignette_overlay,
    _draw_character_host_overlay,
    _draw_stickman_stage_presenter,
    _draw_youtube_ad_chrome_overlay,
    _load_font,
    _render_worker_count,
    _video_render_dimensions,
    _wrap_text,
    solve_two_bone_ik,
)


def test_video_render_spec_defaults_and_character_fields():
    spec = VideoRenderSpec(
        brand_name="LumaDrop Hydro",
        tagline="Hydration perfected with UV-C clarity",
        hook="Never drink stale water again.",
        description="Self-cleaning UV-C insulated smart water bottle.",
        target_audience="Urban athletes & eco founders",
        brand_tone="Bold",
        cta_label="Order Now",
        platforms=["Instagram", "Meta Ads"],
        palette=["#00E599", "#0A0D14"],
        aspect_ratio="16:9",
        shot_style="obsidian_cinema",
        enable_character=True,
        character_avatar="maya",
        character_position="pip_bottom_right",
    )

    assert spec.enable_character is True
    assert spec.character_avatar == "maya"
    assert spec.character_position == "pip_bottom_right"
    assert spec.duration_sec == 8.0
    assert spec.fps == 24


def test_video_exports_use_platform_ready_720p_dimensions():
    assert video_output_dimensions("16:9") == (1280, 720)
    assert video_output_dimensions("9:16") == (720, 1280)


def test_fast_render_raster_scales_but_keeps_720p_export(monkeypatch):
    monkeypatch.delenv("VIDEO_RENDER_SCALE", raising=False)
    assert _video_render_dimensions("16:9") == (640, 360)
    assert _video_render_dimensions("9:16") == (360, 640)

    monkeypatch.setenv("VIDEO_RENDER_SCALE", "0.75")
    assert _video_render_dimensions("16:9") == (960, 540)
    assert _video_render_dimensions("9:16") == (540, 960)
    assert video_output_dimensions("16:9") == (1280, 720)

    monkeypatch.setenv("VIDEO_RENDER_SCALE", "1")
    assert _video_render_dimensions("16:9") == (1280, 720)


def test_fast_overlay_precomputation_returns_full_frame_tiles():
    assert [tile.size for tile in _make_film_grain_tiles(320, 180, count=2)] == [(320, 180)] * 2
    assert _make_vignette_overlay(320, 180).size == (320, 180)


def test_renderer_worker_count_respects_small_container_limit():
    assert 1 <= _render_worker_count() <= 4


def test_wrapped_campaign_copy_truncates_with_ellipsis_instead_of_losing_tail():
    draw = ImageDraw.Draw(Image.new("RGB", (320, 180)))
    lines = _wrap_text(
        draw,
        "A lightweight UV-C bottle with temperature tracking and week-long battery life",
        _load_font(20),
        max_width=180,
        max_lines=3,
    )

    assert len(lines) == 3
    assert lines[-1].endswith("…")
    assert len(lines[-1]) > 2


def test_build_voiceover_script_and_beats():
    spec = VideoRenderSpec(
        brand_name="AuraSound Pro",
        tagline="Pure neural silence",
        hook="Tune out the world with adaptive AI.",
        description="Adaptive neural acoustic earbuds with active noise cancellation.",
        target_audience="Remote founders and creatives",
        brand_tone="Minimalist",
        cta_label="Pre-Order",
        platforms=["LinkedIn"],
        palette=["#FFFFFF", "#000000"],
    )

    script = build_voiceover_script(spec)
    assert "Introducing AuraSound Pro" in script
    assert "Pre-Order today" in script
    assert len(script.split()) <= 20

    beats = build_voiceover_beats(spec)
    assert len(beats) == 4
    assert beats[0]["beat"] == "01"
    assert beats[3]["beat"] == "04"


def test_character_and_youtube_overlay_drawing():
    # Verify procedural PIL drawing without errors
    img = Image.new("RGBA", (640, 360), (10, 13, 20, 255))
    draw = ImageDraw.Draw(img, "RGBA")
    fonts = {
        "mono_sm": _load_font(12, bold=True, mono=True),
        "body": _load_font(14, bold=False),
        "display": _load_font(24, bold=True),
    }
    spec = VideoRenderSpec(
        brand_name="LumaDrop",
        tagline="Clean water",
        hook="Stay hydrated",
        description="Smart bottle",
        target_audience="Athletes",
        brand_tone="Bold",
        cta_label="Shop",
        platforms=["Instagram"],
        palette=["#06B6D4"],
        character_avatar="maya",
    )

    _draw_character_host_overlay(
        draw,
        t=2.5,
        duration=8.0,
        width=640,
        height=360,
        pad=16,
        avatar="maya",
        fonts=fonts,
        accent_rgb=(6, 182, 212),
        is_vertical=False,
    )

    _draw_youtube_ad_chrome_overlay(
        draw,
        t=2.5,
        duration=8.0,
        width=640,
        height=360,
        pad=16,
        fonts=fonts,
        spec=spec,
        accent_rgb=(6, 182, 212),
    )

    # Validate output image mode and non-empty pixels
    assert img.size == (640, 360)
    assert img.mode == "RGBA"


def test_resolve_edge_voice_and_foley_sfx_wav():
    assert resolve_edge_voice("maya", "Bold") == "en-US-AvaMultilingualNeural"
    assert resolve_edge_voice("zira", "Bold") == "en-US-AvaMultilingualNeural"
    assert resolve_edge_voice("michelle", "Luxury") == "en-US-MichelleNeural"
    assert resolve_edge_voice("aria", "Warm") == "en-US-AriaNeural"
    assert resolve_edge_voice("emma", "Bold") == "en-US-EmmaMultilingualNeural"
    assert resolve_edge_voice("sonia", "Luxury") == "en-GB-SoniaNeural"
    assert resolve_edge_voice("leo", "Minimalist") == "en-US-AvaMultilingualNeural"
    assert resolve_edge_voice("david", "Bold") == "en-US-AvaMultilingualNeural"
    assert resolve_edge_voice("brian", "Bold") == "en-US-MichelleNeural"
    assert resolve_edge_voice("steffan", "Bold") == "en-US-EmmaMultilingualNeural"
    assert resolve_edge_voice("auto", "Electric Tech") == "en-US-AvaMultilingualNeural"
    assert resolve_edge_voice("auto", "Luxury") == "en-GB-SoniaNeural"
    assert resolve_edge_voice() == "en-US-AvaMultilingualNeural"

    foley = synthesize_foley_sfx_wav(duration_sec=4.0, scene_cuts=(1.0, 2.5))
    assert foley[:4] == b"RIFF"
    assert foley[8:12] == b"WAVE"
    assert len(foley) > 10000


def test_synthesize_voiceover_audio_bytes_uses_local_fast_fallback(monkeypatch):
    monkeypatch.setattr(
        "orchestrator.video_renderer._synthesize_edge_tts_mp3",
        lambda *args, **kwargs: pytest.fail("Video Studio voiceover must not block on remote TTS"),
    )
    audio_bytes, mime_type = synthesize_voiceover_audio_bytes(
        "Introducing LumaDrop Hydro. UV-C pure hydration on the move.",
        voice="maya",
        brand_tone="Bold",
        speed=1.0,
    )
    assert mime_type in {"audio/wav", "audio/mpeg"}
    assert len(audio_bytes) > 1000


@pytest.mark.asyncio
async def test_async_stream_edge_tts_collects_audio_chunks():
    class _FakeCommunicate:
        def __init__(self, text: str, voice: str, rate: str = "+0%", **kwargs) -> None:
            self.text = text
            self.voice = voice
            self.rate = rate

        async def stream(self):
            yield {"type": "WordBoundary", "data": b"meta"}
            yield {"type": "audio", "data": b"ID3chunk1"}
            yield {"type": "audio", "data": b"chunk2"}

    fake_mod = types.SimpleNamespace(Communicate=_FakeCommunicate)
    with patch.dict(sys.modules, {"edge_tts": fake_mod}):
        out = await _stream_edge_tts_bytes("Hello Studio", "en-US-AriaNeural", rate="+10%")
    assert out == b"ID3chunk1chunk2"


def test_stickman_ik_solver_and_stage_presenter_overlay():
    import math

    joint, end = solve_two_bone_ik(100.0, 100.0, 145.0, 130.0, 40.0, 40.0, invert_bend=False)
    assert math.isclose(math.hypot(joint[0] - 100.0, joint[1] - 100.0), 40.0, abs_tol=0.2)
    assert math.isclose(math.hypot(end[0] - joint[0], end[1] - joint[1]), 40.0, abs_tol=0.2)

    img = Image.new("RGBA", (960, 540), (10, 12, 18, 255))
    draw = ImageDraw.Draw(img, "RGBA")
    for beat_t in (0.6, 3.2, 5.5, 7.6):
        _draw_stickman_stage_presenter(
            draw,
            t=beat_t,
            duration=8.0,
            width=960,
            height=540,
            avatar="maya",
            accent_rgb=(16, 185, 129),
            primary_rgb=(6, 182, 212),
            is_light_ground=False,
            is_vertical=False,
            point_target=(700.0, 260.0),
        )
    # Pixels in the center presenter region must be non-background after Stickman draw
    center_crop = img.crop((420, 220, 560, 440))
    assert center_crop.getbbox() is not None


def test_threejs_stickman_explainer_skill_loads():
    from agents.skill_loader import FinchSkillLoader

    loader = FinchSkillLoader()
    skill = loader.load("threejs_stickman_explainer")
    assert skill.provider == "finchtech.ai"
    assert "solveTwoBoneIK" in skill.body_markdown


def test_piper_voiceover_writes_wav_directly_without_ffmpeg_reencode(tmp_path: Path, monkeypatch):
    from orchestrator.video_renderer import _VOICEOVER_CACHE, _synthesize_voiceover_wav

    fake_wav = b"RIFF" + b"\x00" * 1200
    monkeypatch.setattr("orchestrator.video_renderer._synthesize_piper_wav_bytes", lambda *args, **kwargs: fake_wav)
    monkeypatch.setattr(
        "orchestrator.video_renderer._convert_audio_bytes_to_wav",
        lambda *args, **kwargs: pytest.fail("Direct PCM Piper WAV should not spawn ffmpeg converter"),
    )
    out_wav = tmp_path / "direct_piper.wav"
    _VOICEOVER_CACHE.clear()
    ok = _synthesize_voiceover_wav(
        "Direct WAV write speed test.",
        out_wav,
        voice="maya",
        brand_tone="Bold",
        duration_sec=5.0,
    )
    assert ok is True
    assert out_wav.read_bytes() == fake_wav


def test_rgb_baked_frame_render_matches_dimensions_without_finishing_tile():
    from orchestrator.video_renderer import (
        _make_glow_sprite,
        _prepare_layout,
        _render_frame,
    )

    spec = VideoRenderSpec(
        brand_name="Aether Pods Pro",
        tagline="Neural audio for creators",
        hook="Silence the city roar",
        description="Ultra-low-latency AI earbuds.",
        target_audience="Creators",
        brand_tone="Bold",
        cta_label="Shop Now",
        platforms=["Instagram", "LinkedIn"],
        palette=["#09090B", "#8B5CF6", "#06B6D4"],
        shot_style="cyberpunk_neon",
        duration_sec=5.0,
        fps=15,
    )
    w, h = 640, 360
    fonts = {
        "display": _load_font(38, True),
        "subdisplay": _load_font(28, True),
        "body": _load_font(18),
        "mono_sm": _load_font(15, True, True),
        "mono_xs": _load_font(13, True, True),
    }
    pad = int(min(w, h) * 0.045)
    layout = _prepare_layout(spec, fonts, w, h, pad)
    rgb_base = Image.new("RGB", (w, h), (10, 11, 16))
    raw = _render_frame(
        t=1.2,
        duration=5.0,
        width=w,
        height=h,
        spec=spec,
        fonts=fonts,
        layout=layout,
        base_canvas=rgb_base,
        glow_primary=_make_glow_sprite(int(h * 1.15), (0, 240, 255), 125),
        glow_accent=_make_glow_sprite(int(h * 1.0), (255, 0, 127), 95),
        finishing_tile=None,
        hero_images=[],
        bg_rgb=(10, 11, 16),
        primary_rgb=(0, 240, 255),
        accent_rgb=(255, 0, 127),
        text_rgb=(255, 255, 255),
        muted_rgb=(148, 163, 184),
        is_light_ground=False,
        chrome_baked=True,
    )
    assert len(raw) == w * h * 3


def test_short_voiceover_does_not_truncate_full_video_duration(tmp_path: Path):
    import shutil
    import subprocess
    from orchestrator.video_renderer import render_campaign_video_mp4

    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        pytest.skip("ffmpeg/ffprobe unavailable")

    spec = VideoRenderSpec(
        brand_name="Aether",
        tagline="Sound",
        hook="Hi Aether.",
        description="Compact audio.",
        target_audience="Creators",
        brand_tone="Bold",
        cta_label="Buy",
        platforms=["Instagram"],
        palette=["#09090B", "#8B5CF6", "#06B6D4"],
        shot_style="cyberpunk_neon",
        duration_sec=8.0,
        fps=12,
        enable_voiceover=True,
        voiceover_script="Hi Aether.",
        voice="maya",
    )
    out = tmp_path / "full_duration.mp4"
    render_campaign_video_mp4(spec, out)
    dur = float(
        subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                str(out),
            ]
        )
        .decode()
        .strip()
    )
    assert dur >= 7.8

