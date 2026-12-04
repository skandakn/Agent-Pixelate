"""Tests for Agent37 (`agent37.com`) Cloud Sandbox Control-Plane & Instance-Plane Client."""

from __future__ import annotations

from typing import Any

import httpx
import pytest

from orchestrator.agent37_client import Agent37Client, Agent37HealthReport, Agent37JobResult


@pytest.mark.asyncio
async def test_agent37_client_offline_persistent_volume_flow(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("AGENT37_API_KEY", raising=False)
    monkeypatch.setenv("AGENT37_RUNTIME_ENABLED", "false")

    client = Agent37Client.from_env()
    assert client.runtime_enabled is False
    assert await client.should_route_to_sandbox("video_render") is False

    sandbox = await client.create_sandbox("render-demo")
    assert sandbox.sandbox_id.startswith("a37-local-")
    assert sandbox.volume_attached == client.volume_name

    result = await client.run_campaign_render_job("camp_a37_01", "ffmpeg -version")
    assert isinstance(result, Agent37JobResult)
    assert result.exit_code == 0
    assert result.success is True
    assert len(client.list_jobs("camp_a37_01")) == 1

    logs = await client.get_logs(result.sandbox_id)
    assert len(logs) >= 1

    health = await client.health_report()
    assert isinstance(health, Agent37HealthReport)
    assert health.persistent_mount_path == "/data/campaigns"
    assert health.recent_jobs_count >= 1


@pytest.mark.asyncio
async def test_agent37_live_control_and_instance_plane_calls(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[str, str, str | None, str | None]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(
            (
                request.method,
                str(request.url),
                request.headers.get("Authorization"),
                request.headers.get("X-Agent37-Key"),
            )
        )
        if request.url.path == "/v1/instances" and request.method == "POST":
            return httpx.Response(
                201,
                json={
                    "id": "inst_pixelate_777",
                    "status": "running",
                    "public_url": "https://inst_pixelate_777.agent37.app",
                    "isolation": "gvisor",
                },
            )
        if request.url.path == "/exec" and request.method == "POST":
            return httpx.Response(
                200,
                json={
                    "job_id": "job_ffmpeg_99",
                    "exit_code": 0,
                    "stdout": "Rendered 16:9 H.264 MP4",
                    "stderr": "",
                    "duration_ms": 840,
                    "output_artifacts": ["/data/campaigns/camp_live/assets/promo.mp4"],
                },
            )
        if request.url.path == "/logs" and request.method == "GET":
            return httpx.Response(
                200,
                json={
                    "logs": [
                        {"timestamp": "2026-12-01T00:00:00Z", "level": "INFO", "message": "FFmpeg complete"}
                    ]
                },
            )
        return httpx.Response(200, json={"ok": True})

    transport = httpx.MockTransport(handler)
    orig_client = httpx.AsyncClient

    def mock_client(*args: Any, **kwargs: Any) -> httpx.AsyncClient:
        kwargs["transport"] = transport
        return orig_client(*args, **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", mock_client)

    client = Agent37Client(
        api_key="a37_live_secret_token",
        template_name="agent-pixelate-orchestrator",
        volume_name="pixelate-campaign-assets",
        runtime_enabled=True,
    )
    assert await client.should_route_to_sandbox("video_render") is True

    job = await client.run_campaign_render_job(
        "camp_live",
        "python -m orchestrator.video_renderer",
    )
    assert job.job_id == "job_ffmpeg_99"
    assert job.sandbox_id == "inst_pixelate_777"
    assert job.output_artifacts == ["/data/campaigns/camp_live/assets/promo.mp4"]

    logs = await client.get_logs("inst_pixelate_777")
    assert len(logs) == 1
    assert logs[0].message == "FFmpeg complete"

    attached = await client.attach_volume("inst_pixelate_777", "pixelate-campaign-assets")
    stopped = await client.stop_sandbox("inst_pixelate_777")
    assert attached is True
    assert stopped is True

    # Control-plane uses Bearer auth; instance-plane uses X-Agent37-Key header
    create_call = next(c for c in calls if "/v1/instances" in c[1])
    exec_call = next(c for c in calls if "/exec" in c[1])
    assert create_call[2] == "Bearer a37_live_secret_token"
    assert exec_call[3] == "a37_live_secret_token"


@pytest.mark.asyncio
async def test_agent37_zero_spend_free_control_plane_blocks_paid_instances(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify read-only `/v1/billing` + `/v1/instances` sync stays $0.00 and blocks paid `POST /v1/instances`."""
    post_calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.method == "POST":
            post_calls.append(request.url.path)
            return httpx.Response(
                402,
                json={"error": {"code": "insufficient_balance", "message": "Balance $0.00"}},
            )
        if request.url.path == "/v1/billing" and request.method == "GET":
            return httpx.Response(
                200,
                json={
                    "balance_usd": 0.0,
                    "tier": 0,
                    "memory_limit_gb": 32,
                    "instance_limit": 8,
                    "auto_top_up": None,
                    "past_due": False,
                },
            )
        if request.url.path == "/v1/instances" and request.method == "GET":
            return httpx.Response(200, json={"data": []})
        return httpx.Response(200, json={"ok": True})

    transport = httpx.MockTransport(handler)
    orig_client = httpx.AsyncClient

    def mock_client(*args: Any, **kwargs: Any) -> httpx.AsyncClient:
        kwargs["transport"] = transport
        return orig_client(*args, **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", mock_client)
    monkeypatch.setenv("AGENT37_ZERO_SPEND_ONLY", "true")

    client = Agent37Client(api_key="sk_live_zero_spend_test", runtime_enabled=False)
    health = await client.health_report()
    assert health.api_key_configured is True
    assert health.control_plane_connected is True
    assert health.wallet_balance_usd == 0.0
    assert health.free_tier_memory_limit_gb == 32
    assert health.spending_guard_mode == "zero_spend_free_tier"
    assert health.zero_spend_guarded is True

    # Even a render job stays in local fallback and never sends a paid POST /v1/instances call
    job = await client.run_campaign_render_job("camp_free_01", "ffmpeg -version")
    assert job.success is True
    assert job.sandbox_id.startswith("a37-local-")
    assert post_calls == []

    # And if a caller explicitly enables paid runtime on a $0.00 account, HTTP 402 trips zero-spend guard cleanly
    paid_attempt = Agent37Client(api_key="sk_live_zero_spend_test", runtime_enabled=True)
    job2 = await paid_attempt.run_campaign_render_job("camp_free_02", "ffmpeg -version")
    assert job2.success is True
    assert job2.sandbox_id.startswith("a37-local-")
    assert paid_attempt._zero_spend_tripped is True
