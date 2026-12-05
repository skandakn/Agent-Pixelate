"""Tests for the Automated 5-Stage Video Production Pipeline & API routes."""

from __future__ import annotations

from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from agents.skill_loader import FinchSkillLoader
from orchestrator.config import Settings
from orchestrator.main import create_app
from orchestrator.video_pipeline import select_director_plan
from orchestrator.video_renderer import (
    VideoRenderSpec,
    inspect_mp4_artifact,
    prepare_shared_video_audio,
)
from shared.schemas import (
    CampaignRequest,
    CampaignResponse,
    CampaignStatus,
    VideoPipelineRequest,
    VisualAsset,
)


def _fake_campaign(*, brand: str = "LumaDrop", tone: str = "Minimalist", desc: str = "Self-cleaning insulated water bottle") -> CampaignResponse:
    return CampaignResponse(
        campaign_id="camp_vpipe_unit",
        status=CampaignStatus.COMPLETED,
        room_id="room_vpipe",
        request=CampaignRequest(
            brand_name=brand,
            product_description=desc,
            target_audience="Urban creators and builders",
            brand_tone=tone,
            platforms=["Instagram", "LinkedIn"],
        ),
    )


def test_video_pipeline_defaults_to_smooth_frame_rate() -> None:
    assert VideoPipelineRequest().fps == 24


def test_select_director_plan_matches_tones_domains_and_presets() -> None:
    luxury = select_director_plan(
        _fake_campaign(brand="Lumina", tone="Luxury", desc="Botanical restorative night elixir"),
        VideoPipelineRequest(preset="social_duo"),
    )
    assert luxury.shot_style == "luxury_editorial"
    assert luxury.avatar == "aria"
    assert len(luxury.cuts) == 2
    assert [c.aspect_ratio for c in luxury.cuts] == ["16:9", "9:16"]

    ai_ab = select_director_plan(
        _fake_campaign(brand="AetherFlow AI", tone="Bold", desc="Autonomous AI DevTools PR review workflow"),
        VideoPipelineRequest(preset="ab_suite"),
    )
    assert ai_ab.shot_style == "cyberpunk_neon"
    assert ai_ab.variant_style == "kinetic_type"
    assert len(ai_ab.cuts) == 3
    assert ai_ab.cuts[-1].cut_role == "ab_variant"

    shorts = select_director_plan(
        _fake_campaign(brand="NovaPop", tone="Playful", desc="Sparkling adaptogenic soda"),
        VideoPipelineRequest(preset="shorts_vertical"),
    )
    assert shorts.shot_style == "vox_collage"
    assert shorts.avatar == "pixel"
    assert [c.aspect_ratio for c in shorts.cuts] == ["9:16"]


def test_video_production_automation_skill_loads() -> None:
    loader = FinchSkillLoader()
    skill = loader.load("video_production_automation")
    assert skill.provider == "finchtech.ai"
    assert "director_plan" in skill.body_markdown
    assert "agent37_qa" in skill.body_markdown


def test_prepare_shared_audio_and_inspect_mp4_artifact(tmp_path: Path) -> None:
    spec = VideoRenderSpec(
        brand_name="TestBrand",
        tagline="Precision Hydration",
        hook="Drink Smarter",
        description="UV-C self-cleaning water bottle",
        target_audience="Athletes",
        brand_tone="Minimalist",
        cta_label="Shop Now",
        platforms=["Instagram", "LinkedIn"],
        palette=["#0B1020", "#10B981", "#22D3EE"],
        enable_voiceover=True,
        voice="zira",
    )
    warm = prepare_shared_video_audio(spec)
    assert warm["soundtrack_cached"] is True
    assert warm["voiceover_ready"] is True
    assert int(warm["voiceover_bytes"]) > 0

    missing = inspect_mp4_artifact(tmp_path / "missing.mp4")
    assert missing["exists"] is False
    assert missing["qa_passed"] is False

    valid_mp4 = tmp_path / "valid_sample.mp4"
    valid_mp4.write_bytes(b"\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2" + (b"\x00" * 5120))
    audit = inspect_mp4_artifact(valid_mp4)
    assert audit["exists"] is True
    assert audit["has_ftyp_box"] is True
    assert audit["qa_passed"] is True
    assert int(audit["qa_score"]) >= 88


