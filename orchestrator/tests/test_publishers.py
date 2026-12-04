from __future__ import annotations

import asyncio
import json
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi.testclient import TestClient

from orchestrator.config import Settings
from orchestrator.main import create_app
from orchestrator.publishers import ConnectedAccount, PublisherService
from orchestrator.storage import CampaignStore
from shared.schemas import (
    CampaignRequest,
    CampaignResponse,
    CampaignStatus,
    CopyOutput,
    MetaAdCopySelection,
    PlatformCopy,
    PublishRequest,
    VisualAsset,
    VisualOutput,
)


class FakeSecretManager:
    def get_secret(self, key: str, default: str | None = None) -> str | None:
        return {
            "LINKEDIN_CLIENT_SECRET": "private-linkedin-test-secret",
            "META_CLIENT_SECRET": "private-meta-test-secret",
        }.get(key, default)


def completed_campaign(tmp_path: Path, *, asset_url: str = "/asset.png") -> CampaignResponse:
    request = CampaignRequest(
        brand_name="NovaBrew",
        product_description="Sparkling cold brew",
        target_audience="Founders",
        campaign_goal="Grow waitlist",
        brand_tone="Bold",
        platforms=["linkedin", "instagram", "meta_ads"],
        color_palette=["#111111", "#FFFFFF"],
    )
    asset = VisualAsset(
        asset_id="asset_hero",
        title="NovaBrew hero",
        platform="instagram",
        prompt_used="Studio product hero",
        asset_url=asset_url,
        mime_type="image/png",
    )
    return CampaignResponse(
        campaign_id="camp_publish_test",
        status=CampaignStatus.COMPLETED,
        room_id="room_publish_test",
        request=request,
        visual_output=VisualOutput(
            campaign_id="camp_publish_test",
            creative_direction="Dark studio product hero",
            visual_brief_markdown="Hero asset for launch.",
            assets=[asset],
        ),
        copy_output=CopyOutput(
            campaign_id="camp_publish_test",
            campaign_tagline="Fuel the next build.",
            brand_voice_summary="Bold and direct.",
            platform_copies=[
                PlatformCopy(
                    platform="linkedin",
                    headline="Build past midnight.",
                    body_copy="A sparkling cold brew for the people shipping tomorrow.",
                    call_to_action="Join the waitlist",
                    hashtags=["#NovaBrew"],
                    linked_asset_id="asset_hero",
                ),
                PlatformCopy(
                    platform="instagram",
                    headline="Midnight clarity.",
                    body_copy="A brighter cold brew for late-night builders.",
                    call_to_action="Find your focus",
                    hashtags=["#NovaBrew"],
                    linked_asset_id="asset_hero",
                ),
            ],
        ),
    )


def mock_client(handler):
    return lambda **kwargs: httpx.AsyncClient(transport=httpx.MockTransport(handler), **kwargs)


def test_oauth_url_state_exchange_and_masked_status(tmp_path: Path) -> None:
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        if request.url.path.endswith("/accessToken"):
            return httpx.Response(200, json={"access_token": "very-long-private-linked-in-token", "expires_in": 3600})
        if request.url.path.endswith("/userinfo"):
            return httpx.Response(200, json={"sub": "12345", "name": "Pixelate member"})
        return httpx.Response(404)

    service = PublisherService(
        Settings(
            campaign_data_dir=str(tmp_path),
            linkedin_client_id="linkedin-public-client-id",
        ),
        CampaignStore(tmp_path),
        secret_manager=FakeSecretManager(),
        http_client_factory=mock_client(handler),
    )
    auth = asyncio.run(service.authorization_url("linkedin"))
    assert auth.configured is True
    query = parse_qs(urlparse(auth.authorization_url or "").query)
    assert "w_member_social" in query["scope"][0]
    assert query["redirect_uri"][0].endswith("/api/integrations/linkedin/callback")

    account = asyncio.run(
        service.handle_callback("linkedin", code="one-time-code", state=query["state"][0])
    )
    assert account.account_id == "urn:li:person:12345"
    status = service.status().model_dump_json()
    assert "very-long-private-linked-in-token" not in status
    assert "****" in status or "very...ken" in status
    assert "private-linkedin-test-secret" not in status
    assert len(calls) == 2

    with pytest.raises(PermissionError):
        asyncio.run(service.handle_callback("linkedin", code="reuse", state=query["state"][0]))


