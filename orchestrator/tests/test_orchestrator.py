"""Comprehensive tests for Agent Pixelate Orchestrator, Shared Schemas & Band Adapter."""

from __future__ import annotations

import time
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from orchestrator.band_client import BandAdapter
from orchestrator.config import Settings
from orchestrator.event_bus import AsyncEventBus
from orchestrator.main import create_app
from orchestrator.storage import CampaignStore
from orchestrator.workflow import _PRODUCT_PHOTO_POOLS
from shared.schemas import (
    AgentEvent,
    AgentHandle,
    CampaignRequest,
    CampaignStatus,
    CopyOutput,
    EventType,
    PlatformCopy,
    VisualAsset,
    VisualOutput,
)


def _sample_request() -> dict:
    return {
        "brand_name": "NovaBrew",
        "product_description": "Zero-sugar sparkling cold brew infused with adaptogenic lions mane.",
        "target_audience": "Founders, designers, and late-night builders",
        "campaign_goal": "Drive launch-week waitlist signups",
        "brand_tone": "Bold, witty, electric",
        "platforms": ["Instagram", " LinkedIn ", "web banner"],
        "color_palette": ["#0B1020", "#7C3AED", "#EC4899"],
        "num_concepts": 2,
    }


def test_footwear_campaign_fallback_avoids_unrelated_nike_branding() -> None:
    shoe_photo = _PRODUCT_PHOTO_POOLS["footwear_apparel"][0]

    assert "photo-1542291026" not in shoe_photo
    assert "photo-1687511845973" in shoe_photo


def test_earbud_campaign_fallback_uses_only_earbud_packshots() -> None:
    earbuds_photos = _PRODUCT_PHOTO_POOLS["audio_earbuds"]

    assert len(earbuds_photos) == 4
    assert all("photo-1590658268037" in photo for photo in earbuds_photos)
    assert all("photo-1505740420928" not in photo for photo in earbuds_photos)


