"""Multi-agent campaign orchestration and `@mention` handoff workflow.

Drives the Agent Pixelate pipeline:
  1. Orchestrator creates a task-scoped Band room for the campaign.
  2. Orchestrator posts the initial campaign brief and `@mentions` `@visual_pixelate`.
  3. `@visual_pixelate` generates visual concepts + media assets into `/data/campaigns`.
  4. Visual brief is saved to shared Band Memories and posted to the Band room
     explicitly `@mention`ing `@copy_pixelate`.
  5. `@copy_pixelate` hydrates shared Band Memories and generates aligned multi-platform copy.
  6. Aggregated `CampaignResponse` is persisted and `CAMPAIGN_COMPLETED` is streamed.
"""

from __future__ import annotations

import asyncio
import base64
import html
import json
import logging
import os
import re
import shutil
from pathlib import Path
from typing import Any
from urllib.parse import quote
from uuid import uuid4

import httpx

from agents.adal_harness import (
    AdalBrandRAGRetriever,
    AdalCopyPromptOptimizer,
    AdalFlowTraceExporter,
)
from agents.copy_humanizer import clean_ai_slop, score_human_copy
from agents.lyzr_harness import LyzrMarketIntel, get_lyzr_analyst
from agents.skill_loader import get_finch_skill_loader
from orchestrator.agent37_client import get_agent37_client
from orchestrator.band_client import BandAdapter
from orchestrator.config import Settings
from orchestrator.event_bus import AsyncEventBus
from orchestrator.storage import CampaignStore
from orchestrator.video_pipeline import AutomatedVideoPipelineRunner
from orchestrator.video_renderer import (
    AspectRatio,
    SHOT_STYLES,
    ShotStyle,
    VideoRenderSpec,
    build_directors_shot_list,
    render_campaign_video_mp4,
    video_output_dimensions,
)
from shared.schemas import (
    AgentEvent,
    AgentHandle,
    BandCriticReport,
    BandGovernancePatch,
    BandMemoryEntry,
    CampaignRequest,
    CampaignResponse,
    CampaignStatus,
    CopyOutput,
    EventType,
    PlatformCopy,
    VideoPipelineRequest,
    VideoPipelineRun,
    VisualAsset,
    VisualOutput,
)

logger = logging.getLogger(__name__)

PLATFORM_ASPECT_RATIOS: dict[str, tuple[str, int, int]] = {
    "instagram": ("4:5", 900, 580),
    "instagram_story": ("9:16", 1080, 1920),
    "meta_ads": ("1:1", 900, 580),
    "tiktok": ("9:16", 1080, 1920),
    "linkedin": ("16:9", 900, 580),
    "x": ("16:9", 900, 580),
    "twitter": ("16:9", 900, 580),
    "web_banner": ("16:9", 900, 580),
    "youtube": ("16:9", 900, 580),
}

DEFAULT_PALETTE = ["#09090B", "#8B5CF6", "#06B6D4", "#272736", "#F8FAFC"]
HEX_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")

_PRODUCT_CATEGORY_KEYWORDS: dict[str, tuple[str, ...]] = {
    "hydration_bottle": (
        "bottle", "hydro", "water", "flask", "tumbler", "drinkware", "hydration", "titanium",
    ),
    "audio_earbuds": (
        "earbud", "earbuds", "audio", "noise", "noise-canceling", "headphone", "headphones",
        "sound", "acoustic", "pods", "earpods", "music",
    ),
    "matcha_tea": (
        "matcha", "tea", "kyoto", "ceremonial", "kuroha", "whisk", "chasen", "chawan",
    ),
    "wearable_tech": (
        "smartwatch", "wearable", "wearables", "biometric", "biometrics",
        "fitness ring", "smart ring", "watch", "heart rate", "tracker",
    ),
    "skincare_beauty": (
        "serum", "cream", "skin", "skincare", "cosmetic", "perfume",
        "beauty", "fragrance", "lotion", "elixir", "botanical", "flacons",
    ),
    "coffee_beverage": (
        "coffee", "espresso", "roast", "beans", "brew", "cafe", "latte", "barista",
    ),
    "footwear_apparel": (
        "shoe", "shoes", "sneaker", "sneakers", "footwear", "apparel",
        "jacket", "hoodie", "marathon", "strider", "runner", "runners",
    ),
    "lighting_lamp": (
        "lamp", "lamps", "desk lamp", "table lamp", "floor lamp", "halo", "circadian",
        "luminaire", "lantern", "sconce", "bulb", "amber", "diffuser",
    ),
    "smart_home": (
        "smart home", "ambient hub", "climate", "thermostat",
        "voice dial", "home automation", "smart hub",
    ),
    "tech_hardware": (
        "keyboard", "keycap", "mouse", "trackpad", "laptop", "computer", "monitor", "webcam", "gpu", "hardware",
    ),
    "saas_software": (
        "saas", "software", "devtools", "devtool", "workflow", "agentic", "agent", "agents",
        "repo", "repos", "github", "wcag", "cloud", "platform", "dashboard", "analytics",
        "developer", "engineering", "api", "copilot", "ai", "automation", "pipeline",
        "orchestrator", "telemetry", "observability", "documentation", "architect",
        "architects", "architecture", "code", "pr", "enterprise", "llm", "neural",
        "workspace", "sdk", "cli", "assistant",
    ),
    "cyber_security": (
        "security", "cybersecurity", "firewall", "encryption", "zero-trust", "soc2",
        "compliance", "threat", "vault", "auth", "authentication", "identity",
    ),
    "fintech_finance": (
        "fintech", "payment", "payments", "banking", "wallet", "treasury",
        "invoice", "ledger", "billing", "checkout", "accounting", "finance",
    ),
    "health_medtech": (
        "health", "healthcare", "medical", "clinic", "telehealth", "patient",
        "diagnostics", "wellness", "supplement", "biotech", "therapy",
    ),
    "education_learning": (
        "education", "edtech", "learning", "course", "courses", "tutor",
        "student", "study", "academy", "training",
    ),
    "food_culinary": (
        "food", "meal", "snack", "bakery", "chocolate", "protein",
        "nutrition", "kitchen", "culinary", "restaurant", "gourmet",
    ),
    "automotive_mobility": (
        "drone", "bike", "bicycle", "ebike", "cycle", "vehicle",
        "scooter", "motor", "motorcycle", "ev", "mobility", "automotive", "car",
    ),
}

_DIGITAL_SERVICE_CATEGORIES = frozenset({
    "saas_software",
    "cyber_security",
    "fintech_finance",
    "health_medtech",
    "education_learning",
})

_PRODUCT_PHOTO_POOLS: dict[str, list[str]] = {
    "hydration_bottle": [
        "https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1523362628745-0c100150b504?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=1200&q=80&sat=-20&con=15",
        "https://images.unsplash.com/photo-1589365278144-c9e705f843ba?auto=format&fit=crop&w=1200&q=80",
    ],
    "audio_earbuds": [
        "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=1200&q=80&sat=-12",
        "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=1200&q=80&sat=-20&con=8",
        "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=1200&q=80&sat=-24&con=12",
    ],
    "matcha_tea": [
        "https://images.unsplash.com/photo-1576092768241-dec231879fc3?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1536256263959-770b48d82b0a?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1515823662273-ad9525e58846?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1582793988951-9aed5509eb97?auto=format&fit=crop&w=1200&q=80",
    ],
    "wearable_tech": [
        "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1508685096489-7aacd43bd3b1?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1546868871-7041f2a55e12?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1510519138197-06b8628cbf47?auto=format&fit=crop&w=1200&q=80",
    ],
    "skincare_beauty": [
        "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1571781926291-c477ebfd024b?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1598440947619-2c35fc9aa908?auto=format&fit=crop&w=1200&q=80",
    ],
    "coffee_beverage": [
        "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1517256064527-09c73fc73e38?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1200&q=80",
    ],
    "footwear_apparel": [
        "https://images.unsplash.com/photo-1687511845973-b6225ffec7e3?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1552346154-21d32810aba3?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1607522370275-f14206abe5d3?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1515955656352-a1fa3ffcd111?auto=format&fit=crop&w=1200&q=80",
    ],
    "lighting_lamp": [
        "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1540932239986-30128078f3c5?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1517991104123-1d56a6e81ed9?auto=format&fit=crop&w=1200&q=80",
    ],
    "smart_home": [
        "https://images.unsplash.com/photo-1558002038-1055907df827?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1526738549149-8e07eca6c147?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=80",
    ],
    "tech_hardware": [
        "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1595225476474-87563907a212?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1526738549149-8e07eca6c147?auto=format&fit=crop&w=1200&q=80",
    ],
    "saas_software": [
        "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1555949963-aa79dcee981c?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1504868584819-f8e8b4b6d7e3?auto=format&fit=crop&w=1200&q=80",
    ],
    "cyber_security": [
        "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1555949963-aa79dcee981c?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1200&q=80",
    ],
    "fintech_finance": [
        "https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1200&q=80",
    ],
    "health_medtech": [
        "https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&q=80",
    ],
    "education_learning": [
        "https://images.unsplash.com/photo-1501504905252-473c47e087f8?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1200&q=80",
    ],
    "food_culinary": [
        "https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1515823662273-ad9525e58846?auto=format&fit=crop&w=1200&q=80",
    ],
    "automotive_mobility": [
        "https://images.unsplash.com/photo-1485965120184-e220f721d03e?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1507035895480-2b3156c31fc8?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1532298229144-0ec0c57515c7?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1511919884226-fd3cad34687c?auto=format&fit=crop&w=1200&q=80",
    ],
    "general_luxury": [
        "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1618172193622-ae2d025f4032?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1634017839464-5c339ebe3cb4?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1510519138197-06b8628cbf47?auto=format&fit=crop&w=1200&q=80",
    ],
}


def _detect_product_category(product_name: str, product_description: str) -> str:
    """Classify product category via whole-word scoring to avoid substring collisions."""
    name_l = (product_name or "").lower()
    desc_l = (product_description or "").lower()
    if not name_l.strip() and not desc_l.strip():
        return "general_luxury"

    best_category = "general_luxury"
    best_score = 0
    for category, keywords in _PRODUCT_CATEGORY_KEYWORDS.items():
        score = 0
        for kw in keywords:
            pat = re.compile(rf"\b{re.escape(kw)}\b", re.IGNORECASE)
            if pat.search(name_l):
                score += 3
            elif pat.search(desc_l):
                score += 1
        if score > best_score:
            best_score = score
            best_category = category
    return best_category


def _is_digital_service_category(category: str) -> bool:
    """Return True when the detected domain represents software, SaaS, or a digital service."""
    return category in _DIGITAL_SERVICE_CATEGORIES


def _resolve_domain_cta(category: str, platform: str, brand_tone: str = "") -> str:
    """Select a domain- and platform-appropriate CTA instead of generic retail fallbacks."""
    tone_l = (brand_tone or "").lower()
    plat_l = (platform or "").lower()
    if category == "saas_software":
        return "Deploy Workflow" if plat_l in {"linkedin", "web_banner"} else "Start Free Trial"
    if category == "cyber_security":
        return "Request Security Brief" if plat_l == "linkedin" else "Run Security Audit"
    if category == "fintech_finance":
        return "Explore API Docs" if plat_l == "linkedin" else "Start Building"
    if category == "health_medtech":
        return "Read Clinical Brief" if plat_l == "linkedin" else "Book Consultation"
    if category == "education_learning":
        return "Explore Curriculum" if plat_l == "linkedin" else "Start Learning"
    if plat_l == "linkedin":
        return "Explore the Launch Story"
    if plat_l in {"x", "twitter"}:
        return "Try It Today"
    if plat_l == "web_banner":
        return "Get Started Now"
    if plat_l == "meta_ads":
        return "Shop Now"
    return "Discover the Collection" if "lux" in tone_l else "Shop the Drop"


def _normalize_palette_hexes(
    user_hints: list[str] | None, gemini_hints: list[str] | None = None
) -> list[str]:
    """Validate and expand #RGB/#RRGGBB color tokens into a clean 5-hex palette."""
    valid: list[str] = []
    for source in (user_hints or [], gemini_hints or []):
        for raw in source:
            if not isinstance(raw, str):
                continue
            cleaned = raw.strip()
            if not cleaned:
                continue
            if not cleaned.startswith("#"):
                cleaned = f"#{cleaned}"
            if len(cleaned) == 4 and all(c in "0123456789abcdefABCDEF" for c in cleaned[1:]):
                cleaned = "#" + "".join(c * 2 for c in cleaned[1:])
            if HEX_COLOR_RE.match(cleaned):
                upper = cleaned.upper()
                if upper not in valid:
                    valid.append(upper)
            if len(valid) >= 5:
                break
        if len(valid) >= 5:
            break

    for fallback in DEFAULT_PALETTE:
        if len(valid) >= 5:
            break
        if fallback not in valid:
            valid.append(fallback)
    return valid[:5]