def test_video_pipeline_api_executes_5_stages_and_persists_cuts(tmp_path: Path, monkeypatch) -> None:
    settings = Settings(
        campaign_data_dir=str(tmp_path),
        band_api_key=None,
        agents_service_url=None,
        enable_local_agent_fallback=True,
    )
    app = create_app(settings=settings)

    with TestClient(app) as client:
        async def _unexpected_remote_qa(*args, **kwargs):
            raise AssertionError("Video QA must inspect the locally rendered MP4 without remote sandbox setup")

        monkeypatch.setattr(app.state.coordinator.agent37, "run_campaign_render_job", _unexpected_remote_qa)
        gen = client.post(
            "/api/campaigns/generate",
            json={
                "brand_name": "AetherFlow AI",
                "product_description": "Autonomous multi-agent AI workflow engine for engineering PR reviews.",
                "target_audience": "Staff platform engineers",
                "brand_tone": "Bold",
                "platforms": ["LinkedIn", "Meta Ads"],
                "num_concepts": 1,
            },
        )
        assert gen.status_code == 202
        campaign_id = gen.json()["campaign_id"]

        # Wait briefly for fallback local campaign completion
        import time

        for _ in range(120):
            detail = client.get(f"/api/campaigns/{campaign_id}").json()
            if detail["status"] == "completed":
                break
            time.sleep(0.05)

        fake_mp4_bytes = b"\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2" + (b"\x00" * 6000)

        async def _fast_mock_render(
            self,
            *,
            campaign: CampaignResponse,
            palette: list[str],
            aspect_ratio: str = "16:9",
            shot_style: str = "obsidian_cinema",
            hero_image_paths=None,
            enable_voiceover: bool = True,
            voice: str = "auto",
            voiceover_script: str | None = None,
            enable_character: bool = True,
            character_avatar: str = "maya",
            character_position: str = "pip_bottom_right",
            fps: int = 20,
            duration_sec: float = 8.0,
        ) -> VisualAsset:
            ar_slug = aspect_ratio.replace(":", "x")
            asset_id = f"video_{shot_style}_{ar_slug}_test"
            filename = f"{asset_id}.mp4"
            out_path = self.store.assets_dir(campaign.campaign_id) / filename
            out_path.write_bytes(fake_mp4_bytes)
            return VisualAsset(
                asset_id=asset_id,
                title=f"{campaign.request.brand_name} {aspect_ratio} Cut",
                platform="video_reel" if aspect_ratio == "9:16" else "video_cinema",
                aspect_ratio=aspect_ratio,
                prompt_used=f"{shot_style} test",
                file_path=str(out_path),
                asset_url=f"/api/campaigns/{campaign.campaign_id}/assets/{filename}",
                mime_type="video/mp4",
                width=360 if aspect_ratio == "9:16" else 640,
                height=640 if aspect_ratio == "9:16" else 360,
                color_tokens=palette,
            )

        with patch("orchestrator.workflow.CampaignCoordinator._render_video_asset", _fast_mock_render):
            res = client.post(
                f"/api/campaigns/{campaign_id}/video-pipeline",
                json={"preset": "ab_suite", "enable_voiceover": True, "enable_character": True},
                headers={"X-Correlation-ID": "corr_vpipe_e2e"},
            )
        assert res.status_code == 201
        assert res.headers.get("X-Correlation-ID") == "corr_vpipe_e2e"
        run = res.json()
        assert run["status"] == "completed"
        assert run["preset"] == "ab_suite"
        assert len(run["stages"]) == 5
        assert all(st["status"] == "completed" for st in run["stages"])
        assert len(run["cuts"]) == 3
        assert run["qa_score"] == 100
        assert all(cut["qa_passed"] and cut["file_size_bytes"] == len(fake_mp4_bytes) for cut in run["cuts"])
        assert all(cut["agent37_job_id"] is None for cut in run["cuts"])
        qa_stage = next(stage for stage in run["stages"] if stage["stage_id"] == "agent37_qa")
        assert qa_stage["sponsor_tag"] == "Local FFprobe"
        assert "Local MP4 QA" in qa_stage["detail"]

        # Verify GET endpoint returns persisted run & AdaL trace includes automated span
        get_res = client.get(f"/api/campaigns/{campaign_id}/video-pipeline")
        assert get_res.status_code == 200
        assert get_res.json()["pipeline_id"] == run["pipeline_id"]

        traces = client.get(f"/api/campaigns/{campaign_id}/adal/traces").json()
        span_names = [s["name"] for s in traces.get("spans", [])]
        assert "video_pipeline.automated_run" in span_names

        room = client.get(f"/api/campaigns/{campaign_id}/band/room").json()
        event_types = {m["event_type"] for m in room["messages"]}
        assert "video_pipeline_stage" in event_types


