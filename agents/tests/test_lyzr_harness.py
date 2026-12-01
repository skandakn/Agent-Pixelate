"""Tests for Lyzr (`lyzr.ai`) Campaign Intelligence Harness & Studio v3 Client."""

from __future__ import annotations

import json
from typing import Any

import httpx
import pytest

from agents.lyzr_harness import (
    LyzrAPIClient,
    LyzrCampaignAnalyst,
    LyzrMarketIntel,
    is_lyzr_sdk_installed,
)


def _sample_brief() -> dict[str, Any]:
    return {
        "brand_name": "LumaDrop",
        "product_description": "Self-cleaning titanium water bottle with UV-C purification in 60 seconds.",
        "target_audience": "Design-conscious commuters and wellness travelers",
        "campaign_goal": "Drive launch-day conversions and social waitlist growth",
        "brand_tone": "Bold, Minimalist",
        "platforms": ["instagram", "linkedin", "meta_ads"],
    }


@pytest.mark.asyncio
async def test_lyzr_campaign_analyst_offline_fallback_pipeline() -> None:
    analyst = LyzrCampaignAnalyst(client=None, fallback_mode=True)
    intel = await analyst.analyse("camp_lyzr_001", _sample_brief())

    assert isinstance(intel, LyzrMarketIntel)
    assert intel.campaign_id == "camp_lyzr_001"
    assert intel.brand == "LumaDrop"
    assert intel.fallback_mode is True
    assert intel.lyzr_api_used is False
    assert 0.0 <= intel.performance_prediction.creative_iq_score <= 100.0
    assert intel.performance_prediction.brand_safety_pass is True
    assert len(intel.competitor_analysis.dominant_archetypes) >= 2
    assert len(intel.enhanced_copy_variants) == 3
    assert intel.best_variant_id in {v.variant_id for v in intel.enhanced_copy_variants}
    assert "Creative IQ" in intel.overall_recommendation


@pytest.mark.asyncio
async def test_lyzr_api_client_v3_inference_http_contract(monkeypatch: pytest.MonkeyPatch) -> None:
    recorded_requests: list[tuple[str, dict[str, Any], str | None]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        recorded_requests.append((request.url.path, body, request.headers.get("x-api-key")))
        task = body.get("system_prompt_variables", {}).get("task", "")
        if task == "performance_prediction":
            reply = json.dumps(
                {
                    "creative_iq_score": 91.5,
                    "ctr_likelihood": "exceptional",
                    "brand_safety_pass": True,
                    "top_risk_factors": [],
                    "top_strength_factors": ["Clear 60s UV-C proof metric"],
                }
            )
        elif task == "competitor_analysis":
            reply = json.dumps(
                {
                    "brand_category": "Smart Hydration Hardware",
                    "dominant_archetypes": [
                        {
                            "archetype": "Legacy Vacuum Flask",
                            "positioning_gap": "No active sterilization narrative",
                            "recommended_differentiator": "Lead with 60-second UV-C proof.",
                        }
                    ],
                    "market_opportunity_summary": "High differentiation via clean lab-tested design.",
                }
            )
        else:
            reply = json.dumps(
                [
                    {
                        "variant_id": "lyzr-v1",
                        "headline": "LumaDrop: Pure Water in 60 Seconds",
                        "hook": "Why clean a bottle when light does it for you?",
                        "cta": "Shop LumaDrop",
                        "tone": "performance",
                        "estimated_engagement_lift_pct": 24.5,
                        "lyzr_reasoning": "Direct metric + curiosity opener.",
                    }
                ]
            )
        return httpx.Response(200, json={"response": reply})

    transport = httpx.MockTransport(handler)
    orig_async_client = httpx.AsyncClient

    def mock_client(*args: Any, **kwargs: Any) -> httpx.AsyncClient:
        kwargs["transport"] = transport
        return orig_async_client(*args, **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", mock_client)

    client = LyzrAPIClient(
        api_key="lyzr_test_key_123",
        api_base="https://agent-prod.studio.lyzr.ai/v3",
        agent_id="pixelate-analyst-agent",
        prefer_sdk=False,
    )
    analyst = LyzrCampaignAnalyst(client=client, fallback_mode=False)
    intel = await analyst.analyse("camp_lyzr_live", _sample_brief())

    assert intel.lyzr_api_used is True
    assert intel.fallback_mode is False
    assert intel.performance_prediction.creative_iq_score == 91.5
    assert intel.performance_prediction.ctr_likelihood == "exceptional"
    assert intel.competitor_analysis.brand_category == "Smart Hydration Hardware"
    assert intel.enhanced_copy_variants[0].headline == "LumaDrop: Pure Water in 60 Seconds"
    assert len(recorded_requests) == 3
    assert all(path == "/v3/inference/chat/" for path, _, _ in recorded_requests)
    assert all(key == "lyzr_test_key_123" for _, _, key in recorded_requests)


@pytest.mark.asyncio
async def test_lyzr_from_env_and_health_check(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("LYZR_API_KEY", raising=False)
    monkeypatch.delenv("LYZR_AGENT_API_KEY", raising=False)
    offline_analyst = LyzrCampaignAnalyst.from_env()
    offline_health = await offline_analyst.health_check()
    assert offline_health["lyzr_configured"] is False
    assert offline_health["lyzr_sdk_installed"] == is_lyzr_sdk_installed()

    monkeypatch.setenv("LYZR_AGENT_API_KEY", "lyzr_env_alias_token")
    live_analyst = LyzrCampaignAnalyst.from_env()
    live_health = await live_analyst.health_check()
    assert live_health["lyzr_configured"] is True
    assert live_health["lyzr_fallback_mode"] is False