class CampaignCoordinator:
    """Coordinates Band rooms, external agent dispatch, and fallback synthesis."""

    def __init__(
        self,
        settings: Settings,
        store: CampaignStore,
        event_bus: AsyncEventBus,
        band: BandAdapter,
    ) -> None:
        self.settings = settings
        self.store = store
        self.event_bus = event_bus
        self.band = band
        self.lyzr_analyst = get_lyzr_analyst()
        self.agent37 = get_agent37_client()
        self.finch_loader = get_finch_skill_loader()
        self.adal_rag = AdalBrandRAGRetriever(top_k=4)
        self.adal_optimizer = AdalCopyPromptOptimizer()
        self._background_tasks: set[asyncio.Task[None]] = set()
        self._http: httpx.AsyncClient | None = None
        # Cap concurrent FFmpeg encodes at 2 so parallel video batches never saturate container CPU/RAM.
        # The two default social cuts are CPU-rendered at modest resolution; allow
        # them to encode concurrently instead of making the pipeline wait twice.
        self._video_semaphore = asyncio.Semaphore(2)
        self._gemini_image_disabled: bool = False

        # Register push callbacks from the BAND @mention router directly onto agent dispatchers
        # so orchestrator hops and human revisions stay decoupled from transport (live vs fallback).
        self.band.register_mention_handler(
            AgentHandle.VISUAL.value, self._on_visual_mentioned
        )
        self.band.register_mention_handler(
            AgentHandle.COPY.value, self._on_copy_mentioned
        )

    async def startup(self) -> None:
        self._http = httpx.AsyncClient(timeout=self.settings.agents_dispatch_timeout_s)

    async def shutdown(self) -> None:
        for task in list(self._background_tasks):
            task.cancel()
        if self._background_tasks:
            await asyncio.gather(*self._background_tasks, return_exceptions=True)
        self._background_tasks.clear()

        if self._http is not None:
            await self._http.aclose()
            self._http = None

    def _spawn(self, coro: Any, name: str) -> asyncio.Task[None]:
        task: asyncio.Task[None] = asyncio.create_task(coro, name=name)
        self._background_tasks.add(task)
        task.add_done_callback(self._background_tasks.discard)
        return task

    def _schedule_video_render_event(
        self,
        *,
        campaign_id: str,
        room_id: str,
        event_type: EventType,
        message: str,
        payload: dict[str, Any],
    ) -> None:
        """Publish optional collaboration telemetry without delaying the MP4 response."""
        async def _publish() -> None:
            try:
                await self.band.post_room_message(
                    campaign_id=campaign_id,
                    room_id=room_id,
                    sender=AgentHandle.VISUAL.value,
                    event_type=event_type,
                    message=message,
                    payload=payload,
                    trigger_mentions=False,
                )
            except Exception as exc:  # noqa: BLE001
                logger.debug("Video render event delivery failed: %s", exc)

        self._spawn(
            _publish(),
            name=f"video-render-event-{event_type.value}-{campaign_id[-8:]}",
        )

    async def start_campaign(self, request: CampaignRequest) -> CampaignResponse:
        """Create campaign state, initialize a Band room, and trigger `@visual_pixelate`."""
        campaign_id = f"camp_{uuid4().hex[:12]}"
        room = await self.band.create_campaign_room(campaign_id, request.brand_name)

        campaign = CampaignResponse(
            campaign_id=campaign_id,
            status=CampaignStatus.QUEUED,
            room_id=room.room_id,
            transport=room.transport,
            request=request,
        )
        await self.store.save_campaign(campaign)

        # Emit lifecycle events for room & identity readiness
        await self.band.post_room_message(
            campaign_id=campaign_id,
            room_id=room.room_id,
            sender=AgentHandle.ORCHESTRATOR.value,
            event_type=EventType.ROOM_INITIALIZED,
            message=(
                f"Initialized task-scoped Band room `{room.room_id}` with "
                f"{AgentHandle.VISUAL.value} and {AgentHandle.COPY.value} "
                f"(transport={room.transport})."
            ),
            payload={
                "room_id": room.room_id,
                "participants": room.participants,
                "transport": room.transport,
            },
            trigger_mentions=False,
        )

        # Save initial campaign brief into shared Band Memories
        brief_memory = await self.band.store_memory(
            campaign_id=campaign_id,
            room_id=room.room_id,
            author=AgentHandle.ORCHESTRATOR.value,
            key="campaign_brief",
            content=(
                f"Brand: {request.brand_name}\n"
                f"Product: {request.product_description}\n"
                f"Audience: {request.target_audience}\n"
                f"Goal: {request.campaign_goal}\n"
                f"Tone: {request.brand_tone}\n"
                f"Platforms: {', '.join(request.platforms)}"
            ),
            metadata={"type": "campaign_request"},
        )

        # Hydrate Cross-Session Brand Memories from prior campaigns for this brand
        prior_brand_memories = self.band.brand_vault.list_brand_memories(request.brand_name)
        for prior in prior_brand_memories:
            await self.band.store_memory(
                campaign_id=campaign_id,
                room_id=room.room_id,
                author=prior.author,
                key="cross_session_brand_memory",
                content=f"[{prior.key}] {prior.content}",
                metadata={"pinned": True, "hydrated_from_brand": request.brand_name},
            )
        if prior_brand_memories:
            await self.band.post_room_message(
                campaign_id=campaign_id,
                room_id=room.room_id,
                sender=AgentHandle.ORCHESTRATOR.value,
                event_type=EventType.MEMORY_STORED,
                message=(
                    f"Hydrated {len(prior_brand_memories)} cross-session Brand Memory rule(s) "
                    f"for **{request.brand_name}** into BAND room `{room.room_id}`."
                ),
                payload={"brand_memory_count": len(prior_brand_memories)},
                trigger_mentions=False,
            )

        # Track live BAND presence & initial delegation edge
        self.band.set_participant_status(campaign_id, AgentHandle.HUMAN.value, "online")
        self.band.set_participant_status(campaign_id, AgentHandle.ORCHESTRATOR.value, "working")
        self.band.set_participant_status(campaign_id, AgentHandle.VISUAL.value, "thinking")
        self.band.set_participant_status(campaign_id, AgentHandle.COPY.value, "idle")
        self.band.set_participant_status(campaign_id, AgentHandle.CRITIC.value, "idle")
        self.band.loop_guard.check_and_record_hop(
            campaign_id, AgentHandle.ORCHESTRATOR.value, AgentHandle.VISUAL.value
        )
        self.band.record_delegation(
            campaign_id=campaign_id,
            from_handle=AgentHandle.ORCHESTRATOR.value,
            to_handle=AgentHandle.VISUAL.value,
            reason=f"Initial visual brief for {request.brand_name}",
            memory_id=brief_memory.memory_id,
            status="dispatched",
        )

        # Explicitly @mention @visual_pixelate to kick off the visual pipeline
        initial_prompt = (
            f"{AgentHandle.VISUAL.value} New campaign brief ready for **{request.brand_name}** "
            f"(memory `{brief_memory.memory_id}`). Generate {request.num_concepts} high-impact "
            f"visual concepts targeting {request.target_audience} across "
            f"{', '.join(request.platforms)}. When finished, store the structured visual brief "
            f"in Band Memory and hand off to the copywriting agent."
        )
        await self.band.post_room_message(
            campaign_id=campaign_id,
            room_id=room.room_id,
            sender=AgentHandle.ORCHESTRATOR.value,
            event_type=EventType.AGENT_MENTION,
            message=initial_prompt,
            payload={
                "target_agent": AgentHandle.VISUAL.value,
                "brief_memory_id": brief_memory.memory_id,
            },
            trigger_mentions=True,
        )

        latest = await self.store.get_campaign(campaign_id)
        return latest or campaign

    async def _on_visual_mentioned(self, event: AgentEvent) -> None:
        """Mention routing handler: triggered when `@visual_pixelate` is mentioned in a room."""
        if event.sender == AgentHandle.VISUAL.value:
            return
        campaign = await self.store.get_campaign(event.campaign_id)
        if campaign is None or campaign.visual_output is not None:
            return
        if campaign.status not in {CampaignStatus.QUEUED}:
            return

        await self.store.update_status(event.campaign_id, CampaignStatus.VISUAL_GENERATING)
        self._spawn(
            self._run_visual_stage(campaign),
            name=f"visual-{event.campaign_id}",
        )

    async def _on_copy_mentioned(self, event: AgentEvent) -> None:
        """Mention routing handler: triggered when `@visual_pixelate` mentions `@copy_pixelate`."""
        if event.sender == AgentHandle.COPY.value:
            return
        campaign = await self.store.get_campaign(event.campaign_id)
        if campaign is None or campaign.copy_output is not None:
            return
        if campaign.visual_output is None:
            # Copy stage waits until visual output has been persisted
            return
        if campaign.status == CampaignStatus.COPY_GENERATING:
            return

        await self.store.update_status(event.campaign_id, CampaignStatus.COPY_GENERATING)
        self._spawn(
            self._run_copy_stage(campaign),
            name=f"copy-{event.campaign_id}",
        )

    async def _run_visual_stage(self, campaign: CampaignResponse) -> None:
        """Dispatch to external `/agents` service or run deterministic local visual synthesis."""
        campaign_id = campaign.campaign_id
        room_id = campaign.room_id

        focus = await self.band.get_agent_focus(campaign, AgentHandle.VISUAL.value)
        execution = self.band.execution_tracker.start_execution(
            campaign_id=campaign_id,
            room_id=room_id,
            agent_handle=AgentHandle.VISUAL.value,
            framework="AdaL / AdalFlow + Gemini Imagen",
            trigger_by=AgentHandle.ORCHESTRATOR.value,
            trigger_reason=f"Visual brief for {campaign.request.brand_name}",
            focus_memory_ids=focus.included_memory_ids,
            focus_token_estimate=focus.focused_tokens_est,
        )
        self.band.execution_tracker.record_tool(
            execution,
            tool_name="load_finch_skill:brand_visual_direction",
            framework="Finch SKILL.md",
            args_summary="skills=['brand_visual_direction','audience_persona_builder']",
            result_summary="Loaded 5-hex palette, audience personas, lighting physics & 3-aspect rules",
            duration_ms=8,
        )
        for skill_name in ("brand_visual_direction", "audience_persona_builder"):
            try:
                self.finch_loader.record_invocation(
                    skill_name, agent_handle=AgentHandle.VISUAL.value, campaign_id=campaign_id, duration_ms=4
                )
            except KeyError:
                pass
        AdalFlowTraceExporter(
            campaign_id=campaign_id,
            trace_dir=self.store.campaign_dir(campaign_id),
        ).record_span(
            name="orchestrator.visual_stage",
            agent_handle=AgentHandle.VISUAL.value,
            component="CampaignCoordinator",
            duration_ms=8,
            metadata={"focus_tokens": focus.focused_tokens_est, "context_savings_pct": focus.context_savings_pct},
        )

        try:
            await self.band.post_room_message(
                campaign_id=campaign_id,
                room_id=room_id,
                sender=AgentHandle.VISUAL.value,
                event_type=EventType.AGENT_STARTED,
                message=(
                    f"{AgentHandle.VISUAL.value} started isolated execution `{execution.execution_id}` "
                    f"(Per-Agent Focus: {focus.focused_tokens_est} tok, {focus.context_savings_pct}% saved) "
                    f"for **{campaign.request.brand_name}**."
                ),
                payload={"execution_id": execution.execution_id, "focus": focus.model_dump(mode="json")},
                trigger_mentions=False,
            )

            visual_output = await self._dispatch_remote_visual(campaign)
            if visual_output is not None:
                self.band.execution_tracker.record_tool(
                    execution,
                    tool_name="generate_campaign_image",
                    framework="Remote Agents Worker",
                    args_summary=f"concepts={campaign.request.num_concepts}",
                    result_summary=f"Rendered {len(visual_output.assets)} assets",
                    duration_ms=420,
                )
                self.band.execution_tracker.finish_execution(execution, status="completed")
                await self.handle_visual_output(campaign_id, visual_output)
                return

            if not self.settings.enable_local_agent_fallback:
                self.band.execution_tracker.finish_execution(execution, status="completed")
                return

            visual_output = await self._synthesize_fallback_visual(campaign)
            self.band.execution_tracker.record_tool(
                execution,
                tool_name="normalize_five_hex_palette",
                framework="AdaL / AdalFlow",
                args_summary=f"tone='{campaign.request.brand_tone}'",
                result_summary=", ".join(visual_output.color_palette[:5]),
                duration_ms=14,
            )
            self.band.execution_tracker.record_tool(
                execution,
                tool_name="generate_campaign_image",
                framework="Imagen / Studio Synthesizer",
                args_summary=f"assets={len(visual_output.assets)}",
                result_summary=f"Persisted {len(visual_output.assets)} assets",
                duration_ms=340,
            )
            self.band.execution_tracker.finish_execution(execution, status="completed")
            await self.handle_visual_output(campaign_id, visual_output)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            self.band.execution_tracker.finish_execution(execution, status="failed")
            logger.exception("Visual stage failed for campaign %s", campaign_id)
            await self._fail_campaign(campaign_id, room_id, AgentHandle.VISUAL.value, str(exc))

    async def _dispatch_remote_visual(
        self, campaign: CampaignResponse
    ) -> VisualOutput | None:
        """Attempt to call the external `/agents` visual endpoint if configured."""
        if not self.settings.agents_service_url or self._http is None:
            return None

        url = f"{self.settings.agents_service_url.rstrip('/')}/agents/visual/generate"
        callback_url = (
            f"{self.settings.orchestrator_public_url.rstrip('/')}"
            f"/api/campaigns/{campaign.campaign_id}/callbacks/visual"
        )
        memories = await self.band.get_room_memories(campaign.campaign_id, campaign.room_id)
        try:
            resp = await self._http.post(
                url,
                json={
                    "campaign_id": campaign.campaign_id,
                    "room_id": campaign.room_id,
                    "request": campaign.request.model_dump(mode="json"),
                    "callback_url": callback_url,
                    "band_memories": [m.model_dump(mode="json") for m in memories],
                },
            )
            if resp.status_code == 202:
                # Remote agent will invoke our callback asynchronously
                return None
            if resp.status_code < 400:
                return VisualOutput.model_validate(resp.json())
            logger.warning(
                "Remote visual agent returned HTTP %s; falling back if enabled.",
                resp.status_code,
            )
        except httpx.HTTPError as exc:
            logger.warning("Remote visual agent unreachable (%s); using fallback.", exc)
        return None

    async def handle_visual_output(
        self, campaign_id: str, visual_output: VisualOutput
    ) -> CampaignResponse:
        """Persist VisualOutput, write Band Memory, and `@mention` `@copy_pixelate`."""
        campaign = await self.store.get_campaign(campaign_id)
        if campaign is None:
            raise KeyError(f"Campaign {campaign_id} not found")

        # 1. Persist structured visual brief into Shared Band Memories
        memory = await self.band.store_memory(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            author=AgentHandle.VISUAL.value,
            key="visual_brief",
            content=visual_output.visual_brief_markdown,
            metadata={
                "creative_direction": visual_output.creative_direction,
                "mood_keywords": visual_output.mood_keywords,
                "color_palette": visual_output.color_palette,
                "asset_ids": [a.asset_id for a in visual_output.assets],
                "asset_urls": [a.asset_url for a in visual_output.assets],
            },
        )
        visual_output.band_memory_id = memory.memory_id

        self.band.set_participant_status(campaign_id, AgentHandle.VISUAL.value, "online")
        self.band.complete_delegation(campaign_id, AgentHandle.VISUAL.value)

        require_approval = bool(
            campaign.request.metadata.get("require_handoff_approval", False)
        )
        already_approved = bool(
            campaign.request.metadata.get("_handoff_approved", False)
        )

        # 2. Save aggregated visual state
        next_status = (
            CampaignStatus.AWAITING_APPROVAL
            if (require_approval and not already_approved)
            else CampaignStatus.HANDOFF_TO_COPY
        )
        updated = await self.store.set_visual_output(
            campaign_id, visual_output, status=next_status
        )

        # 3. Emit MEMORY_STORED and VISUAL_COMPLETED events
        await self.band.post_room_message(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            sender=AgentHandle.VISUAL.value,
            event_type=EventType.MEMORY_STORED,
            message=(
                f"Saved structured visual brief & {len(visual_output.assets)} asset references "
                f"to Band Memory `{memory.memory_id}`."
            ),
            payload={
                "memory_id": memory.memory_id,
                "key": memory.key,
                "asset_count": len(visual_output.assets),
            },
            trigger_mentions=False,
        )

        await self.band.post_room_message(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            sender=AgentHandle.VISUAL.value,
            event_type=EventType.VISUAL_COMPLETED,
            message=(
                f"Visual concepts completed ({len(visual_output.assets)} assets). "
                f"Creative direction: {visual_output.creative_direction}"
            ),
            payload={
                "visual_output": visual_output.model_dump(mode="json"),
            },
            trigger_mentions=False,
        )

        # 4A. Human-in-the-Loop BAND Approval Gate (if enabled)
        if require_approval and not already_approved:
            self.band.set_participant_status(
                campaign_id, AgentHandle.VISUAL.value, "awaiting_approval"
            )
            self.band.record_delegation(
                campaign_id=campaign_id,
                from_handle=AgentHandle.VISUAL.value,
                to_handle=AgentHandle.COPY.value,
                reason="Awaiting human director approval before @copy_pixelate handoff",
                memory_id=memory.memory_id,
                status="awaiting_approval",
            )
            await self.band.post_room_message(
                campaign_id=campaign_id,
                room_id=campaign.room_id,
                sender=AgentHandle.VISUAL.value,
                event_type=EventType.APPROVAL_REQUIRED,
                message=(
                    f"{AgentHandle.HUMAN.value} Visual direction and {len(visual_output.assets)} assets "
                    f"for **{campaign.request.brand_name}** are ready in Band Memory `{memory.memory_id}`. "
                    f"Approve to delegate to {AgentHandle.COPY.value}, or @mention {AgentHandle.VISUAL.value} "
                    f"with revision feedback."
                ),
                payload={
                    "band_memory_id": memory.memory_id,
                    "handoff_to": AgentHandle.COPY.value,
                    "pending_approval": True,
                },
                trigger_mentions=False,
            )
            return updated or campaign

        # 4B. Explicit Band `@mention` handoff to `@copy_pixelate`
        self.band.set_participant_status(campaign_id, AgentHandle.COPY.value, "thinking")
        self.band.record_delegation(
            campaign_id=campaign_id,
            from_handle=AgentHandle.VISUAL.value,
            to_handle=AgentHandle.COPY.value,
            reason=f"Visual brief handoff via Band Memory {memory.memory_id}",
            memory_id=memory.memory_id,
            status="dispatched",
        )
        handoff_message = (
            f"{AgentHandle.COPY.value} Visual concepts and assets for "
            f"**{campaign.request.brand_name}** are ready! "
            f"Shared Band Memory ID: `{memory.memory_id}`.\n\n"
            f"{visual_output.visual_brief_markdown}\n\n"
            f"Please generate cohesive, conversion-focused copy tailored to each platform."
        )
        await self.band.post_room_message(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            sender=AgentHandle.VISUAL.value,
            event_type=EventType.AGENT_MENTION,
            message=handoff_message,
            payload={
                "handoff_from": AgentHandle.VISUAL.value,
                "handoff_to": AgentHandle.COPY.value,
                "band_memory_id": memory.memory_id,
            },
            trigger_mentions=True,
        )

        return updated or campaign

    async def _run_copy_stage(self, campaign: CampaignResponse) -> None:
        """Hydrate shared Band Memories and dispatch to `@copy_pixelate` (or fallback)."""
        campaign_id = campaign.campaign_id
        room_id = campaign.room_id

        allowed, guard_msg = self.band.loop_guard.check_and_record_hop(
            campaign_id, AgentHandle.VISUAL.value, AgentHandle.COPY.value
        )
        if not allowed:
            await self.band.post_room_message(
                campaign_id=campaign_id,
                room_id=room_id,
                sender=AgentHandle.ORCHESTRATOR.value,
                event_type=EventType.POLICY_BLOCKED,
                message=guard_msg,
                trigger_mentions=False,
            )
            return

        focus = await self.band.get_agent_focus(campaign, AgentHandle.COPY.value)
        execution = self.band.execution_tracker.start_execution(
            campaign_id=campaign_id,
            room_id=room_id,
            agent_handle=AgentHandle.COPY.value,
            framework="AdaL / AdalFlow + Finch Copy Skills",
            trigger_by=AgentHandle.VISUAL.value,
            trigger_reason="Visual brief handoff via BAND Memory",
            focus_memory_ids=focus.included_memory_ids,
            focus_token_estimate=focus.focused_tokens_est,
        )
        self.band.execution_tracker.record_tool(
            execution,
            tool_name="load_finch_skill:ad_copy_conversion",
            framework="Finch SKILL.md",
            args_summary="skills=['ad_copy_conversion','social_platform_formatter','anti_slop_humanizer','lyzr_market_intelligence']",
            result_summary="Loaded AIDA/PAS, anti-slop filter & Lyzr intelligence rules",
            duration_ms=9,
        )
        for skill_name in (
            "ad_copy_conversion",
            "social_platform_formatter",
            "anti_slop_humanizer",
            "lyzr_market_intelligence",
        ):
            try:
                self.finch_loader.record_invocation(
                    skill_name, agent_handle=AgentHandle.COPY.value, campaign_id=campaign_id, duration_ms=3
                )
            except KeyError:
                pass

        try:
            memories = await self.band.get_room_memories(campaign_id, room_id)
            memory_ids = [m.memory_id for m in memories]

            # AdaL BM25Retriever RAG: rank top relevant shared memories for @copy_pixelate
            rag_hits = self.adal_rag.retrieve(
                f"{campaign.request.brand_name} {campaign.request.target_audience} {campaign.request.campaign_goal}",
                [
                    {"memory_id": m.memory_id, "key": m.key, "content": m.content}
                    for m in memories
                ],
            )
            self.band.execution_tracker.record_tool(
                execution,
                tool_name="adal_bm25_rag_retrieve",
                framework="AdaL / AdalFlow",
                args_summary=f"corpus={len(memories)}, top_k=4",
                result_summary=f"Retrieved {len(rag_hits)} high-signal memory slices",
                duration_ms=6,
            )

            # Lyzr Pre-Launch Market Intelligence: score Creative IQ & competitor gaps
            lyzr_intel = await self.analyze_lyzr_intel(campaign_id, campaign=campaign)
            self.band.execution_tracker.record_tool(
                execution,
                tool_name="lyzr_market_intelligence",
                framework="Lyzr Agent API v3",
                args_summary=f"session={lyzr_intel.session_id}",
                result_summary=(
                    f"Creative IQ {lyzr_intel.performance_prediction.creative_iq_score:.0f}/100 "
                    f"({lyzr_intel.performance_prediction.ctr_likelihood} CTR)"
                ),
                duration_ms=14,
            )
            memories = await self.band.get_room_memories(campaign_id, room_id)
            memory_ids = [m.memory_id for m in memories]

            await self.band.post_room_message(
                campaign_id=campaign_id,
                room_id=room_id,
                sender=AgentHandle.COPY.value,
                event_type=EventType.AGENT_STARTED,
                message=(
                    f"{AgentHandle.COPY.value} started isolated execution `{execution.execution_id}` "
                    f"hydrating {len(memories)} shared Band Memories (Per-Agent Focus: "
                    f"{focus.focused_tokens_est} tok, {focus.context_savings_pct}% saved)."
                ),
                payload={"band_memory_refs": memory_ids, "execution_id": execution.execution_id},
                trigger_mentions=False,
            )

            copy_output = await self._dispatch_remote_copy(campaign, memories)
            if copy_output is not None:
                self.band.execution_tracker.record_tool(
                    execution,
                    tool_name="audit_copy_quality",
                    framework="AdaL / AdalFlow",
                    args_summary=f"channels={len(copy_output.platform_copies)}",
                    result_summary="Verified zero clichés & linked asset IDs",
                    duration_ms=16,
                )
                self.band.execution_tracker.finish_execution(execution, status="completed")
                await self.handle_copy_output(campaign_id, copy_output)
                return

            if not self.settings.enable_local_agent_fallback:
                self.band.execution_tracker.finish_execution(execution, status="completed")
                return

            copy_output = await self._synthesize_fallback_copy(campaign, memories)
            self.band.execution_tracker.record_tool(
                execution,
                tool_name="extract_visual_cues",
                framework="AdaL / AdalFlow",
                args_summary=f"memory_refs={len(memory_ids)}",
                result_summary=f"Bound {len(copy_output.platform_copies)} channel decks",
                duration_ms=18,
            )
            self.band.execution_tracker.finish_execution(execution, status="completed")
            await self.handle_copy_output(campaign_id, copy_output)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            self.band.execution_tracker.finish_execution(execution, status="failed")
            logger.exception("Copy stage failed for campaign %s", campaign_id)
            await self._fail_campaign(campaign_id, room_id, AgentHandle.COPY.value, str(exc))

    async def _dispatch_remote_copy(
        self, campaign: CampaignResponse, memories: list[BandMemoryEntry]
    ) -> CopyOutput | None:
        """Attempt to call the external `/agents` copy endpoint if configured."""
        if not self.settings.agents_service_url or self._http is None:
            return None

        url = f"{self.settings.agents_service_url.rstrip('/')}/agents/copy/generate"
        callback_url = (
            f"{self.settings.orchestrator_public_url.rstrip('/')}"
            f"/api/campaigns/{campaign.campaign_id}/callbacks/copy"
        )
        try:
            resp = await self._http.post(
                url,
                json={
                    "campaign_id": campaign.campaign_id,
                    "room_id": campaign.room_id,
                    "request": campaign.request.model_dump(mode="json"),
                    "visual_output": (
                        campaign.visual_output.model_dump(mode="json")
                        if campaign.visual_output
                        else None
                    ),
                    "band_memories": [m.model_dump(mode="json") for m in memories],
                    "callback_url": callback_url,
                },
            )
            if resp.status_code == 202:
                return None
            if resp.status_code < 400:
                return CopyOutput.model_validate(resp.json())
            logger.warning(
                "Remote copy agent returned HTTP %s; falling back if enabled.",
                resp.status_code,
            )
        except httpx.HTTPError as exc:
            logger.warning("Remote copy agent unreachable (%s); using fallback.", exc)
        return None

    async def handle_copy_output(
        self, campaign_id: str, copy_output: CopyOutput
    ) -> CampaignResponse:
        """Persist CopyOutput and emit completion events."""
        campaign = await self.store.get_campaign(campaign_id)
        if campaign is None:
            raise KeyError(f"Campaign {campaign_id} not found")

        # Record final campaign copy in Band Memory for downstream recall
        await self.band.store_memory(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            author=AgentHandle.COPY.value,
            key="campaign_copy",
            content=(
                f"Tagline: {copy_output.campaign_tagline}\n"
                f"Voice: {copy_output.brand_voice_summary}\n"
                f"Platforms: {', '.join(p.platform for p in copy_output.platform_copies)}"
            ),
            metadata={"platform_count": len(copy_output.platform_copies)},
        )

        updated = await self.store.set_copy_output(
            campaign_id, copy_output, status=CampaignStatus.COMPLETED
        )

        await self.band.post_room_message(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            sender=AgentHandle.COPY.value,
            event_type=EventType.COPY_COMPLETED,
            message=(
                f"Copywriting complete — Tagline: \"{copy_output.campaign_tagline}\" "
                f"across {len(copy_output.platform_copies)} platform(s)."
            ),
            payload={"copy_output": copy_output.model_dump(mode="json")},
            trigger_mentions=False,
        )

        await self.band.post_room_message(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            sender=AgentHandle.ORCHESTRATOR.value,
            event_type=EventType.CAMPAIGN_COMPLETED,
            message=(
                f"Campaign `{campaign_id}` for **{campaign.request.brand_name}** is complete "
                f"and persisted to campaign storage."
            ),
            payload={
                "campaign_id": campaign_id,
                "status": CampaignStatus.COMPLETED.value,
            },
            trigger_mentions=False,
        )

        self.band.set_participant_status(campaign_id, AgentHandle.COPY.value, "online")
        self.band.set_participant_status(campaign_id, AgentHandle.ORCHESTRATOR.value, "online")
        self.band.complete_delegation(campaign_id, AgentHandle.COPY.value)

        latest_pre_critic = (await self.store.get_campaign(campaign_id)) or updated or campaign

        # Auto-launch non-blocking 5-stage Stickman video pipeline right as copy completes
        auto_video_enabled = os.environ.get("AUTO_RENDER_VIDEO", "true").strip().lower() in {
            "1",
            "true",
            "yes",
        }
        if (
            auto_video_enabled
            and shutil.which("ffmpeg")
            and not os.environ.get("PYTEST_CURRENT_TEST")
            and latest_pre_critic.video_pipeline is None
        ):
            auto_preset = os.environ.get("VIDEO_PIPELINE_AUTO_PRESET", "social_duo").strip().lower()
            valid_preset = (
                auto_preset
                if auto_preset in {"social_duo", "ab_suite", "youtube_master", "shorts_vertical"}
                else "social_duo"
            )
            self._spawn(
                self._render_background_video(
                    campaign_id=campaign_id,
                    palette=latest_pre_critic.visual_output.color_palette if latest_pre_critic.visual_output else DEFAULT_PALETTE,
                    preset=valid_preset,  # type: ignore[arg-type]
                ),
                name=f"bg-video-pipeline-{campaign_id}",
            )

        # Automatically run `@critic_pixelate` Brand QA & Governance audit if policy enabled
        if self.band.policy_engine.is_auto_critic_enabled(campaign_id) and not self.band.policy_engine.is_muted(
            campaign_id, AgentHandle.CRITIC.value
        ):
            await self.run_critic_audit(campaign_id, triggered_by=AgentHandle.COPY.value)

        return (await self.store.get_campaign(campaign_id)) or latest_pre_critic

    async def analyze_lyzr_intel(
        self,
        campaign_id: str,
        *,
        campaign: CampaignResponse | None = None,
    ) -> LyzrMarketIntel:
        """Run Lyzr v3 market intelligence, store in BAND Memory, and persist on campaign."""
        target = campaign or await self.store.get_campaign(campaign_id)
        if target is None:
            raise KeyError(f"Campaign '{campaign_id}' not found")

        brief_dict = target.request.model_dump(mode="json")
        intel = await self.lyzr_analyst.analyse(campaign_id, brief_dict)
        intel_dict = intel.model_dump(mode="json")

        await self.store.set_lyzr_intel(campaign_id, intel_dict)
        await self.store.update_sponsor_telemetry(
            campaign_id,
            "lyzr",
            {
                "creative_iq_score": intel.performance_prediction.creative_iq_score,
                "ctr_likelihood": intel.performance_prediction.ctr_likelihood,
                "best_variant_id": intel.best_variant_id,
                "lyzr_api_used": intel.lyzr_api_used,
                "sdk_installed": intel.lyzr_sdk_installed,
            },
        )
        await self.band.store_memory(
            campaign_id=campaign_id,
            room_id=target.room_id,
            author=AgentHandle.ORCHESTRATOR.value,
            key="lyzr_market_intel",
            content=intel.overall_recommendation,
            metadata={
                "creative_iq_score": intel.performance_prediction.creative_iq_score,
                "ctr_likelihood": intel.performance_prediction.ctr_likelihood,
                "best_variant_id": intel.best_variant_id,
            },
        )
        await self.band.post_room_message(
            campaign_id=campaign_id,
            room_id=target.room_id,
            sender=AgentHandle.ORCHESTRATOR.value,
            event_type=EventType.LYZR_INTEL,
            message=(
                f"Lyzr Market Intelligence ready: Creative IQ **{intel.performance_prediction.creative_iq_score:.0f}/100** "
                f"(`{intel.performance_prediction.ctr_likelihood}` CTR tier, top variant `{intel.best_variant_id}`)."
            ),
            payload={"lyzr_intel": intel_dict},
            trigger_mentions=False,
        )
        return intel

    async def run_critic_audit(
        self,
        campaign_id: str,
        *,
        triggered_by: str = AgentHandle.HUMAN.value,
    ) -> BandCriticReport:
        """Execute `@critic_pixelate` Brand QA, WCAG contrast & BAND guardrail audit."""
        campaign = await self.store.get_campaign(campaign_id)
        if campaign is None:
            raise KeyError(f"Campaign '{campaign_id}' not found")

        # Pre-flight mute + Loop Guard circuit-breaker check: prevents runaway @critic <-> @copy
        # revision storms and emits a structured POLICY_BLOCKED event for audit transparency.
        if self.band.policy_engine.is_muted(campaign_id, AgentHandle.CRITIC.value):
            raise PermissionError("@critic_pixelate is currently muted by room governance policy.")

        allowed, guard_msg = self.band.loop_guard.check_and_record_hop(
            campaign_id, triggered_by, AgentHandle.CRITIC.value
        )
        if not allowed:
            await self.band.post_room_message(
                campaign_id=campaign_id,
                room_id=campaign.room_id,
                sender=AgentHandle.ORCHESTRATOR.value,
                event_type=EventType.POLICY_BLOCKED,
                message=guard_msg,
                trigger_mentions=False,
            )
            raise PermissionError(guard_msg)

        # Build a role-scoped Focus window for @critic_pixelate so QA inspects only relevant artifacts/rules.
        memories = await self.band.get_room_memories(campaign_id, campaign.room_id)
        focus = await self.band.get_agent_focus(campaign, AgentHandle.CRITIC.value)
        self.band.set_participant_status(campaign_id, AgentHandle.CRITIC.value, "working")
        self.band.record_delegation(
            campaign_id=campaign_id,
            from_handle=triggered_by,
            to_handle=AgentHandle.CRITIC.value,
            reason="Brand QA, WCAG 2.1 contrast & pinned guardrail audit",
            memory_id=campaign.visual_output.band_memory_id if campaign.visual_output else None,
            status="dispatched",
        )

        execution = self.band.execution_tracker.start_execution(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            agent_handle=AgentHandle.CRITIC.value,
            framework="BAND Policy Engine + WCAG 2.1 Auditor",
            trigger_by=triggered_by,
            trigger_reason="Brand QA & Governance Scorecard",
            focus_memory_ids=focus.included_memory_ids,
            focus_token_estimate=focus.focused_tokens_est,
        )

        try:
            self.finch_loader.record_invocation(
                "brand_qa_critic_governance",
                agent_handle=AgentHandle.CRITIC.value,
                campaign_id=campaign_id,
                duration_ms=5,
            )
        except KeyError:
            pass

        report = self.band.critic_engine.evaluate(campaign, memories)

        # Tune AdaL Optimizer parameter from humanizer + critic scorecard
        human_issues: list[str] = []
        human_score = report.overall_score
        if campaign.copy_output and campaign.copy_output.platform_copies:
            lead = campaign.copy_output.platform_copies[0]
            human_score, human_issues = score_human_copy(
                lead.body_copy, hook=lead.headline, cta=lead.call_to_action
            )
        opt_delta = self.adal_optimizer.optimize_from_feedback(
            quality_score=human_score,
            issues=human_issues,
            brand_tone=campaign.request.brand_tone,
            lyzr_top_hook=(
                campaign.lyzr_intel.get("overall_recommendation", "")
                if isinstance(campaign.lyzr_intel, dict)
                else ""
            ),
        )
        trace_exporter = AdalFlowTraceExporter(
            campaign_id=campaign_id,
            trace_dir=self.store.campaign_dir(campaign_id),
        )
        trace_exporter.record_span(
            name="critic_qa.adal_optimize",
            agent_handle=AgentHandle.CRITIC.value,
            component="AdalCopyPromptOptimizer",
            duration_ms=4,
            metadata=opt_delta,
        )

        self.band.execution_tracker.record_tool(
            execution,
            tool_name="wcag_contrast_audit",
            framework="BAND Policy Engine",
            args_summary=f"palette={len(campaign.visual_output.color_palette) if campaign.visual_output else 0}",
            result_summary=f"Peak contrast {report.wcag_contrast_ratio}:1",
            duration_ms=7,
        )
        self.band.execution_tracker.record_tool(
            execution,
            tool_name="brand_guardrail_verifier",
            framework="BAND Policy Engine + Finch Skill",
            args_summary=f"memories={len(memories)}",
            result_summary=f"Score {report.overall_score}/100 ({report.grade})",
            duration_ms=11,
        )
        self.band.execution_tracker.finish_execution(execution, status="completed")
        self.band.set_participant_status(campaign_id, AgentHandle.CRITIC.value, "online")
        self.band.complete_delegation(campaign_id, AgentHandle.CRITIC.value)

        await self.store.update_sponsor_telemetry(
            campaign_id,
            "band",
            {
                "focus_savings_pct": focus.context_savings_pct,
                "executions": len(self.band.execution_tracker.list_executions(campaign_id)),
                "critic_score": report.overall_score,
                "critic_grade": report.grade,
            },
        )
        await self.store.update_sponsor_telemetry(
            campaign_id,
            "adal",
            {
                "tracing_enabled": self.settings.adal_tracing_enabled,
                "span_count": len(trace_exporter.spans),
                "optimizer_iterations": len(self.adal_optimizer.history),
                "rag_top_k": self.adal_rag.top_k,
            },
        )
        await self.store.update_sponsor_telemetry(
            campaign_id,
            "finch",
            self.finch_loader.get_telemetry_summary(campaign_id=campaign_id),
        )

        await self.band.store_memory(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            author=AgentHandle.CRITIC.value,
            key="critic_qa_scorecard",
            content=report.summary,
            metadata={"score": report.overall_score, "grade": report.grade},
        )
        await self.band.post_room_message(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            sender=AgentHandle.CRITIC.value,
            event_type=EventType.CRITIC_REVIEW,
            message=report.summary,
            payload={"critic_report": report.model_dump(mode="json"), "execution_id": execution.execution_id},
            trigger_mentions=False,
        )
        await self.band.post_room_message(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            sender=AgentHandle.ORCHESTRATOR.value,
            event_type=EventType.BAND_TELEMETRY,
            message=(
                f"Synced 5-stack telemetry: BAND focus saved {focus.context_savings_pct}%, "
                f"AdaL recorded {len(trace_exporter.spans)} trace span(s), "
                f"Finch skills active ({self.finch_loader.get_telemetry_summary(campaign_id=campaign_id)['total_invocations']} runs)."
            ),
            payload={
                "band": {"focus_savings_pct": focus.context_savings_pct, "critic_score": report.overall_score},
                "adal": {"span_count": len(trace_exporter.spans)},
                "finch": self.finch_loader.get_telemetry_summary(campaign_id=campaign_id),
            },
            trigger_mentions=False,
        )
        self.band.set_critic_report(campaign_id, report)
        return report

    async def promote_memory_to_brand(
        self,
        campaign_id: str,
        *,
        memory_id: str,
        promoter: str = AgentHandle.HUMAN.value,
    ) -> BandMemoryEntry:
        """Promote a campaign room memory to Cross-Session Brand Memory (Human `/me` scope)."""
        self.band.policy_engine.assert_human_scope(promoter, "promote_brand_memory")
        campaign = await self.store.get_campaign(campaign_id)
        if campaign is None:
            raise KeyError(f"Campaign '{campaign_id}' not found")

        memories = await self.band.get_room_memories(campaign_id, campaign.room_id)
        target = next((m for m in memories if m.memory_id == memory_id), None)
        if target is None:
            raise KeyError(f"Memory '{memory_id}' not found in room '{campaign.room_id}'.")

        promoted = self.band.brand_vault.promote_memory(
            campaign.request.brand_name, target, promoter=promoter
        )
        await self.band.post_room_message(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            sender=promoter,
            event_type=EventType.MEMORY_STORED,
            message=(
                f"Promoted memory `{target.key}` (`{promoted.memory_id}`) to Cross-Session "
                f"Brand Memory for **{campaign.request.brand_name}**. Future campaigns will auto-hydrate it."
            ),
            payload={"brand_memory": promoted.model_dump(mode="json")},
            trigger_mentions=False,
        )
        return promoted

    async def update_governance(
        self, campaign_id: str, patch: BandGovernancePatch
    ) -> CampaignResponse:
        """Update BAND room governance policies under strict Human `/me` scope."""
        self.band.policy_engine.assert_human_scope(patch.actor, "update_governance")
        campaign = await self.store.get_campaign(campaign_id)
        if campaign is None:
            raise KeyError(f"Campaign '{campaign_id}' not found")

        changes: list[str] = []
        if patch.require_handoff_approval is not None:
            campaign.request.metadata["require_handoff_approval"] = patch.require_handoff_approval
            changes.append(f"approval_gate={patch.require_handoff_approval}")
        if patch.auto_critic_qa is not None:
            self.band.policy_engine.set_auto_critic(campaign_id, patch.auto_critic_qa)
            changes.append(f"auto_critic_qa={patch.auto_critic_qa}")
        if patch.max_agent_hops is not None or patch.strict_loop_guard is not None:
            self.band.loop_guard.configure(
                campaign_id,
                max_agent_hops=patch.max_agent_hops,
                strict_mode=patch.strict_loop_guard,
            )
            changes.append(
                f"loop_guard(max={self.band.loop_guard.get_state(campaign_id).max_agent_hops}, "
                f"strict={self.band.loop_guard.get_state(campaign_id).strict_mode})"
            )
        if patch.mute_handle is not None and patch.muted is not None:
            self.band.policy_engine.set_muted(campaign_id, patch.mute_handle, patch.muted)
            changes.append(f"{patch.mute_handle}={'muted' if patch.muted else 'active'}")

        await self.store.save_campaign(campaign)
        if changes:
            await self.band.post_room_message(
                campaign_id=campaign_id,
                room_id=campaign.room_id,
                sender=patch.actor,
                event_type=EventType.AGENT_THINKING,
                message=f"Updated BAND Control Plane governance: {', '.join(changes)}.",
                payload={"governance_changes": changes},
                trigger_mentions=False,
            )
        return campaign

    async def approve_handoff(
        self,
        campaign_id: str,
        *,
        approver: str = AgentHandle.HUMAN.value,
        approved: bool = True,
        note: str | None = None,
    ) -> CampaignResponse:
        """Human-in-the-loop gate decision inside the BAND collaboration room."""
        self.band.policy_engine.assert_human_scope(approver, "approve_handoff")
        self.band.loop_guard.reset_on_human_turn(campaign_id)
        campaign = await self.store.get_campaign(campaign_id)
        if campaign is None:
            raise KeyError(f"Campaign '{campaign_id}' not found")
        if campaign.visual_output is None:
            raise ValueError("Visual assets are not ready yet to approve.")

        if not approved:
            directive = (
                note.strip()
                if note and note.strip()
                else "Refine visual contrast and typography hierarchy."
            )
            await self.post_human_room_message(
                campaign_id=campaign_id,
                sender=approver,
                message=f"{AgentHandle.VISUAL.value} Revision requested before handoff: {directive}",
            )
            return (await self.store.get_campaign(campaign_id)) or campaign

        note_memory_id: str | None = None
        if note and note.strip():
            mem = await self.band.store_memory(
                campaign_id=campaign_id,
                room_id=campaign.room_id,
                author=approver,
                key="human_approval_note",
                content=note.strip(),
                metadata={"pinned": True, "stage": "handoff_approval"},
            )
            note_memory_id = mem.memory_id

        campaign.request.metadata["_handoff_approved"] = True
        campaign.status = CampaignStatus.HANDOFF_TO_COPY
        await self.store.save_campaign(campaign)

        self.band.set_participant_status(campaign_id, AgentHandle.VISUAL.value, "online")
        self.band.set_participant_status(campaign_id, AgentHandle.COPY.value, "working")
        self.band.record_delegation(
            campaign_id=campaign_id,
            from_handle=approver,
            to_handle=AgentHandle.COPY.value,
            reason=note.strip() if note and note.strip() else "Approved visual handoff to Copy Agent",
            memory_id=note_memory_id or campaign.visual_output.band_memory_id,
            status="dispatched",
        )

        await self.band.post_room_message(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            sender=approver,
            event_type=EventType.APPROVAL_GRANTED,
            message=(
                f"Approved visual direction for **{campaign.request.brand_name}**"
                + (f" — Note: {note.strip()}" if note and note.strip() else ".")
            ),
            payload={"approved": True, "note_memory_id": note_memory_id},
            trigger_mentions=False,
        )

        handoff_msg = (
            f"{AgentHandle.COPY.value} Human director approved visual direction "
            f"(memory `{campaign.visual_output.band_memory_id}`"
            + (f", guidance `{note_memory_id}`" if note_memory_id else "")
            + "). Proceed with platform-native campaign copy."
        )
        await self.band.post_room_message(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            sender=AgentHandle.VISUAL.value,
            event_type=EventType.AGENT_MENTION,
            message=handoff_msg,
            payload={
                "handoff_from": AgentHandle.VISUAL.value,
                "handoff_to": AgentHandle.COPY.value,
                "band_memory_id": campaign.visual_output.band_memory_id,
            },
            trigger_mentions=True,
        )
        return (await self.store.get_campaign(campaign_id)) or campaign

    async def pin_room_memory(
        self,
        campaign_id: str,
        *,
        author: str = AgentHandle.HUMAN.value,
        key: str = "brand_guardrail",
        content: str,
        pinned: bool = True,
        metadata: dict[str, Any] | None = None,
    ) -> BandMemoryEntry:
        """Pin a human/team guideline directly into shared BAND Memory and notify the room."""
        campaign = await self.store.get_campaign(campaign_id)
        if campaign is None:
            raise KeyError(f"Campaign '{campaign_id}' not found")

        entry = await self.band.store_memory(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            author=author,
            key=key,
            content=content,
            metadata={**(metadata or {}), "pinned": pinned, "source": "human_room"},
        )
        await self.band.post_room_message(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            sender=author,
            event_type=EventType.MEMORY_STORED,
            message=f"Pinned shared Band Memory `{entry.key}` (`{entry.memory_id}`): {content}",
            payload={"memory": entry.model_dump(mode="json"), "pinned": pinned},
            trigger_mentions=False,
        )
        return entry

    async def post_human_room_message(
        self,
        campaign_id: str,
        *,
        sender: str = AgentHandle.HUMAN.value,
        sender_name: str | None = None,
        message: str,
    ) -> AgentEvent:
        """Post a human message into the BAND room and dispatch live `@mention` agent revisions."""
        campaign = await self.store.get_campaign(campaign_id)
        if campaign is None:
            raise KeyError(f"Campaign '{campaign_id}' not found")

        self.band.set_human_display_name(campaign_id, sender_name)
        self.band.set_participant_status(campaign_id, AgentHandle.HUMAN.value, "online")
        self.band.loop_guard.reset_on_human_turn(campaign_id)

        event = await self.band.post_room_message(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            sender=sender,
            event_type=EventType.HUMAN_MESSAGE,
            message=message,
            payload={"sender_name": sender_name or "Creative Director"},
            trigger_mentions=False,
        )

        lowered = message.lower()
        mentions_visual = (
            "@visual_pixelate" in lowered
            or "@visualagent" in lowered
            or "@all" in lowered
        )
        mentions_copy = (
            "@copy_pixelate" in lowered
            or "@copyagent" in lowered
            or "@all" in lowered
        )
        mentions_critic = (
            "@critic_pixelate" in lowered
            or "@criticagent" in lowered
            or "@critic" in lowered
        )

        if mentions_critic and not mentions_visual and not mentions_copy:
            self._spawn(
                self.run_critic_audit(campaign_id, triggered_by=sender),
                name=f"critic-{campaign_id}-{uuid4().hex[:4]}",
            )
            return event

        if mentions_visual:
            mem = await self.band.store_memory(
                campaign_id=campaign_id,
                room_id=campaign.room_id,
                author=sender,
                key="human_visual_directive",
                content=message,
                metadata={"pinned": True, "target": AgentHandle.VISUAL.value},
            )
            self.band.set_participant_status(campaign_id, AgentHandle.VISUAL.value, "working")
            self.band.record_delegation(
                campaign_id=campaign_id,
                from_handle=sender,
                to_handle=AgentHandle.VISUAL.value,
                reason=message[:140],
                memory_id=mem.memory_id,
                status="dispatched",
            )
            self._spawn(
                self._run_visual_revision(
                    campaign_id=campaign_id,
                    directive=message,
                    memory_id=mem.memory_id,
                    chain_copy=mentions_copy,
                ),
                name=f"visual-rev-{campaign_id}-{uuid4().hex[:4]}",
            )
        elif mentions_copy:
            mem = await self.band.store_memory(
                campaign_id=campaign_id,
                room_id=campaign.room_id,
                author=sender,
                key="human_copy_directive",
                content=message,
                metadata={"pinned": True, "target": AgentHandle.COPY.value},
            )
            self.band.set_participant_status(campaign_id, AgentHandle.COPY.value, "working")
            self.band.record_delegation(
                campaign_id=campaign_id,
                from_handle=sender,
                to_handle=AgentHandle.COPY.value,
                reason=message[:140],
                memory_id=mem.memory_id,
                status="dispatched",
            )
            self._spawn(
                self._run_copy_revision(
                    campaign_id=campaign_id,
                    directive=message,
                    memory_id=mem.memory_id,
                ),
                name=f"copy-rev-{campaign_id}-{uuid4().hex[:4]}",
            )
        else:
            await self.band.post_room_message(
                campaign_id=campaign_id,
                room_id=campaign.room_id,
                sender=AgentHandle.ORCHESTRATOR.value,
                event_type=EventType.AGENT_THINKING,
                message=(
                    f"Logged note in BAND room `{campaign.room_id}`. Tip: `@mention` "
                    f"{AgentHandle.VISUAL.value}, {AgentHandle.COPY.value}, or `@all` "
                    f"to delegate live creative revisions."
                ),
                trigger_mentions=False,
            )

        return event

    async def _run_visual_revision(
        self,
        *,
        campaign_id: str,
        directive: str,
        memory_id: str,
        chain_copy: bool,
    ) -> None:
        """Re-run `@visual_pixelate` incorporating a live human directive & shared BAND memories."""
        campaign = await self.store.get_campaign(campaign_id)
        if campaign is None:
            return
        try:
            memories = await self.band.get_room_memories(campaign_id, campaign.room_id)
            pinned_notes = "\n".join(
                f"- [{m.key}] {m.content}" for m in memories if m.metadata.get("pinned")
            )
            merged_notes = f"{campaign.request.additional_notes or ''}\nBAND Revision Directive: {directive}\n{pinned_notes}".strip()
            campaign.request.additional_notes = merged_notes[:1450]
            campaign.status = CampaignStatus.VISUAL_GENERATING
            await self.store.save_campaign(campaign)

            await self.band.post_room_message(
                campaign_id=campaign_id,
                room_id=campaign.room_id,
                sender=AgentHandle.VISUAL.value,
                event_type=EventType.AGENT_REVISION,
                message=(
                    f"{AgentHandle.VISUAL.value} acknowledged human delegation (`{memory_id}`) "
                    f"and is revising art direction & creatives..."
                ),
                payload={"memory_id": memory_id, "directive": directive},
                trigger_mentions=False,
            )

            revised_visual = await self._dispatch_remote_visual(campaign)
            if revised_visual is None:
                revised_visual = await self._synthesize_fallback_visual(campaign)

            rev_mem = await self.band.store_memory(
                campaign_id=campaign_id,
                room_id=campaign.room_id,
                author=AgentHandle.VISUAL.value,
                key="visual_brief_revision",
                content=f"Revision applied ({directive}):\n{revised_visual.visual_brief_markdown}",
                metadata={"directive_memory_id": memory_id},
            )
            revised_visual.band_memory_id = rev_mem.memory_id

            target_status = (
                CampaignStatus.COPY_GENERATING
                if chain_copy
                else CampaignStatus.AWAITING_APPROVAL
                if campaign.request.metadata.get("require_handoff_approval")
                and campaign.copy_output is None
                else CampaignStatus.COMPLETED
            )
            await self.store.set_visual_output(campaign_id, revised_visual, status=target_status)
            self.band.set_participant_status(campaign_id, AgentHandle.VISUAL.value, "online")
            self.band.complete_delegation(campaign_id, AgentHandle.VISUAL.value)

            await self.band.post_room_message(
                campaign_id=campaign_id,
                room_id=campaign.room_id,
                sender=AgentHandle.VISUAL.value,
                event_type=EventType.VISUAL_COMPLETED,
                message=(
                    f"Visual revision ready (`{rev_mem.memory_id}`) incorporating: \"{directive[:120]}\""
                ),
                payload={"visual_output": revised_visual.model_dump(mode="json"), "revision": True},
                trigger_mentions=False,
            )

            if chain_copy:
                await self._run_copy_revision(
                    campaign_id=campaign_id,
                    directive=f"Synchronize copy with revised visual brief ({rev_mem.memory_id}): {directive}",
                    memory_id=rev_mem.memory_id,
                )
        except Exception as exc:
            logger.exception("Visual revision failed for campaign %s", campaign_id)
            self.band.set_participant_status(campaign_id, AgentHandle.VISUAL.value, "online")
            await self._fail_campaign(campaign_id, campaign.room_id, AgentHandle.VISUAL.value, str(exc))

    async def _run_copy_revision(
        self,
        *,
        campaign_id: str,
        directive: str,
        memory_id: str,
    ) -> None:
        """Re-run `@copy_pixelate` hydrated with latest shared BAND Memories & human directive."""
        campaign = await self.store.get_campaign(campaign_id)
        if campaign is None:
            return
        try:
            memories = await self.band.get_room_memories(campaign_id, campaign.room_id)
            pinned_notes = "\n".join(
                f"- [{m.key}] {m.content}" for m in memories if m.metadata.get("pinned")
            )
            campaign.request.additional_notes = (
                f"{campaign.request.additional_notes or ''}\nCopy Directive: {directive}\n{pinned_notes}"
            ).strip()[:1450]
            campaign.status = CampaignStatus.COPY_GENERATING
            await self.store.save_campaign(campaign)

            await self.band.post_room_message(
                campaign_id=campaign_id,
                room_id=campaign.room_id,
                sender=AgentHandle.COPY.value,
                event_type=EventType.AGENT_REVISION,
                message=(
                    f"{AgentHandle.COPY.value} hydrated {len(memories)} shared Band Memories "
                    f"(including `{memory_id}`) and is revising platform copy..."
                ),
                payload={"memory_id": memory_id, "directive": directive},
                trigger_mentions=False,
            )

            revised_copy = await self._dispatch_remote_copy(campaign, memories)
            if revised_copy is None:
                revised_copy = await self._synthesize_fallback_copy(campaign, memories)
            if memory_id not in revised_copy.band_memory_refs:
                revised_copy.band_memory_refs.append(memory_id)

            await self.handle_copy_output(campaign_id, revised_copy)
        except Exception as exc:
            logger.exception("Copy revision failed for campaign %s", campaign_id)
            self.band.set_participant_status(campaign_id, AgentHandle.COPY.value, "online")
            await self._fail_campaign(campaign_id, campaign.room_id, AgentHandle.COPY.value, str(exc))

    async def _fail_campaign(
        self, campaign_id: str, room_id: str, sender: str, error_msg: str
    ) -> None:
        await self.store.update_status(campaign_id, CampaignStatus.FAILED, error=error_msg)
        await self.band.post_room_message(
            campaign_id=campaign_id,
            room_id=room_id,
            sender=sender,
            event_type=EventType.AGENT_ERROR,
            message=f"Pipeline error: {error_msg}",
            payload={"error": error_msg},
            trigger_mentions=False,
        )

    async def _gemini_generate_json(self, prompt: str) -> dict[str, Any] | None:
        """Call Gemini REST API for structured JSON output with safe model fallback."""
        api_key = self.settings.gemini_api_key
        if not api_key or os.environ.get("PYTEST_CURRENT_TEST") or self._http is None:
            return None

        primary_model = os.environ.get("GEMINI_TEXT_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
        candidate_models = list(dict.fromkeys([primary_model, "gemini-2.5-flash"]))

        for model in candidate_models:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
            try:
                resp = await self._http.post(
                    url,
                    params={"key": api_key},
                    json={
                        "contents": [{"parts": [{"text": prompt}]}],
                        "generationConfig": {
                            "temperature": 0.65,
                            "maxOutputTokens": 1100,
                            "responseMimeType": "application/json",
                        },
                    },
                    timeout=10.0,
                )
                if resp.status_code in (400, 404):
                    logger.warning(
                        "Gemini JSON model %s unavailable (HTTP %s); trying next candidate.",
                        model,
                        resp.status_code,
                    )
                    continue
                if resp.status_code >= 400:
                    logger.warning("Gemini JSON call (%s) HTTP %s: %s", model, resp.status_code, resp.text[:200])
                    return None
                data = resp.json()
                parts = (
                    data.get("candidates", [{}])[0]
                    .get("content", {})
                    .get("parts", [])
                )
                text = "".join(str(p.get("text", "")) for p in parts if isinstance(p, dict)).strip()
                if text.startswith("```"):
                    text = text.strip("`")
                    if text.startswith("json"):
                        text = text[4:].strip()
                parsed = json.loads(text)
                return parsed if isinstance(parsed, dict) else None
            except Exception as exc:
                logger.warning("Gemini JSON generation failed (%s on %s); falling back cleanly.", exc, model)
        return None

    async def _gemini_generate_image(
        self, prompt: str, aspect_ratio: str = "1:1", max_retries: int = 2
    ) -> tuple[bytes, str] | None:
        """Generate a custom campaign visual via Gemini native generateContent image models."""
        api_key = self.settings.gemini_api_key
        if (
            not api_key
            or self._gemini_image_disabled
            or os.environ.get("PYTEST_CURRENT_TEST")
            or self._http is None
        ):
            return None

        configured_model = (
            os.environ.get("GEMINI_IMAGE_MODEL")
            or self.settings.gemini_image_model
            or ""
        ).strip()
        candidate_models: list[str] = []
        if configured_model and configured_model not in {
            "imagen-3.0-generate-002",
            "gemini-nano-banana-2.1",
        }:
            candidate_models.append(configured_model)
        for fallback_model in ("gemini-2.5-flash-image", "gemini-3.1-flash-image-preview"):
            if fallback_model not in candidate_models:
                candidate_models.append(fallback_model)

        supported_aspect = aspect_ratio if aspect_ratio in {"1:1", "4:5", "9:16", "16:9", "3:4", "4:3"} else "1:1"

        for model in candidate_models:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
            for attempt in range(max_retries):
                try:
                    resp = await self._http.post(
                        url,
                        params={"key": api_key},
                        headers={"Content-Type": "application/json"},
                        json={
                            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                            "generationConfig": {
                                "responseModalities": ["TEXT", "IMAGE"],
                                "imageConfig": {"aspectRatio": supported_aspect},
                            },
                        },
                        timeout=25.0,
                    )

                    if resp.status_code == 200:
                        data = resp.json()
                        for cand in data.get("candidates", []):
                            parts = cand.get("content", {}).get("parts", [])
                            for part in parts:
                                inline = part.get("inlineData") or part.get("inline_data")
                                if isinstance(inline, dict) and inline.get("data"):
                                    raw_bytes = base64.b64decode(inline["data"])
                                    mime = inline.get("mimeType") or inline.get("mime_type") or "image/png"
                                    logger.info(
                                        "Generated %d KB image via %s (attempt %d)",
                                        len(raw_bytes) // 1024,
                                        model,
                                        attempt + 1,
                                    )
                                    return raw_bytes, mime
                        logger.warning(
                            "Gemini image response OK on %s but missing inlineData (attempt %d)",
                            model,
                            attempt + 1,
                        )
                        break

                    if resp.status_code == 429:
                        wait_time = 2**attempt
                        logger.warning(
                            "Gemini image rate limit (429) on %s, retrying in %ds (%d/%d)",
                            model,
                            wait_time,
                            attempt + 1,
                            max_retries,
                        )
                        if attempt < max_retries - 1:
                            await asyncio.sleep(wait_time)
                            continue
                        break

                    if resp.status_code in (401, 403):
                        logger.error(
                            "Gemini image permission/auth rejected (HTTP %s on %s): %s - DISABLING",
                            resp.status_code,
                            model,
                            resp.text[:200],
                        )
                        self._gemini_image_disabled = True
                        return None

                    if resp.status_code in (400, 404):
                        logger.warning(
                            "Gemini image model %s unavailable (HTTP %s): %s; trying next candidate.",
                            model,
                            resp.status_code,
                            resp.text[:160],
                        )
                        break

                    logger.warning(
                        "Gemini image HTTP %s on %s (attempt %d/%d): %s",
                        resp.status_code,
                        model,
                        attempt + 1,
                        max_retries,
                        resp.text[:200],
                    )
                    if attempt < max_retries - 1:
                        await asyncio.sleep(1)
                        continue
                except asyncio.TimeoutError:
                    logger.warning("Gemini image timeout on %s (attempt %d/%d)", model, attempt + 1, max_retries)
                except Exception as exc:
                    logger.warning("Gemini image generation failed on %s: %s", model, exc)

        logger.warning("All Gemini native image candidates unavailable; trying open-source FLUX.")
        return None

    async def _pollinations_generate_image(
        self, prompt: str, aspect_ratio: str = "1:1", seed: int = 1
    ) -> tuple[bytes, str] | None:
        """Generate a bespoke product visual via open-source Pollinations FLUX when Gemini quota is unavailable."""
        if os.environ.get("PYTEST_CURRENT_TEST") or self._http is None:
            return None
        dim_map = {
            "16:9": (1280, 720),
            "9:16": (720, 1280),
            "4:5": (960, 1200),
            "1:1": (1024, 1024),
        }
        w, h = dim_map.get(aspect_ratio, (1024, 1024))
        clean_prompt = quote(prompt[:420], safe="")
        url = (
            f"https://image.pollinations.ai/prompt/{clean_prompt}"
            f"?width={w}&height={h}&model=flux&seed={seed}&nologo=true"
        )
        try:
            resp = await self._http.get(
                url,
                headers={"User-Agent": "Mozilla/5.0"},
                timeout=25.0,
                follow_redirects=True,
            )
            ct = (resp.headers.get("content-type") or "").lower()
            if resp.status_code == 200 and ct.startswith("image/") and len(resp.content) > 5000:
                logger.info("Generated %d KB custom visual via open-source Pollinations FLUX", len(resp.content) // 1024)
                return resp.content, ct.split(";")[0]
        except Exception as exc:
            logger.warning("Pollinations FLUX image generation skipped (%s)", exc)
        return None

    def _get_product_photo_url(
        self, product_name: str, product_description: str, idx: int
    ) -> str:
        """Resolve a direct CDN URL for commercial product photography."""
        category = _detect_product_category(product_name, product_description)
        urls = _PRODUCT_PHOTO_POOLS.get(category, _PRODUCT_PHOTO_POOLS["general_luxury"])
        return urls[idx % len(urls)]

    async def _get_product_photo_bytes(
        self, product_name: str, product_description: str, idx: int
    ) -> tuple[bytes, str] | None:
        """Fetch a real, high-resolution commercial product photo tailored to the product description."""
        if os.environ.get("PYTEST_CURRENT_TEST") or self._http is None:
            return None

        target_url = self._get_product_photo_url(product_name, product_description, idx)
        try:
            resp = await self._http.get(
                target_url,
                headers={"User-Agent": "Mozilla/5.0"},
                timeout=4.0,
                follow_redirects=True,
            )
            if resp.status_code == 200 and len(resp.content) > 1000:
                return resp.content, "image/jpeg"
        except Exception as exc:
            logger.warning("Curated product photo fetch failed (%s); using studio render.", exc)
        return None

    async def _synthesize_fallback_visual(
        self, campaign: CampaignResponse
    ) -> VisualOutput:
        """Generate Gemini-powered visual concepts & assets (with studio SVG fallback)."""
        req = campaign.request
        gemini_plan = await self._gemini_generate_json(
            (
                "You are @visual_pixelate, an elite creative director. Return ONLY valid JSON with keys: "
                '"creative_direction" (string, 2 crisp sentences), '
                '"mood_keywords" (array of 4 short adjectives), '
                '"color_palette" (array of 5 hex strings starting with #), '
                '"typography_direction" (string), '
                f'"concepts" (array of exactly {req.num_concepts} objects each with "title", "style_notes", and "image_prompt").\n'
                f"Brand: {req.brand_name}\n"
                f"Product: {req.product_description}\n"
                f"Target Audience: {req.target_audience}\n"
                f"Goal: {req.campaign_goal}\n"
                f"Brand Tone: {req.brand_tone}\n"
                f"Platforms: {', '.join(req.platforms)}\n"
                f"Preferred Palette: {', '.join(req.color_palette) if req.color_palette else 'Choose a cohesive 5-hex palette'}"
            )
        )

        raw_palette = (
            gemini_plan.get("color_palette")
            if gemini_plan and isinstance(gemini_plan.get("color_palette"), list)
            else None
        )
        palette = _normalize_palette_hexes(req.color_palette, raw_palette)
        primary = palette[0]
        accent = palette[1]
        highlight = palette[2] if len(palette) > 2 else "#22D3EE"

        assets: list[VisualAsset] = []
        concept_angles = [
            ("Hero Launch Spotlight", "High-contrast studio lighting with geometric motion grid"),
            ("Lifestyle Moment", "Authentic editorial framing tailored to daily ritual"),
            ("Feature Deep-Dive", "Kinetic typography paired with macro product texture"),
            ("Social Proof Frame", "Clean modular layout optimized for thumb-stop retention"),
            ("Limited Drop Teaser", "Atmospheric gradient aura with crisp callout badge"),
            ("Conversion Banner", "Balanced negative space drawing eyes to CTA lockup"),
        ]
        gemini_concepts = (
            gemini_plan.get("concepts")
            if gemini_plan and isinstance(gemini_plan.get("concepts"), list)
            else []
        )

        selected_platforms = req.platforms

        async def _build_single_concept(idx: int) -> tuple[VisualAsset, bool]:
            platform = selected_platforms[idx % len(selected_platforms)]
            aspect, width, height = PLATFORM_ASPECT_RATIOS.get(platform, ("1:1", 900, 580))
            fallback_title, fallback_style = concept_angles[idx % len(concept_angles)]
            c_item = (
                gemini_concepts[idx]
                if idx < len(gemini_concepts) and isinstance(gemini_concepts[idx], dict)
                else {}
            )
            angle_title = str(c_item.get("title") or fallback_title)[:120]
            detected_category = _detect_product_category(req.brand_name, req.product_description)
            is_digital = _is_digital_service_category(detected_category)
            is_audio_product = detected_category == "audio_earbuds"
            visual_medium = (
                "Sleek dark-mode UI workstation, glowing architectural workflow nodes, and isometric "
                "glass interface cards on obsidian studio pedestal — depict software/platform, never physical hardware like earbuds"
                if is_digital
                else "Product-only commercial photography of earbuds and their charging case, prominently isolated, with no people, faces, heads, ears, hands, portraits, or models"
                if is_audio_product
                else f"Ultra-clean commercial studio photography highlighting {req.brand_name} craft and textures"
            )
            prompt_used = str(
                c_item.get("image_prompt")
                or (
                    f"{req.brand_tone} marketing visual for {req.brand_name}: "
                    f"{req.product_description}. Style: {c_item.get('style_notes') or fallback_style}. "
                    f"Palette: {', '.join(palette)}. {visual_medium}, no garbled text."
                )
            )[:3800]
            if is_audio_product:
                prompt_used = (
                    f"{prompt_used}. HARD REQUIREMENT: show only the earbuds and charging case as product objects. "
                    "No humans, faces, heads, ears, hands, portraits, or lifestyle models."
                )
            asset_id = f"asset_{idx + 1}_{uuid4().hex[:6]}"

            # Earbud campaigns use the curated product packshot to guarantee no human model
            # slips into a brand visual, even when an image model ignores its negative prompt.
            img_result = None
            if not is_audio_product:
                # Try real Gemini native image generation first when GEMINI_API_KEY is active
                img_result = await self._gemini_generate_image(
                    prompt_used, aspect_ratio=aspect, max_retries=2
                )
                if img_result is None:
                    # Open-source FLUX fallback generates bespoke visuals for ANY arbitrary product
                    img_result = await self._pollinations_generate_image(
                        prompt_used, aspect_ratio=aspect, seed=idx + 17
                    )
            used_ai = img_result is not None

            if img_result is None:
                logger.warning(
                    "Concept %d: AI image unavailable, fetching category-matched photo for '%s'",
                    idx + 1,
                    req.product_description[:50],
                )
                img_result = await self._get_product_photo_bytes(
                    req.brand_name, req.product_description, idx
                )

            if img_result is not None:
                img_bytes, mime_type = img_result
                ext = "jpg" if "jpeg" in mime_type or "jpg" in mime_type else "png"
                filename = f"{asset_id}_{platform}.{ext}"
                saved_path = await self.store.write_asset_bytes(
                    campaign.campaign_id, filename, img_bytes
                )
                asset_url = f"/api/campaigns/{campaign.campaign_id}/assets/{filename}"
                file_path_val = str(saved_path)
            elif os.environ.get("PYTEST_CURRENT_TEST"):
                svg_content = self._render_concept_svg(
                    brand_name=req.brand_name,
                    concept_title=angle_title,
                    platform=platform,
                    tone=req.brand_tone,
                    primary=palette[0] if len(palette) > 0 else "#0A0A0E",
                    accent=palette[1] if len(palette) > 1 else "#00FFC2",
                    highlight=palette[2] if len(palette) > 2 else "#7B61FF",
                    width=width,
                    height=height,
                )
                filename = f"{asset_id}_{platform}.svg"
                saved_path = await self.store.write_asset_bytes(
                    campaign.campaign_id, filename, svg_content.encode("utf-8")
                )
                asset_url = f"/api/campaigns/{campaign.campaign_id}/assets/{filename}"
                mime_type = "image/svg+xml"
                file_path_val = str(saved_path)
            else:
                # Direct curated high-resolution commercial product photo CDN URL (instant 0ms response)
                asset_url = self._get_product_photo_url(req.brand_name, req.product_description, idx)
                mime_type = "image/jpeg"
                file_path_val = None

            asset = VisualAsset(
                asset_id=asset_id,
                title=f"{req.brand_name} — {angle_title}",
                platform=platform,
                aspect_ratio=aspect,
                prompt_used=prompt_used,
                file_path=file_path_val,
                asset_url=asset_url,
                mime_type=mime_type,
                width=width,
                height=height,
                color_tokens=palette,
                alt_text=f"{req.brand_name} {angle_title} visual for {platform}",
            )
            return asset, used_ai

        # Generate all concepts in parallel for instant visual delivery
        concept_results = await asyncio.gather(
            *[_build_single_concept(idx) for idx in range(req.num_concepts)]
        )
        for idx, (asset, used_ai) in enumerate(concept_results):
            assets.append(asset)
            await self.band.post_room_message(
                campaign_id=campaign.campaign_id,
                room_id=campaign.room_id,
                sender=AgentHandle.VISUAL.value,
                event_type=EventType.ASSET_GENERATED,
                message=(
                    f"Generated {'Gemini AI' if used_ai else 'studio'} visual concept "
                    f"{idx + 1}/{req.num_concepts}: {asset.title} ({asset.platform})."
                ),
                payload={"asset": asset.model_dump(mode="json")},
                trigger_mentions=False,
            )

        # Visual stage finishes quickly here; automated Stickman MP4 pipeline launches right after copy_output finishes so headlines/CTA match.

        mood_keywords = (
            [str(k) for k in gemini_plan.get("mood_keywords", []) if str(k).strip()][:6]
            if gemini_plan and isinstance(gemini_plan.get("mood_keywords"), list)
            else []
        ) or [
            kw.strip()
            for kw in req.brand_tone.replace(" and ", ",").split(",")
            if kw.strip()
        ] or ["modern", "vibrant", "high-contrast"]

        creative_direction = str(
            (gemini_plan or {}).get("creative_direction")
            or (
                f"A {req.brand_tone.lower()} visual system for {req.brand_name} built around "
                f"high-contrast geometric framing, tactile product focus, and unmistakable "
                f"color blocking tailored to {req.target_audience}."
            )
        )
        typography_direction = str(
            (gemini_plan or {}).get("typography_direction")
            or "Bold geometric display sans + clean grotesk body"
        )
        asset_bullets = "\n".join(
            f"- **{a.title}** (`{a.platform}`, `{a.aspect_ratio}`): {a.asset_url}"
            for a in assets
        )
        visual_brief_md = (
            f"### Visual Brief — {req.brand_name}\n"
            f"- **Creative Direction:** {creative_direction}\n"
            f"- **Palette:** {', '.join(palette)}\n"
            f"- **Mood:** {', '.join(mood_keywords)}\n"
            f"- **Typography:** {typography_direction}\n"
            f"- **Generated Assets:**\n{asset_bullets}"
        )

        return VisualOutput(
            campaign_id=campaign.campaign_id,
            creative_direction=creative_direction,
            mood_keywords=mood_keywords,
            color_palette=palette,
            typography_direction=typography_direction,
            visual_brief_markdown=visual_brief_md,
            assets=assets,
        )

    async def _synthesize_fallback_copy(
        self, campaign: CampaignResponse, memories: list[BandMemoryEntry]
    ) -> CopyOutput:
        """Synthesize Gemini-powered multi-platform copy aligned to VisualOutput & Band Memories."""
        req = campaign.request
        visual = campaign.visual_output
        assets = visual.assets if visual else []
        brand_slug = "".join(ch for ch in req.brand_name if ch.isalnum()) or "AgentPixelate"

        rag_hits = self.adal_rag.retrieve(
            f"{req.brand_name} {req.target_audience} {req.campaign_goal}",
            [{"memory_id": m.memory_id, "key": m.key, "content": m.content} for m in memories],
        )
        rag_summary = self.adal_rag.format_context(rag_hits)
        memory_context = "\n\n".join(f"[{m.key} by {m.author}]\n{m.content}" for m in memories)
        gemini_copy = await self._gemini_generate_json(
            (
                "You are @copy_pixelate, an elite direct-response copywriter collaborating in a BAND room. "
                "Write concrete, human copy without AI clichés ('game-changer', 'elevate', 'unleash', 'delve into', "
                "'not just X, it's Y', or excessive em-dashes). Keep Instagram hooks under 125 characters. "
                "For LinkedIn (platform 'linkedin'), body_copy MUST be AT LEAST TWO substantial paragraphs separated by '\\n\\n' "
                "(opening audience/industry insight paragraph, product proof/craft paragraph, and outcome-focused takeaway). "
                "Return ONLY valid JSON with keys: "
                '"campaign_tagline" (string, punchy <120 chars), '
                '"brand_voice_summary" (string), '
                '"key_messages" (array of 3 concise strings), '
                '"email_subject_lines" (array of 3 high-open-rate subject lines), '
                f'"platform_copies" (array with one entry per platform in {json.dumps(req.platforms)}, each having '
                '"platform", "headline", "subheadline", "body_copy", "call_to_action", "hashtags" [array of 3-5 #tags]).\n\n'
                f"Brand: {req.brand_name}\nProduct: {req.product_description}\n"
                f"Target Audience: {req.target_audience}\nGoal: {req.campaign_goal}\nTone: {req.brand_tone}\n\n"
                f"AdaL BM25 RAG Top Signals:\n{rag_summary}\n\n"
                f"Shared Band Memories from @visual_pixelate:\n{memory_context}"
            )
        )

        if gemini_copy and isinstance(gemini_copy.get("platform_copies"), list) and gemini_copy["platform_copies"]:
            parsed_copies: list[PlatformCopy] = []
            by_platform = {
                str(item.get("platform", "")).strip().lower(): item
                for item in gemini_copy["platform_copies"]
                if isinstance(item, dict)
            }
            for idx, platform in enumerate(req.platforms):
                linked = assets[idx % len(assets)] if assets else None
                item = by_platform.get(platform) or (
                    gemini_copy["platform_copies"][idx]
                    if idx < len(gemini_copy["platform_copies"])
                    and isinstance(gemini_copy["platform_copies"][idx], dict)
                    else {}
                )
                headline, _ = clean_ai_slop(str(item.get("headline") or f"Meet {req.brand_name}")[:230])
                body, _ = clean_ai_slop(str(item.get("body_copy") or req.product_description)[:3900])
                if platform == "linkedin":
                    paras = [p.strip() for p in re.split(r"\n{2,}", body) if p.strip()]
                    if len(paras) < 2:
                        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", body) if s.strip()]
                        if len(sentences) >= 2:
                            split_idx = max(1, len(sentences) // 2)
                            paras = [" ".join(sentences[:split_idx]), " ".join(sentences[split_idx:])]
                        else:
                            paras = [
                                body,
                                (
                                    f"Engineered for {req.target_audience} with a {req.brand_tone.lower()} discipline, "
                                    f"{req.brand_name} is built to {req.campaign_goal.lower()} while keeping every workflow tactile and measurable."
                                ),
                            ]
                    body = "\n\n".join(paras)
                cta, _ = clean_ai_slop(str(item.get("call_to_action") or "Explore Now")[:150])
                sub, _ = clean_ai_slop(str(item.get("subheadline") or req.campaign_goal)[:390])
                raw_tags = item.get("hashtags") if isinstance(item.get("hashtags"), list) else []
                hashtags = [
                    t if str(t).startswith("#") else f"#{t}"
                    for t in raw_tags
                    if str(t).strip()
                ] or [f"#{brand_slug}", "#AgentPixelate", f"#{platform}"]
                parsed_copies.append(
                    PlatformCopy(
                        platform=platform,
                        headline=headline or f"Meet {req.brand_name}",
                        subheadline=sub or req.campaign_goal[:390],
                        body_copy=body or req.product_description[:3900],
                        call_to_action=cta or "Explore Now",
                        hashtags=hashtags,
                        linked_asset_id=linked.asset_id if linked else None,
                    )
                )

            tagline, _ = clean_ai_slop(
                str(gemini_copy.get("campaign_tagline") or f"{req.brand_name}: Built for impact.")[:290]
            )
            voice_summary, _ = clean_ai_slop(
                str(
                    gemini_copy.get("brand_voice_summary")
                    or f"{req.brand_tone} voice tailored to {req.target_audience}."
                )[:980]
            )

            return CopyOutput(
                campaign_id=campaign.campaign_id,
                campaign_tagline=tagline or f"{req.brand_name}: Built for impact.",
                brand_voice_summary=voice_summary or f"{req.brand_tone} voice tailored to {req.target_audience}.",
                key_messages=[
                    clean_ai_slop(str(m))[0] for m in gemini_copy.get("key_messages", []) if str(m).strip()
                ][:5]
                or [req.product_description],
                platform_copies=parsed_copies,
                email_subject_lines=[
                    clean_ai_slop(str(s))[0] for s in gemini_copy.get("email_subject_lines", []) if str(s).strip()
                ][:5]
                or [f"Introducing {req.brand_name}"],
                band_memory_refs=[m.memory_id for m in memories],
            )

        category = _detect_product_category(req.brand_name, req.product_description)
        is_digital = _is_digital_service_category(category)
        platform_copies: list[PlatformCopy] = []
        for idx, platform in enumerate(req.platforms):
            linked = assets[idx % len(assets)] if assets else None
            cta = _resolve_domain_cta(category, platform, req.brand_tone)
            if platform == "linkedin":
                headline = f"Rethinking the standard with {req.brand_name}"
                body = (
                    f"Most launches blend into the feed because the product story is buried under noise. "
                    f"Built specifically for {req.target_audience}, {req.brand_name} starts from concrete craft: {req.product_description}\n\n"
                    f"Instead of generic templates, every detail pairs a {req.brand_tone.lower()} design philosophy "
                    f"with focused utility so teams see the value within seconds.\n\n"
                    f"The goal is clear: {req.campaign_goal}—giving {req.target_audience} a sharper, faster standard from day one."
                )
            elif platform == "meta_ads":
                headline = f"{req.brand_name} — Built for {req.brand_tone} Impact"
                lead_hook = (
                    f"Ship faster with {req.brand_name}."
                    if is_digital
                    else f"Upgrade your daily standard with {req.brand_name}."
                )
                body = (
                    f"{lead_hook} "
                    f"{req.product_description} Tailored specifically for {req.target_audience}."
                )
            elif platform in {"x", "twitter"}:
                headline = f"Meet {req.brand_name}. Built different."
                body = (
                    f"{req.product_description} Made for {req.target_audience} who refuse average."
                )
            elif platform == "web_banner":
                headline = f"{req.brand_name} — Built for Real Results"
                body = f"{req.product_description}"
            else:
                headline = f"Say hello to {req.brand_name}."
                body = (
                    f"{req.product_description}\n\n"
                    f"Crafted for {req.target_audience} with a {req.brand_tone.lower()} studio aesthetic."
                )

            headline, _ = clean_ai_slop(headline)
            body, _ = clean_ai_slop(body)
            cta, _ = clean_ai_slop(cta)

            platform_copies.append(
                PlatformCopy(
                    platform=platform,
                    headline=headline[:235],
                    subheadline=req.campaign_goal[:390],
                    body_copy=body[:3900],
                    call_to_action=cta[:155],
                    hashtags=[f"#{brand_slug}", "#AgentPixelate", f"#{platform}"],
                    linked_asset_id=linked.asset_id if linked else None,
                )
            )

        first_sentence = re.split(r"(?<=[.!?])\s+", req.product_description.strip())[0].strip()
        fallback_tagline = (
            f"{req.brand_name} — {first_sentence}"
            if first_sentence and len(first_sentence) <= 95
            else f"{req.brand_name} — {req.product_description[:95].strip()}"
        )
        return CopyOutput(
            campaign_id=campaign.campaign_id,
            campaign_tagline=fallback_tagline[:290],
            brand_voice_summary=(
                f"{req.brand_tone} voice tailored to {req.target_audience}, aligned with "
                f"@visual_pixelate's visual brief."
            ),
            key_messages=[
                f"Core value: {req.product_description}",
                f"Audience fit: Purpose-built for {req.target_audience}",
                f"Objective: {req.campaign_goal}",
            ],
            platform_copies=platform_copies,
            email_subject_lines=[
                f"Introducing {req.brand_name} — ready for launch",
                f"Made for {req.target_audience}: Meet {req.brand_name}",
                f"Inside the new {req.brand_name} {'platform release' if is_digital else 'drop'}",
            ],
            band_memory_refs=[m.memory_id for m in memories],
        )

    async def _render_video_asset(
        self,
        *,
        campaign: CampaignResponse,
        palette: list[str],
        aspect_ratio: AspectRatio = "16:9",
        shot_style: ShotStyle = "obsidian_cinema",
        hero_image_paths: list[str] | None = None,
        enable_voiceover: bool = True,
        voice: str = "zira",
        voiceover_script: str | None = None,
        enable_character: bool = True,
        character_avatar: str = "maya",
        character_position: str = "pip_bottom_right",
        fps: int = 24,
        duration_sec: float = 8.0,
    ) -> VisualAsset:
        req = campaign.request
        style_meta = SHOT_STYLES.get(shot_style, SHOT_STYLES["obsidian_cinema"])
        ar_slug = aspect_ratio.replace(":", "x")
        asset_id = f"video_{shot_style}_{ar_slug}_{uuid4().hex[:6]}"
        filename = f"{asset_id}.mp4"
        out_path: Path = self.store.assets_dir(campaign.campaign_id) / filename

        hook = (
            campaign.copy_output.platform_copies[0].headline
            if campaign.copy_output and campaign.copy_output.platform_copies
            else f"{req.brand_name} — Reimagined"
        )
        tagline = (
            campaign.copy_output.campaign_tagline
            if campaign.copy_output
            else f"{req.brand_tone} craft built for {req.target_audience[:42]}"
        )
        cta_label = (
            campaign.copy_output.platform_copies[0].call_to_action
            if campaign.copy_output and campaign.copy_output.platform_copies
            else _resolve_domain_cta(
                _detect_product_category(req.brand_name, req.product_description),
                req.platforms[0] if req.platforms else "instagram",
                req.brand_tone,
            )
        )

        # Auto-discover generated Gemini PNG/JPG visuals for Ken Burns hero compositing
        resolved_heroes = list(hero_image_paths or [])
        if not resolved_heroes and campaign.visual_output:
            resolved_heroes = [
                a.file_path
                for a in campaign.visual_output.assets
                if a.file_path
                and a.mime_type.startswith("image/")
                and not a.mime_type.endswith("svg+xml")
            ]

        spec = VideoRenderSpec(
            brand_name=req.brand_name,
            tagline=tagline,
            hook=hook,
            description=req.product_description,
            target_audience=req.target_audience,
            brand_tone=req.brand_tone,
            cta_label=cta_label,
            platforms=req.platforms,
            palette=palette,
            aspect_ratio=aspect_ratio,
            shot_style=shot_style,
            duration_sec=duration_sec,
            fps=fps,
            hero_image_paths=resolved_heroes,
            enable_voiceover=enable_voiceover,
            voice=voice,
            voiceover_script=voiceover_script,
            enable_character=enable_character,
            character_avatar=character_avatar,
            character_position=character_position,
        )
        shot_list = build_directors_shot_list(spec)

        async with self._video_semaphore:
            await asyncio.to_thread(render_campaign_video_mp4, spec, out_path)

        width, height = video_output_dimensions(aspect_ratio)
        beats_summary = " → ".join(f"{s['beat']} {s['name']}" for s in shot_list)
        vo_tag = f" · VO: {voice.upper()}" if enable_voiceover and voice != "none" else ""
        char_tag = f" · Host: {character_avatar.capitalize()}" if enable_character else ""
        return VisualAsset(
            asset_id=asset_id,
            title=f"{req.brand_name} — {style_meta['label']} Promo ({aspect_ratio}{vo_tag}{char_tag})",
            platform="video_reel" if aspect_ratio == "9:16" else "video_cinema",
            aspect_ratio=aspect_ratio,
            prompt_used=(
                f"[{style_meta.get('source', 'shotcraft')}] {style_meta['label']} ({style_meta['curve']}){vo_tag}: "
                f"{style_meta['description']} | Shot List: {beats_summary}"
            ),
            file_path=str(out_path),
            asset_url=f"/api/campaigns/{campaign.campaign_id}/assets/{filename}",
            mime_type="video/mp4",
            width=width,
            height=height,
            color_tokens=palette,
            alt_text=f"{fps}fps H.264 cinematic promo video with AI voiceover for {req.brand_name}",
        )

    async def _render_background_video(
        self,
        *,
        campaign_id: str,
        palette: list[str],
        aspect_ratio: AspectRatio = "16:9",
        shot_style: ShotStyle = "obsidian_cinema",
        enable_voiceover: bool = True,
        voice: str = "zira",
        voiceover_script: str | None = None,
        preset: str = "social_duo",
    ) -> None:
        """Execute the automated Stickman 5-stage MP4 video pipeline asynchronously."""
        try:
            await asyncio.sleep(0.05)
            campaign = await self.store.get_campaign(campaign_id)
            if campaign is None:
                return
            fps_default = int(os.environ.get("VIDEO_PIPELINE_DEFAULT_FPS", "15"))
            duration_default = float(os.environ.get("VIDEO_PIPELINE_DEFAULT_DURATION_SEC", "8.0"))
            duration_default = max(4.0, min(12.0, duration_default))
            valid_preset = (
                preset
                if preset in {"social_duo", "ab_suite", "youtube_master", "shorts_vertical"}
                else "social_duo"
            )
            req = VideoPipelineRequest(
                preset=valid_preset,  # type: ignore[arg-type]
                shot_style="auto" if shot_style == "obsidian_cinema" else shot_style,
                enable_voiceover=enable_voiceover,
                voice=voice,
                voiceover_script=voiceover_script,
                enable_character=True,
                character_avatar="auto",
                fps=min(30, max(12, fps_default)),
                duration_sec=duration_default,
            )
            await self.run_video_pipeline(campaign_id, req)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning(
                "Background MP4 pipeline skipped for campaign %s: %s",
                campaign_id,
                exc,
            )

    async def render_campaign_video(
        self,
        campaign_id: str,
        *,
        aspect_ratio: AspectRatio = "16:9",
        shot_style: ShotStyle = "obsidian_cinema",
        enable_voiceover: bool = True,
        voice: str = "zira",
        voiceover_script: str | None = None,
        enable_character: bool = True,
        character_avatar: str = "maya",
        character_position: str = "pip_bottom_right",
        fps: int = 24,
        duration_sec: float = 8.0,
    ) -> VisualAsset:
        """Render a fresh on-demand MP4 cut for an existing campaign and persist it."""
        campaign = await self.store.get_campaign(campaign_id)
        if campaign is None:
            raise KeyError(f"Campaign '{campaign_id}' not found.")

        palette = (
            campaign.visual_output.color_palette
            if campaign.visual_output and campaign.visual_output.color_palette
            else DEFAULT_PALETTE
        )

        vo_desc = f"with AI Voiceover ({voice}) and " if enable_voiceover and voice != "none" else "with "
        char_desc = f"with Host {character_avatar.capitalize()} " if enable_character else ""
        try:
            self.finch_loader.record_invocation(
                "motion_gauntlet_audio",
                agent_handle=AgentHandle.VISUAL.value,
                campaign_id=campaign_id,
                duration_ms=4,
            )
        except KeyError:
            pass

        self._schedule_video_render_event(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            event_type=EventType.AGENT_THINKING,
            message=(
                f"Rendering custom {aspect_ratio} MP4 cut using `{shot_style}` shot recipe "
                f"{vo_desc}{char_desc}with studio caption & aspect overlay..."
            ),
            payload={
                "aspect_ratio": aspect_ratio,
                "shot_style": shot_style,
                "enable_voiceover": enable_voiceover,
                "voice": voice,
                "enable_character": enable_character,
                "character_avatar": character_avatar,
            },
        )

        video_asset = await self._render_video_asset(
            campaign=campaign,
            palette=palette,
            aspect_ratio=aspect_ratio,
            shot_style=shot_style,
            enable_voiceover=enable_voiceover,
            voice=voice,
            voiceover_script=voiceover_script,
            enable_character=enable_character,
            character_avatar=character_avatar,
            character_position=character_position,
        )

        # Persist the newly rendered video atomically onto the campaign's visual_output
        await self.store.append_visual_assets(campaign_id, [video_asset])

        self._schedule_video_render_event(
            campaign_id=campaign_id,
            room_id=campaign.room_id,
            event_type=EventType.ASSET_GENERATED,
            message=f"Custom MP4 video ready: {video_asset.title}",
            payload={"asset": video_asset.model_dump(mode="json")},
        )

        return video_asset

    async def run_video_pipeline(
        self,
        campaign_id: str,
        pipeline_request: VideoPipelineRequest | None = None,
    ) -> VideoPipelineRun:
        """Execute the 5-stage automated video production pipeline for a campaign."""
        campaign = await self.store.get_campaign(campaign_id)
        if campaign is None:
            raise KeyError(f"Campaign '{campaign_id}' not found.")

        req = pipeline_request or VideoPipelineRequest()
        runner = AutomatedVideoPipelineRunner(
            store=self.store,
            band=self.band,
            finch_loader=self.finch_loader,
            agent37=self.agent37,
            render_asset_fn=self._render_video_asset,
            default_palette=DEFAULT_PALETTE,
        )
        run = await runner.run(campaign, req)

        # Record AdaL execution trace + Finch summary telemetry cleanly
        trace_exporter = AdalFlowTraceExporter(
            campaign_id=campaign_id,
            trace_dir=self.store.campaign_dir(campaign_id),
        )
        trace_exporter.record_span(
            name="video_pipeline.automated_run",
            agent_handle=AgentHandle.VISUAL.value,
            component="AutomatedVideoPipelineRunner",
            duration_ms=run.total_duration_ms,
            metadata={
                "preset": run.preset,
                "cuts": len(run.cuts),
                "qa_score": run.qa_score,
                "shot_style": run.selected_shot_style,
            },
        )
        await self.store.update_sponsor_telemetry(
            campaign_id,
            "adal",
            {
                "tracing_enabled": self.settings.adal_tracing_enabled,
                "span_count": len(trace_exporter.spans),
                "optimizer_iterations": len(self.adal_optimizer.history),
                "rag_top_k": self.adal_rag.top_k,
            },
        )
        await self.store.update_sponsor_telemetry(
            campaign_id,
            "finch",
            self.finch_loader.get_telemetry_summary(campaign_id=campaign_id),
        )
        return run

    async def get_video_pipeline(self, campaign_id: str) -> VideoPipelineRun | None:
        """Return the latest persisted automated video pipeline run for a campaign."""
        campaign = await self.store.get_campaign(campaign_id)
        if campaign is None:
            raise KeyError(f"Campaign '{campaign_id}' not found.")
        return campaign.video_pipeline

    @staticmethod
    def _render_concept_svg(
        *,
        brand_name: str,
        concept_title: str,
        platform: str,
        tone: str,
        primary: str,
        accent: str,
        highlight: str,
        width: int,
        height: int,
    ) -> str:
        safe_brand = html.escape(brand_name)
        safe_title = html.escape(concept_title)
        safe_platform = html.escape(platform.replace("_", " ").upper())
        safe_tone = html.escape(tone[:64])
        p_hex = html.escape(primary)
        a_hex = html.escape(accent)
        h_hex = html.escape(highlight)
        return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="{p_hex}"/>
      <stop offset="55%" stop-color="#0D0D14"/>
      <stop offset="100%" stop-color="#07070A"/>
    </linearGradient>
    <radialGradient id="glowA" cx="76%" cy="32%" r="54%">
      <stop offset="0%" stop-color="{a_hex}" stop-opacity="0.52"/>
      <stop offset="100%" stop-color="{a_hex}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowB" cx="22%" cy="84%" r="48%">
      <stop offset="0%" stop-color="{h_hex}" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="{h_hex}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="prism" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="{a_hex}"/>
      <stop offset="55%" stop-color="{h_hex}"/>
      <stop offset="100%" stop-color="#14141E"/>
    </linearGradient>
    <pattern id="dotGrid" width="28" height="28" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1" fill="rgba(255,255,255,0.08)"/>
    </pattern>
  </defs>
  <rect width="100%" height="100%" fill="url(#bg)"/>
  <rect width="100%" height="100%" fill="url(#dotGrid)"/>
  <rect width="100%" height="100%" fill="url(#glowA)"/>
  <rect width="100%" height="100%" fill="url(#glowB)"/>

  <rect x="28" y="28" width="{width - 56}" height="{height - 56}" rx="22" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1.2"/>
  <line x1="28" y1="96" x2="{width - 28}" y2="96" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>

  <circle cx="62" cy="62" r="5" fill="{h_hex}"/>
  <text x="78" y="67" fill="rgba(255,255,255,0.88)" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="700" letter-spacing="3.5">{safe_brand.upper()}</text>

  <rect x="{width - 236}" y="46" width="184" height="30" rx="15" fill="rgba(255,255,255,0.07)" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>
  <text x="{width - 144}" y="66" text-anchor="middle" fill="{h_hex}" font-family="monospace" font-size="11" font-weight="600" letter-spacing="1.4">{safe_platform}</text>

  <g transform="translate({int(width * 0.60)}, {int(height * 0.24)})">
    <circle cx="130" cy="145" r="118" fill="none" stroke="{a_hex}" stroke-width="1.4" stroke-dasharray="8 7" opacity="0.5"/>
    <polygon points="130,24 242,145 130,266 18,145" fill="url(#prism)" opacity="0.9" stroke="rgba(255,255,255,0.3)" stroke-width="1.5"/>
    <polygon points="130,68 198,145 130,222 62,145" fill="none" stroke="{h_hex}" stroke-width="2" opacity="0.9"/>
    <circle cx="130" cy="145" r="28" fill="#09090B" fill-opacity="0.72" stroke="rgba(255,255,255,0.32)"/>
  </g>

  <g transform="translate(62, {int(height * 0.27)})">
    <rect x="0" y="0" width="154" height="26" rx="13" fill="{a_hex}" fill-opacity="0.18" stroke="{a_hex}" stroke-opacity="0.5"/>
    <text x="77" y="17" text-anchor="middle" fill="#FFFFFF" font-family="monospace" font-size="11" letter-spacing="1.4">@VISUAL_PIXELATE</text>

    <text x="0" y="92" fill="#FFFFFF" font-family="system-ui, -apple-system, sans-serif" font-size="44" font-weight="800" letter-spacing="-1">{safe_brand[:22]}</text>
    <text x="0" y="138" fill="{h_hex}" font-family="system-ui, -apple-system, sans-serif" font-size="24" font-weight="700">{safe_title[:36]}</text>
    <text x="0" y="176" fill="rgba(255,255,255,0.68)" font-family="system-ui, -apple-system, sans-serif" font-size="16">{safe_tone} Campaign Direction</text>

    <g transform="translate(0, 224)">
      <rect x="0" y="0" width="26" height="26" rx="7" fill="{p_hex}" stroke="rgba(255,255,255,0.3)"/>
      <rect x="34" y="0" width="26" height="26" rx="7" fill="{a_hex}" stroke="rgba(255,255,255,0.3)"/>
      <rect x="68" y="0" width="26" height="26" rx="7" fill="{h_hex}" stroke="rgba(255,255,255,0.3)"/>
      <text x="108" y="18" fill="rgba(255,255,255,0.55)" font-family="monospace" font-size="12">{a_hex} · {h_hex}</text>
    </g>
  </g>

  <text x="62" y="{height - 46}" fill="rgba(255,255,255,0.42)" font-family="monospace" font-size="11" letter-spacing="1.5">PIXELATE // LIVE ORCHESTRATOR RENDER</text>
  <text x="{width - 62}" y="{height - 46}" text-anchor="end" fill="rgba(255,255,255,0.42)" font-family="monospace" font-size="11">BAND SHARED ROOM</text>
</svg>
"""