def test_publish_approval_gate_and_sandbox_fallback(tmp_path: Path) -> None:
    campaign = completed_campaign(tmp_path)
    store = CampaignStore(tmp_path)
    service = PublisherService(Settings(campaign_data_dir=str(tmp_path)), store)
    sandbox_request = PublishRequest(targets=["linkedin"])
    receipts = asyncio.run(
        service.publish(campaign, sandbox_request, correlation_id="corr-sandbox", public_base_url="https://studio.example")
    )
    assert receipts[0].status == "sandbox_simulated"
    assert receipts[0].mode == "sandbox_dry_run"
    assert receipts[0].external_id.startswith("sandbox_")

    live_service = PublisherService(
        Settings(campaign_data_dir=str(tmp_path), linkedin_client_id="client-id"),
        store,
        secret_manager=FakeSecretManager(),
    )
    live_service.vault.save(
        "linkedin",
        ConnectedAccount(
            access_token="live-private-token",
            expires_at=None,
            account_id="urn:li:person:12345",
            account_label="NovaBrew",
            scopes=["w_member_social"],
        ),
    )
    with pytest.raises(PermissionError, match="Confirm campaign approval"):
        asyncio.run(
            live_service.publish(
                campaign,
                sandbox_request,
                correlation_id="corr-gate",
                public_base_url="https://studio.example",
            )
        )


def test_linkedin_image_upload_and_posts_api_contract(tmp_path: Path) -> None:
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        if request.url.path.endswith("/images"):
            return httpx.Response(
                200,
                json={"value": {"uploadUrl": "https://upload.example.test/signed", "image": "urn:li:image:asset"}},
            )
        if request.url.path == "/signed":
            return httpx.Response(201)
        if request.url.path.endswith("/posts"):
            body = json.loads(request.content)
            assert body["lifecycleState"] == "PUBLISHED"
            assert body["author"] == "urn:li:person:12345"
            assert body["content"]["media"]["id"] == "urn:li:image:asset"
            assert request.headers["Linkedin-Version"] == "202611"
            return httpx.Response(201, headers={"x-restli-id": "urn:li:share:post123"})
        return httpx.Response(404)

    store = CampaignStore(tmp_path)
    campaign = completed_campaign(tmp_path)
    image_path = asyncio.run(store.write_asset_bytes(campaign.campaign_id, "hero.png", b"PNG image bytes"))
    campaign.visual_output.assets[0].file_path = str(image_path)
    service = PublisherService(
        Settings(campaign_data_dir=str(tmp_path), linkedin_client_id="client-id"),
        store,
        secret_manager=FakeSecretManager(),
        http_client_factory=mock_client(handler),
    )
    service.vault.save(
        "linkedin",
        ConnectedAccount("linkedin-private-token", None, "urn:li:person:12345", "NovaBrew", ["w_member_social"]),
    )
    receipts = asyncio.run(
        service.publish(
            campaign,
            PublishRequest(targets=["linkedin"], approval_confirmed=True),
            correlation_id="corr-linkedin",
            public_base_url="https://studio.example",
        )
    )
    assert receipts[0].status == "published"
    assert receipts[0].external_id == "urn:li:share:post123"
    assert [request.method for request in calls] == ["POST", "PUT", "POST"]
    assert "linkedin-private-token" not in json.dumps(receipts[0].model_dump())