def test_manual_video_render_does_not_wait_for_agent37_sandbox(tmp_path: Path, monkeypatch) -> None:
    settings = Settings(
        campaign_data_dir=str(tmp_path),
        band_api_key=None,
        agents_service_url=None,
        enable_local_agent_fallback=True,
    )
    app = create_app(settings=settings)

    with TestClient(app) as client:
        generated = client.post(
            "/api/campaigns/generate",
            json={
                "brand_name": "QuickCut",
                "product_description": "A lightweight portable audio speaker.",
                "target_audience": "People on the go",
                "brand_tone": "Bold",
                "platforms": ["YouTube"],
                "num_concepts": 1,
            },
        )
        assert generated.status_code == 202
        campaign_id = generated.json()["campaign_id"]
        coordinator = app.state.coordinator

        async def _unexpected_remote_render_job(*args, **kwargs):
            raise AssertionError("Manual MP4 rendering must not wait for an Agent37 sandbox")

        async def _fast_local_render(**kwargs) -> VisualAsset:
            campaign = kwargs["campaign"]
            asset_path = coordinator.store.assets_dir(campaign.campaign_id) / "fast-cut.mp4"
            asset_path.write_bytes(b"\x00\x00\x00\x18ftypisom" + b"\x00" * 4096)
            return VisualAsset(
                asset_id="video_fast_test",
                title="QuickCut Fast Cut",
                platform="video_cinema",
                aspect_ratio="16:9",
                prompt_used="test render",
                file_path=str(asset_path),
                asset_url=f"/api/campaigns/{campaign.campaign_id}/assets/fast-cut.mp4",
                mime_type="video/mp4",
                width=1280,
                height=720,
                color_tokens=["#000000", "#10B981"],
            )

        monkeypatch.setattr(coordinator.agent37, "run_campaign_render_job", _unexpected_remote_render_job)
        monkeypatch.setattr(coordinator, "_render_video_asset", _fast_local_render)
        response = client.post(
            f"/api/campaigns/{campaign_id}/video",
            json={"aspect_ratio": "16:9", "shot_style": "obsidian_cinema", "enable_voiceover": False},
        )

    assert response.status_code == 201
    assert response.json()["asset_id"] == "video_fast_test"


def test_auto_render_video_triggers_on_copy_completion_when_enabled(tmp_path: Path, monkeypatch) -> None:
    """Verify AUTO_RENDER_VIDEO=true automatically runs the Stickman 5-stage pipeline once copy finishes."""
    from orchestrator.workflow import CampaignCoordinator

    monkeypatch.setenv("AUTO_RENDER_VIDEO", "true")
    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    monkeypatch.setattr("orchestrator.workflow.shutil.which", lambda name: "/usr/bin/ffmpeg" if name == "ffmpeg" else None)

    settings = Settings(
        campaign_data_dir=str(tmp_path),
        band_api_key=None,
        agents_service_url=None,
        enable_local_agent_fallback=True,
    )
    app = create_app(settings=settings)
    spawned_tasks: list[str] = []

    with TestClient(app) as client:
        coord: CampaignCoordinator = app.state.coordinator
        orig_spawn = coord._spawn

        def _spy_spawn(coro, name: str | None = None):
            if name:
                spawned_tasks.append(name)
            return orig_spawn(coro, name=name)

        monkeypatch.setattr(coord, "_spawn", _spy_spawn)

        async def _fake_bg_pipeline(**kwargs):
            return None

        async def _no_net_photo(*args, **kwargs):
            return None

        async def _no_net_gemini(*args, **kwargs):
            return None

        monkeypatch.setattr(coord, "_render_background_video", _fake_bg_pipeline)
        monkeypatch.setattr(coord, "_get_product_photo_bytes", _no_net_photo)
        monkeypatch.setattr(coord, "_gemini_generate_json", _no_net_gemini)

        gen = client.post(
            "/api/campaigns/generate",
            json={
                "brand_name": "LumaDrop",
                "product_description": "Self-cleaning UV-C smart insulated water bottle crafted from titanium.",
                "target_audience": "Athletes and builders",
                "brand_tone": "Minimalist",
                "platforms": ["Instagram"],
                "num_concepts": 1,
            },
        )
        assert gen.status_code == 202
        cid = gen.json()["campaign_id"]

        import time
        for _ in range(120):
            detail = client.get(f"/api/campaigns/{cid}").json()
            if any(name.startswith(f"bg-video-pipeline-{cid}") for name in spawned_tasks):
                break
            time.sleep(0.05)

        assert any(name.startswith(f"bg-video-pipeline-{cid}") for name in spawned_tasks)