def test_health_liveness_does_not_wait_for_external_provider_checks(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    app = create_app(settings=Settings(campaign_data_dir=str(tmp_path)))

    async def provider_check_must_not_run() -> None:
        raise AssertionError("liveness must not call external provider diagnostics")

    monkeypatch.setattr(
        app.state.coordinator.agent37, "health_report", provider_check_must_not_run
    )
    monkeypatch.setattr(
        app.state.coordinator.lyzr_analyst, "health_check", provider_check_must_not_run
    )

    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert set(response.json()) == {"status", "service", "version", "timestamp"}


def test_campaign_request_strict_validation() -> None:
    req = CampaignRequest.model_validate(_sample_request())
    assert req.platforms == ["instagram", "linkedin", "web_banner"]

    bad = _sample_request()
    bad["unexpected_field"] = "forbidden"
    with pytest.raises(ValidationError):
        CampaignRequest.model_validate(bad)


def test_health_and_end_to_end_fallback_pipeline_with_websocket(tmp_path: Path) -> None:
    settings = Settings(
        campaign_data_dir=str(tmp_path),
        band_api_key=None,
        agents_service_url=None,
        enable_local_agent_fallback=True,
        ws_heartbeat_interval_s=5.0,
    )
    app = create_app(settings=settings)

    with TestClient(app) as client:
        # 1. Verify the fast Render liveness probe and detailed provider diagnostics
        health_resp = client.get("/health")
        assert health_resp.status_code == 200
        health = health_resp.json()
        assert health["status"] == "ok"
        diagnostics_resp = client.get("/health/diagnostics")
        assert diagnostics_resp.status_code == 200
        health = diagnostics_resp.json()
        assert health["band"]["transport"] == "local_fallback"
        assert "@visual_pixelate" in health["band"]["registered_agents"]
        assert "@copy_pixelate" in health["band"]["registered_agents"]

        # 2. Kick off a new campaign
        gen_resp = client.post("/api/campaigns/generate", json=_sample_request())
        assert gen_resp.status_code == 202
        gen_data = gen_resp.json()
        campaign_id = gen_data["campaign_id"]
        assert campaign_id.startswith("camp_")
        assert gen_data["ws_url"] == f"/ws/campaign/{campaign_id}"

        # 3. Stream live AgentEvent frames over WebSocket until CAMPAIGN_COMPLETED
        received_events: list[AgentEvent] = []
        with client.websocket_connect(f"/ws/campaign/{campaign_id}") as ws:
            deadline = time.monotonic() + 10.0
            while time.monotonic() < deadline:
                raw_event = ws.receive_json()
                evt = AgentEvent.model_validate(raw_event)
                received_events.append(evt)
                if evt.event_type == EventType.CAMPAIGN_COMPLETED:
                    break

        event_types = [e.event_type for e in received_events]
        assert EventType.ROOM_INITIALIZED in event_types
        assert EventType.MEMORY_STORED in event_types
        assert EventType.VISUAL_COMPLETED in event_types
        assert EventType.COPY_COMPLETED in event_types
        assert EventType.CAMPAIGN_COMPLETED in event_types

        # Verify explicit @mention handoff from @visual_pixelate -> @copy_pixelate
        handoff_events = [
            e
            for e in received_events
            if e.event_type == EventType.AGENT_MENTION
            and e.sender == AgentHandle.VISUAL.value
            and AgentHandle.COPY.value in e.mentions
        ]
        assert len(handoff_events) >= 1

        # 4. Verify GET /api/campaigns/{campaign_id} returns aggregated Visual + Copy output
        detail_resp = client.get(f"/api/campaigns/{campaign_id}")
        assert detail_resp.status_code == 200
        detail = detail_resp.json()
        assert detail["status"] == CampaignStatus.COMPLETED.value
        assert detail["visual_output"] is not None
        assert detail["copy_output"] is not None
        assert len(detail["visual_output"]["assets"]) == 2
        assert detail["visual_output"]["band_memory_id"] is not None
        assert len(detail["copy_output"]["platform_copies"]) == 3
        assert len(detail["copy_output"]["band_memory_refs"]) >= 2

        # 5. Verify generated visual asset is persisted and served via API
        asset_url = detail["visual_output"]["assets"][0]["asset_url"]
        asset_resp = client.get(asset_url)
        assert asset_resp.status_code == 200
        assert "<svg" in asset_resp.text

        # 6. Verify shared Band memories endpoint
        mem_resp = client.get(f"/api/campaigns/{campaign_id}/memories")
        assert mem_resp.status_code == 200
        memories = mem_resp.json()
        memory_keys = {m["key"] for m in memories}
        assert {"campaign_brief", "visual_brief", "campaign_copy"}.issubset(memory_keys)

        # 7. Verify on-demand Video cut generation & inline streaming response
        vid_resp = client.post(
            f"/api/campaigns/{campaign_id}/video",
            json={
                "aspect_ratio": "16:9",
                "shot_style": "obsidian_cinema",
                "enable_voiceover": True,
            },
        )
        assert vid_resp.status_code == 201
        vid_data = vid_resp.json()
        assert vid_data["mime_type"] == "video/mp4"
        assert vid_data["asset_url"].endswith(".mp4")

        # 8. Verify streaming the MP4 file with inline disposition
        stream_resp = client.get(vid_data["asset_url"])
        assert stream_resp.status_code == 200
        assert stream_resp.headers["content-type"] == "video/mp4"
        assert "inline" in stream_resp.headers.get("content-disposition", "")


def test_external_agent_callbacks_trigger_band_handoff(tmp_path: Path) -> None:
    settings = Settings(
        campaign_data_dir=str(tmp_path),
        band_api_key=None,
        agents_service_url=None,
        enable_local_agent_fallback=False,
    )
    app = create_app(settings=settings)

    with TestClient(app) as client:
        gen = client.post("/api/campaigns/generate", json=_sample_request()).json()
        cid = gen["campaign_id"]

        visual_payload = VisualOutput(
            campaign_id=cid,
            creative_direction="Electric brutalist launch aesthetic",
            mood_keywords=["electric", "kinetic"],
            color_palette=["#0B1020", "#7C3AED"],
            visual_brief_markdown="## Visual Brief\nBold purple neon can floating over obsidian grid.",
            assets=[
                VisualAsset(
                    asset_id="asset_ext_1",
                    title="Hero Can Render",
                    platform="instagram",
                    aspect_ratio="1:1",
                    prompt_used="Studio macro render of NovaBrew can",
                    asset_url="https://cdn.example.com/novabrew-hero.png",
                )
            ],
        )
        vis_resp = client.post(
            f"/api/campaigns/{cid}/callbacks/visual",
            json=visual_payload.model_dump(mode="json"),
        )
        assert vis_resp.status_code == 200
        vis_state = vis_resp.json()
        assert vis_state["visual_output"]["band_memory_id"] is not None

        copy_payload = CopyOutput(
            campaign_id=cid,
            campaign_tagline="Fuel Your Midnight Build.",
            brand_voice_summary="Sharp, energetic, founder-native.",
            key_messages=["Zero sugar", "Adaptogenic clarity"],
            platform_copies=[
                PlatformCopy(
                    platform="instagram",
                    headline="Midnight clarity in a can.",
                    body_copy="Sparkling cold brew built for late-night shipping.",
                    call_to_action="Claim your drop",
                    hashtags=["#NovaBrew"],
                    linked_asset_id="asset_ext_1",
                )
            ],
            band_memory_refs=[vis_state["visual_output"]["band_memory_id"]],
        )
        copy_resp = client.post(
            f"/api/campaigns/{cid}/callbacks/copy",
            json=copy_payload.model_dump(mode="json"),
        )
        assert copy_resp.status_code == 200
        final_state = copy_resp.json()
        assert final_state["status"] == CampaignStatus.COMPLETED.value
        assert final_state["copy_output"]["campaign_tagline"] == "Fuel Your Midnight Build."

        # Verify 404 on unknown campaign
        assert client.get("/api/campaigns/camp_does_not_exist").status_code == 404


@pytest.mark.asyncio
async def test_live_band_rest_adapter_requests(tmp_path: Path) -> None:
    """Verify BandAdapter hits real Band REST API endpoints when BAND_API_KEY is present."""
    recorded_calls: list[tuple[str, str, str | None]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        recorded_calls.append(
            (request.method, request.url.path, request.headers.get("X-API-Key"))
        )
        if request.method == "GET" and request.url.path == "/api/v1/me/agents":
            return httpx.Response(200, json={"data": []})
        if request.method == "POST" and request.url.path == "/api/v1/me/agents":
            return httpx.Response(201, json={"data": {"id": "band_ag_123"}})
        if request.method == "POST" and request.url.path == "/api/v1/agent/chats":
            return httpx.Response(201, json={"data": {"id": "band_room_999"}})
        if request.method == "POST" and request.url.path.endswith("/context"):
            return httpx.Response(201, json={"data": {"id": "band_mem_777"}})
        if request.method == "POST" and request.url.path.endswith("/messages"):
            return httpx.Response(201, json={"data": {"id": "band_msg_555"}})
        return httpx.Response(200, json={"data": []})

    settings = Settings(
        campaign_data_dir=str(tmp_path),
        band_api_key="band_test_secret_key",
        band_rest_url="https://app.band.ai",
    )
    store = CampaignStore(tmp_path)
    bus = AsyncEventBus()
    band = BandAdapter(settings=settings, event_bus=bus, store=store)
    band._http = httpx.AsyncClient(
        base_url="https://app.band.ai",
        transport=httpx.MockTransport(handler),
    )

    try:
        identities = await band.register_agent_identities()
        assert identities["@visual_pixelate"].registered_remote is True
        assert identities["@copy_pixelate"].registered_remote is True

        room = await band.create_campaign_room("camp_live1", "NovaBrew")
        assert room.room_id == "band_room_999"
        assert room.transport == "band"

        mem = await band.store_memory(
            campaign_id="camp_live1",
            room_id=room.room_id,
            author="@visual_pixelate",
            key="visual_brief",
            content="Electric neon aesthetic brief",
        )
        assert mem.memory_id == "band_mem_777"

        evt = await band.post_room_message(
            campaign_id="camp_live1",
            room_id=room.room_id,
            sender="@visual_pixelate",
            message="@copy_pixelate Visual brief ready in Band Memory!",
            event_type=EventType.AGENT_MENTION,
            trigger_mentions=False,
        )
        assert evt.event_id == "band_msg_555"
        assert evt.transport == "band"
        assert evt.mentions == ["@copy_pixelate"]

        paths = [path for _, path, _ in recorded_calls]
        assert "/api/v1/me/agents" in paths
        assert "/api/v1/agent/chats" in paths
        assert "/api/v1/agent/chats/band_room_999/context" in paths
        assert "/api/v1/agent/chats/band_room_999/messages" in paths
        assert all(key == "band_test_secret_key" for _, _, key in recorded_calls)
    finally:
        await band.shutdown()


def test_voiceover_synthesis_api_and_expanded_slop_critic(tmp_path: Path) -> None:
    """Verify POST /api/voiceover/synthesize returns playable audio and BandCritic catches expanded AI slop."""
    from orchestrator.band_control_plane import BandCriticEngine
    from shared.schemas import CampaignResponse

    settings = Settings(
        campaign_data_dir=str(tmp_path),
        band_api_key=None,
        agents_service_url=None,
        enable_local_agent_fallback=True,
    )
    app = create_app(settings=settings)

    with TestClient(app) as client:
        resp = client.post(
            "/api/voiceover/synthesize",
            json={
                "text": "Meet NovaBrew. Sparkling cold brew built for late-night creators.",
                "voice": "maya",
                "brand_tone": "Bold",
                "speed": 1.0,
            },
        )
        assert resp.status_code == 200
        assert resp.headers["content-type"].startswith("audio/")
        assert len(resp.content) > 1000

        bad_resp = client.post("/api/voiceover/synthesize", json={"text": ""})
        assert bad_resp.status_code == 422

    sloppy_copy = CopyOutput(
        campaign_id="camp_slop",
        campaign_tagline="Let that sink in.",
        brand_voice_summary="Minimal and direct",
        key_messages=["Clean water"],
        platform_copies=[
            PlatformCopy(
                platform="instagram",
                headline="Delve into hydration",
                body_copy="Seamless ecosystem built for athletes.",
                call_to_action="Shop Now",
                hashtags=["#NovaBrew"],
            )
        ],
    )
    sloppy_campaign = CampaignResponse(
        campaign_id="camp_slop",
        room_id="room_slop",
        request=CampaignRequest.model_validate(_sample_request()),
        copy_output=sloppy_copy,
    )
    report = BandCriticEngine().evaluate(sloppy_campaign, [])
    copy_check = next(c for c in report.checks if c.category == "copy_conversion")
    assert copy_check.passed is False


def test_five_sponsor_apis_lyzr_agent37_finch_adal_and_band(tmp_path: Path) -> None:
    """Verify live FastAPI endpoints exposing all 5 sponsor stacks after campaign creation."""
    settings = Settings(
        campaign_data_dir=str(tmp_path),
        band_api_key=None,
        agents_service_url=None,
        enable_local_agent_fallback=True,
    )
    app = create_app(settings=settings)

    with TestClient(app) as client:
        # 1. Detailed diagnostics retain all 5 sponsor blocks off the liveness path
        health = client.get("/health/diagnostics").json()
        assert {"band", "adal", "finch", "lyzr", "agent37"} <= set(health.keys())
        assert health["finch"]["total_skills"] >= 9
        assert "lyzr_sdk_installed" in health["lyzr"]
        assert health["agent37"]["volume_name"] == "pixelate-campaign-assets"

        # 2. Generate campaign & poll completion
        cid = client.post("/api/campaigns/generate", json=_sample_request()).json()["campaign_id"]
        for _ in range(100):
            camp = client.get(f"/api/campaigns/{cid}").json()
            if camp["status"] == CampaignStatus.COMPLETED.value:
                break
            time.sleep(0.1)
        assert camp["status"] == CampaignStatus.COMPLETED.value
        assert camp["lyzr_intel"] is not None

        # 3. Lyzr GET & POST endpoints
        lyzr_get = client.get(f"/api/campaigns/{cid}/lyzr/intel")
        assert lyzr_get.status_code == 200
        assert lyzr_get.json()["campaign_id"] == cid

        lyzr_post = client.post(f"/api/campaigns/{cid}/lyzr/analyze")
        assert lyzr_post.status_code == 200
        assert len(lyzr_post.json()["enhanced_copy_variants"]) == 3

        # 4. Finch Skills Catalog & Invocation Telemetry endpoint
        finch_resp = client.get("/api/finch/skills")
        assert finch_resp.status_code == 200
        finch_data = finch_resp.json()
        assert len(finch_data["skills"]) >= 9
        assert finch_data["telemetry"]["total_invocations"] >= 1

        # 5. AdaL Traces & Session Memory endpoint
        adal_resp = client.get(f"/api/campaigns/{cid}/adal/traces")
        assert adal_resp.status_code == 200
        adal_data = adal_resp.json()
        assert adal_data["span_count"] >= 1
        assert len(adal_data["optimizer_history"]) >= 1

        # 6. Agent37 Status & Logs endpoint + BAND Governance Report
        a37_status = client.get("/api/agent37/status")
        assert a37_status.status_code == 200
        assert a37_status.json()["health"]["persistent_mount_path"] == "/data/campaigns"

        gov_resp = client.get("/api/band/governance-report")
        assert gov_resp.status_code == 200
        assert gov_resp.json()["total_campaigns"] >= 1


def test_category_classifier_avoids_substring_collisions_and_gemini_image_contract(
    tmp_path: Path, monkeypatch
) -> None:
    """Verify word-boundary product classification (AetherFlow AI -> saas_software) and Gemini generateContent image parsing."""
    import base64
    from orchestrator.band_client import BandAdapter
    from orchestrator.event_bus import AsyncEventBus
    from orchestrator.storage import CampaignStore
    from orchestrator.workflow import CampaignCoordinator, _detect_product_category

    assert (
        _detect_product_category(
            "AetherFlow AI",
            "Autonomous agentic workflow engine for engineering teams. Dispatches multi-agent PR reviews, verifies WCAG, syncs repos.",
        )
        == "saas_software"
    )
    assert (
        _detect_product_category(
            "Solafide Ambient Hub",
            "Machined aluminum smart climate and ambient lighting orchestrator with matte OLED voice dial.",
        )
        == "smart_home"
    )
    assert (
        _detect_product_category(
            "Veloce Carbon Strider",
            "Featherlight carbon-plate marathon racing shoes with supercritical foam.",
        )
        == "footwear_apparel"
    )
    assert _detect_product_category("Aether Pods Pro", "Neural acoustic earbuds") == "audio_earbuds"
    assert (
        _detect_product_category("ZeroVault Defense", "Zero-trust firewall and SOC2 encryption telemetry platform")
        == "cyber_security"
    )
    assert (
        _detect_product_category("LedgerFlow", "Automated B2B fintech treasury and invoice payments ledger")
        == "fintech_finance"
    )
    assert (
        _detect_product_category("CarePulse Clinic", "Telehealth diagnostics and longitudinal patient health monitoring")
        == "health_medtech"
    )
    from orchestrator.workflow import _resolve_domain_cta
    assert _resolve_domain_cta("saas_software", "instagram", "Bold") == "Start Free Trial"
    assert _resolve_domain_cta("saas_software", "linkedin", "Bold") == "Deploy Workflow"

    # Exercise live Gemini native generateContent image contract via mock AsyncClient
    png_b64 = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"0" * 64).decode("ascii")
    recorded_urls: list[str] = []

    class _FakeResp:
        def __init__(self, status_code: int, payload: dict):
            self.status_code = status_code
            self._payload = payload
            self.text = ""

        def json(self) -> dict:
            return self._payload

    class _FakeAsyncClient:
        async def post(self, url: str, **kwargs):
            recorded_urls.append(url)
            return _FakeResp(
                200,
                {
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {"text": "Generated."},
                                    {"inlineData": {"mimeType": "image/png", "data": png_b64}},
                                ]
                            }
                        }
                    ]
                },
            )

    import asyncio

    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    settings = Settings(campaign_data_dir=str(tmp_path), gemini_api_key="test_gemini_key")
    store = CampaignStore(tmp_path)
    bus = AsyncEventBus()
    band = BandAdapter(settings=settings, event_bus=bus, store=store)
    coord = CampaignCoordinator(settings=settings, store=store, event_bus=bus, band=band)
    coord._http = _FakeAsyncClient()  # type: ignore[assignment]

    result = asyncio.run(
        coord._gemini_generate_image("Dark SaaS architecture dashboard", aspect_ratio="16:9")
    )
    assert result is not None
    raw_bytes, mime = result
    assert mime == "image/png"
    assert raw_bytes.startswith(b"\x89PNG")
    assert any(":generateContent" in u and "gemini-2.5-flash-image" in u for u in recorded_urls)


def test_frontend_html_and_sw_disable_browser_caching(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    (tmp_path / "index.html").write_text("<html><body>ok</body></html>", encoding="utf-8")
    (tmp_path / "sw.js").write_text("const CACHE_NAME='v2';", encoding="utf-8")
    monkeypatch.setenv("FRONTEND_DIST_DIR", str(tmp_path))

    app = create_app()
    with TestClient(app) as client:
        root_resp = client.get("/")
        assert root_resp.status_code == 200
        assert root_resp.headers.get("cache-control") == "no-cache, must-revalidate"

        sw_resp = client.get("/sw.js")
        assert sw_resp.status_code == 200
        assert sw_resp.headers.get("cache-control") == "no-cache, must-revalidate"