def test_instagram_container_and_publish_contract(tmp_path: Path, monkeypatch) -> None:
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        if request.url.path.endswith("/media_publish"):
            return httpx.Response(200, json={"id": "ig-media-123"})
        if request.url.path.endswith("/media") and request.method == "POST":
            form = parse_qs(request.content.decode())
            assert form["image_url"][0] == "https://cdn.example.test/hero.png"
            return httpx.Response(200, json={"id": "ig-container-123"})
        if request.url.path.endswith("/ig-media-123"):
            return httpx.Response(200, json={"id": "ig-media-123", "permalink": "https://www.instagram.com/p/example/"})
        return httpx.Response(404)

    service = PublisherService(
        Settings(campaign_data_dir=str(tmp_path), meta_client_id="meta-client-id"),
        CampaignStore(tmp_path),
        secret_manager=FakeSecretManager(),
        http_client_factory=mock_client(handler),
    )
    service.vault.save(
        "meta_instagram",
        ConnectedAccount("meta-private-token", None, "ig-account-123", "@novabrew", [], []),
    )
    receipts = asyncio.run(
        service.publish(
            completed_campaign(tmp_path, asset_url="https://cdn.example.test/hero.png"),
            PublishRequest(targets=["instagram"], approval_confirmed=True),
            correlation_id="corr-instagram",
            public_base_url="https://studio.example",
        )
    )
    assert receipts[0].status == "published"
    assert receipts[0].external_id == "ig-media-123"
    assert receipts[0].external_url == "https://www.instagram.com/p/example/"
    assert [call.url.path.rsplit("/", 1)[-1] for call in calls] == ["media", "media_publish", "ig-media-123"]

    video_calls: list[httpx.Request] = []
    poll_count = 0

    def video_handler(request: httpx.Request) -> httpx.Response:
        nonlocal poll_count
        video_calls.append(request)
        if request.method == "POST" and request.url.path.endswith("/media"):
            form = parse_qs(request.content.decode())
            assert form["media_type"] == ["REELS"]
            assert form["video_url"] == ["https://cdn.example.test/hero.mp4"]
            return httpx.Response(200, json={"id": "ig-video-container"})
        if request.method == "GET" and request.url.path.endswith("/ig-video-container"):
            poll_count += 1
            state = "IN_PROGRESS" if poll_count == 1 else "FINISHED"
            return httpx.Response(200, json={"status_code": state})
        if request.method == "POST" and request.url.path.endswith("/media_publish"):
            return httpx.Response(200, json={"id": "ig-video-123"})
        if request.method == "GET" and request.url.path.endswith("/ig-video-123"):
            return httpx.Response(200, json={"id": "ig-video-123", "permalink": "https://www.instagram.com/reel/example/"})
        return httpx.Response(404)

    async def no_wait(_seconds: float) -> None:
        return None

    monkeypatch.setattr("orchestrator.publishers.asyncio.sleep", no_wait)
    video_service = PublisherService(
        Settings(campaign_data_dir=str(tmp_path), meta_client_id="meta-client-id"),
        CampaignStore(tmp_path),
        secret_manager=FakeSecretManager(),
        http_client_factory=mock_client(video_handler),
    )
    video_service.vault.save(
        "meta_instagram",
        ConnectedAccount("meta-test-token", None, "ig-account-123", "@novabrew", [], []),
    )
    video_campaign = completed_campaign(tmp_path, asset_url="https://cdn.example.test/hero.mp4")
    video_campaign.visual_output.assets[0].mime_type = "video/mp4"
    video_receipt = asyncio.run(
        video_service.publish(
            video_campaign,
            PublishRequest(targets=["instagram"], approval_confirmed=True),
            correlation_id="corr-instagram-video",
            public_base_url="https://studio.example",
        )
    )
    assert video_receipt[0].status == "published"
    assert poll_count == 2
    assert [request.method for request in video_calls] == ["POST", "GET", "GET", "POST", "GET"]


def test_linkedin_video_upload_initialization_and_finalization(tmp_path: Path) -> None:
    calls: list[httpx.Request] = []
    video_bytes = b"video-bytes"

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        if request.url.path.endswith("/videos") and request.url.params.get("action") == "initializeUpload":
            body = json.loads(request.content)
            assert body["initializeUploadRequest"]["fileSizeBytes"] == len(video_bytes)
            return httpx.Response(200, json={"value": {
                "video": "urn:li:video:asset",
                "uploadToken": "upload-test-token",
                "uploadInstructions": [{
                    "uploadUrl": "https://upload.example.test/video",
                    "firstByte": 0,
                    "lastByte": len(video_bytes) - 1,
                }],
            }})
        if request.url.path == "/video":
            assert request.content == video_bytes
            assert request.headers["Content-Range"] == f"bytes 0-{len(video_bytes) - 1}/{len(video_bytes)}"
            return httpx.Response(201, headers={"ETag": '"part-hash-123"'})
        if request.url.params.get("action") == "finalizeUpload":
            body = json.loads(request.content)
            assert body["finalizeUploadRequest"]["video"] == "urn:li:video:asset"
            assert body["finalizeUploadRequest"]["uploadToken"] == "upload-test-token"
            assert body["finalizeUploadRequest"]["uploadedPartIds"] == ["part-hash-123"]
            return httpx.Response(200)
        if request.url.path.endswith("/posts"):
            body = json.loads(request.content)
            assert body["content"]["media"]["id"] == "urn:li:video:asset"
            return httpx.Response(201, headers={"x-restli-id": "urn:li:share:video123"})
        return httpx.Response(404)

    store = CampaignStore(tmp_path)
    campaign = completed_campaign(tmp_path)
    video_path = asyncio.run(store.write_asset_bytes(campaign.campaign_id, "hero.mp4", video_bytes))
    campaign.visual_output.assets[0].file_path = str(video_path)
    campaign.visual_output.assets[0].mime_type = "video/mp4"
    service = PublisherService(
        Settings(campaign_data_dir=str(tmp_path), linkedin_client_id="linkedin-client-id"),
        store,
        secret_manager=FakeSecretManager(),
        http_client_factory=mock_client(handler),
    )
    service.vault.save(
        "linkedin",
        ConnectedAccount("linkedin-test-token", None, "urn:li:person:12345", "Member", ["w_member_social"]),
    )
    receipts = asyncio.run(
        service.publish(
            campaign,
            PublishRequest(targets=["linkedin"], approval_confirmed=True),
            correlation_id="corr-linkedin-video",
            public_base_url="https://studio.example",
        )
    )
    assert receipts[0].status == "published"
    assert receipts[0].external_id == "urn:li:share:video123"


def test_meta_ads_creation_keeps_campaign_adset_and_ad_paused(tmp_path: Path) -> None:
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        path = request.url.path
        if path.endswith("/adimages"):
            return httpx.Response(200, json={"images": {"hero.png": {"hash": "image-hash"}}})
        if path.endswith("/adcreatives"):
            form = parse_qs(request.content.decode())
            story = json.loads(form["object_story_spec"][0])
            assert story["link_data"]["image_hash"] == "image-hash"
            return httpx.Response(200, json={"id": "creative-123"})
        if path.endswith("/campaigns"):
            form = parse_qs(request.content.decode())
            assert form["status"] == ["PAUSED"]
            assert form["objective"] == ["OUTCOME_TRAFFIC"]
            return httpx.Response(200, json={"id": "campaign-123"})
        if path.endswith("/adsets"):
            form = parse_qs(request.content.decode())
            assert form["status"] == ["PAUSED"]
            assert form["daily_budget"] == ["2500"]
            assert json.loads(form["targeting"][0])["geo_locations"]["countries"] == ["US"]
            return httpx.Response(200, json={"id": "adset-123"})
        if path.endswith("/ads"):
            form = parse_qs(request.content.decode())
            assert form["status"] == ["PAUSED"]
            assert json.loads(form["creative"][0]) == {"creative_id": "creative-123"}
            return httpx.Response(200, json={"id": "ad-123"})
        return httpx.Response(404)

    store = CampaignStore(tmp_path)
    campaign = completed_campaign(tmp_path)
    image_path = asyncio.run(store.write_asset_bytes(campaign.campaign_id, "hero.png", b"PNG image bytes"))
    campaign.visual_output.assets[0].file_path = str(image_path)
    service = PublisherService(
        Settings(campaign_data_dir=str(tmp_path), meta_client_id="meta-client-id"),
        store,
        secret_manager=FakeSecretManager(),
        http_client_factory=mock_client(handler),
    )
    service.vault.save(
        "meta_ads",
        ConnectedAccount("meta-private-token", None, "act_123456", "NovaBrew Ads", [], []),
    )
    receipts = asyncio.run(
        service.publish(
            campaign,
            PublishRequest(
                targets=["meta_ads_paused"],
                approval_confirmed=True,
                ad_account_id="act_123456",
                page_id="page-123",
                daily_budget=25,
                objective="traffic",
                cta="LEARN_MORE",
                destination_url="https://novabrew.example/launch",
                country_code="US",
                meta_ad=MetaAdCopySelection(
                    headline="Build past midnight",
                    primary_text="Cold brew for the next build.",
                    description="Join the launch list.",
                    asset_id="asset_hero",
                ),
            ),
            correlation_id="corr-meta",
            public_base_url="https://studio.example",
        )
    )
    assert receipts[0].status == "paused_draft"
    assert receipts[0].campaign_id == "campaign-123"
    assert receipts[0].adset_id == "adset-123"
    assert receipts[0].ad_id == "ad-123"
    assert [request.url.path.rsplit("/", 1)[-1] for request in calls] == [
        "adimages", "adcreatives", "campaigns", "adsets", "ads"
    ]
    assert "meta-private-token" not in json.dumps(receipts[0].model_dump())


def test_integration_endpoints_mask_tokens_and_enforce_approval(tmp_path: Path, monkeypatch) -> None:
    from orchestrator.security import secrets

    monkeypatch.setenv("LINKEDIN_CLIENT_SECRET", "private-linkedin-test-secret")
    secrets._cache.pop("LINKEDIN_CLIENT_SECRET", None)
    settings = Settings(
        campaign_data_dir=str(tmp_path),
        linkedin_client_id="linkedin-client-id",
    )
    app = create_app(settings)
    campaign = completed_campaign(tmp_path)
    asyncio.run(app.state.store.save_campaign(campaign))
    app.state.publishers.vault.save(
        "linkedin",
        ConnectedAccount("linkedin-private-token", None, "urn:li:person:12345", "Member", [], []),
    )
    with TestClient(app) as client:
        status_response = client.get("/api/integrations/status")
        assert status_response.status_code == 200
        assert "linkedin-private-token" not in status_response.text
        assert "linkedin" in status_response.json()["providers"]
        assert client.get("/api/integrations/linkedin/auth-url").json()["configured"] is True
        redirect_resp = client.get("/api/integrations/linkedin/authorize", follow_redirects=False)
        assert redirect_resp.status_code == 302
        assert "linkedin.com/oauth/v2/authorization" in redirect_resp.headers["location"]
        denied = client.post(
            f"/api/campaigns/{campaign.campaign_id}/publish",
            json={"targets": ["linkedin"]},
            headers={"X-Correlation-ID": "corr-publish-test"},
        )
        assert denied.status_code == 403
        assert denied.headers["X-Correlation-ID"] == "corr-publish-test"
        assert "linkedin-private-token" not in denied.text
        disconnect_resp = client.post("/api/integrations/linkedin/disconnect")
        assert disconnect_resp.status_code == 200
        assert disconnect_resp.json()["providers"]["linkedin"]["connected"] is False
    monkeypatch.delenv("LINKEDIN_CLIENT_SECRET", raising=False)
    secrets._cache.pop("LINKEDIN_CLIENT_SECRET", None)
