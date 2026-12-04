"""Automated 5-Stage Video Production Pipeline for Agent Pixelate.

Coordinates:
1. Director Plan (`director_plan`) — AI creative presets from Brand Tone + Lyzr Intel + Finch Skills
2. Audio Mastering (`audio_mastering`) — Shared neural/SAPI voiceover + Foley + soundtrack cache warmup
3. Parallel Multi-Format Render (`parallel_render`) — Concurrent semaphore-bounded FFmpeg H.264 cuts
4. Agent37 Sandbox QA (`agent37_qa`) — Container signature (`ftyp`), size & stream verification
5. Atomic Storefront Publish (`publish_assets`) — Persisted assets, AdaL traces & BAND WS telemetry
"""

from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Awaitable, Callable

from orchestrator.video_renderer import (
    AspectRatio,
    SHOT_STYLES,
    ShotStyle,
    VideoRenderSpec,
    build_voiceover_script,
    inspect_mp4_artifact,
    prepare_shared_video_audio,
)
from shared.schemas import (
    AgentHandle,
    CampaignResponse,
    EventType,
    VideoPipelineCutArtifact,
    VideoPipelinePreset,
    VideoPipelineRequest,
    VideoPipelineRun,
    VideoPipelineStageState,
    VisualAsset,
    utc_now,
)

logger = logging.getLogger("pixelate.video_pipeline")

_TONE_DIRECTOR_DEFAULTS: dict[str, tuple[ShotStyle, ShotStyle, str, str, str]] = {
    "luxury": (
        "luxury_editorial",
        "golden_hour_film",
        "zira",
        "aria",
        "Gallery editorial framing with warm gold hairline rules and velvet drift",
    ),
    "minimalist": (
        "titanium_minimal",
        "ink_press",
        "zira",
        "leo",
        "Clean architectural keynote stage paired with Swiss editorial secondary cut",
    ),
    "playful": (
        "vox_collage",
        "pulse_drop",
        "aria",
        "pixel",
        "Dynamic paper-cutout explainer energy with beat-synced alternate hook",
    ),
    "bold": (
        "obsidian_cinema",
        "kinetic_type",
        "zira",
        "maya",
        "High-contrast volumetric hero cinema paired with sharp kinetic typography A/B cut",
    ),
}


@dataclass(frozen=True)
class PlannedCut:
    """Single planned output specification produced by Stage 1."""

    aspect_ratio: AspectRatio
    shot_style: ShotStyle
    cut_role: str


@dataclass(frozen=True)
class DirectorPlan:
    """Resolved director plan for an automated video pipeline execution."""

    shot_style: ShotStyle
    variant_style: ShotStyle
    voice: str
    avatar: str
    rationale: str
    voiceover_script: str
    cuts: list[PlannedCut]
    cta_label: str = "Explore Now"


def select_director_plan(
    campaign: CampaignResponse,
    req: VideoPipelineRequest,
) -> DirectorPlan:
    """Select brand-aligned styles, avatar, voice, script, and target aspect cuts."""
    req_model = campaign.request
    tone_key = req_model.brand_tone.strip().lower()

    matched_tuple = _TONE_DIRECTOR_DEFAULTS["bold"]
    for key, cfg in _TONE_DIRECTOR_DEFAULTS.items():
        if key in tone_key:
            matched_tuple = cfg
            break

    default_style, default_variant, default_voice, default_avatar, tone_rationale = matched_tuple

    # Domain refinement: tech / cyber / developer products lean cyberpunk_neon unless overridden
    desc_lower = f"{req_model.brand_name} {req_model.product_description}".lower()
    if any(tok in desc_lower for tok in ("ai", "saas", "developer", "api", "workflow", "cyber", "cloud")):
        if tone_key not in ("luxury", "minimalist"):
            default_style = "cyberpunk_neon"
            default_variant = "kinetic_type"
            tone_rationale = "Tech/AI SaaS profile mapped to Cyberpunk Neon 3D stage + Kinetic Type A/B variant"

    chosen_style: ShotStyle = (
        req.shot_style if req.shot_style in SHOT_STYLES else default_style  # type: ignore[assignment]
    )
    chosen_variant: ShotStyle = (
        req.variant_shot_style
        if req.variant_shot_style in SHOT_STYLES
        else (default_variant if default_variant != chosen_style else "kinetic_type")  # type: ignore[assignment]
    )
    chosen_voice = req.voice if req.voice != "auto" else default_voice
    chosen_avatar = req.character_avatar if req.character_avatar != "auto" else default_avatar

    lyzr_iq = None
    if isinstance(campaign.lyzr_intel, dict):
        perf = campaign.lyzr_intel.get("performance_prediction")
        if isinstance(perf, dict):
            lyzr_iq = perf.get("creative_iq_score")
    iq_note = f" (Lyzr Creative IQ {round(float(lyzr_iq))}/100)" if isinstance(lyzr_iq, (int, float)) else ""
    rationale = f"{tone_rationale}{iq_note}."

    preset_cuts: dict[VideoPipelinePreset, list[PlannedCut]] = {
        "youtube_master": [PlannedCut("16:9", chosen_style, "master")],
        "shorts_vertical": [PlannedCut("9:16", chosen_style, "vertical_short")],
        "social_duo": [
            PlannedCut("16:9", chosen_style, "master"),
            PlannedCut("9:16", chosen_style, "vertical_short"),
        ],
        "ab_suite": [
            PlannedCut("16:9", chosen_style, "master"),
            PlannedCut("9:16", chosen_style, "vertical_short"),
            PlannedCut("16:9", chosen_variant, "ab_variant"),
        ],
    }

    hook = (
        campaign.copy_output.platform_copies[0].headline
        if campaign.copy_output and campaign.copy_output.platform_copies
        else f"{req_model.brand_name} — Reimagined"
    )
    tagline = (
        campaign.copy_output.campaign_tagline
        if campaign.copy_output
        else f"{req_model.brand_tone} craft for {req_model.target_audience[:42]}"
    )
    cta_label = (
        campaign.copy_output.platform_copies[0].call_to_action
        if campaign.copy_output and campaign.copy_output.platform_copies
        else ""
    )
    if not cta_label:
        from orchestrator.workflow import _detect_product_category, _resolve_domain_cta

        cat = _detect_product_category(req_model.brand_name, req_model.product_description)
        cta_label = _resolve_domain_cta(cat, req_model.platforms[0] if req_model.platforms else "instagram", req_model.brand_tone)
    script = (req.voiceover_script or "").strip()
    if not script and req.enable_voiceover and req.voice != "none":
        script = build_voiceover_script(
            VideoRenderSpec(
                brand_name=req_model.brand_name,
                tagline=tagline,
                hook=hook,
                description=req_model.product_description,
                target_audience=req_model.target_audience,
                brand_tone=req_model.brand_tone,
                cta_label=cta_label,
                platforms=list(req_model.platforms),
                palette=(
                    list(campaign.visual_output.color_palette)
                    if campaign.visual_output and campaign.visual_output.color_palette
                    else list(req_model.color_palette or ["#09090B", "#10B981"])
                ),
            )
        )

    return DirectorPlan(
        shot_style=chosen_style,
        variant_style=chosen_variant,
        voice=chosen_voice,
        avatar=chosen_avatar,
        rationale=rationale,
        voiceover_script=script,
        cuts=preset_cuts.get(req.preset, preset_cuts["social_duo"]),
        cta_label=cta_label,
    )


def _initial_stages() -> list[VideoPipelineStageState]:
    return [
        VideoPipelineStageState(
            stage_id="director_plan",
            label="Director Plan",
            owner_agent=AgentHandle.VISUAL.value,
            sponsor_tag="Lyzr + Finch",
            status="pending",
        ),
        VideoPipelineStageState(
            stage_id="audio_mastering",
            label="Voice & Foley Master",
            owner_agent=AgentHandle.VISUAL.value,
            sponsor_tag="AdaL Cache",
            status="pending",
        ),
        VideoPipelineStageState(
            stage_id="parallel_render",
            label="Multi-Format Encode",
            owner_agent=AgentHandle.ORCHESTRATOR.value,
            sponsor_tag="BAND Mesh",
            status="pending",
        ),
        VideoPipelineStageState(
            stage_id="agent37_qa",
            label="Container & Stream QA",
            owner_agent=AgentHandle.CRITIC.value,
            sponsor_tag="Agent37",
            status="pending",
        ),
        VideoPipelineStageState(
            stage_id="publish_assets",
            label="Publish to Studio",
            owner_agent=AgentHandle.ORCHESTRATOR.value,
            sponsor_tag="BAND Room",
            status="pending",
        ),
    ]


class AutomatedVideoPipelineRunner:
    """Executes the 5-stage automated video pipeline and emits live telemetry."""

    def __init__(
        self,
        *,
        store: Any,
        band: Any,
        finch_loader: Any,
        agent37: Any,
        render_asset_fn: Callable[..., Awaitable[VisualAsset]],
        default_palette: list[str],
    ) -> None:
        self.store = store
        self.band = band
        self.finch_loader = finch_loader
        self.agent37 = agent37
        self.render_asset_fn = render_asset_fn
        self.default_palette = default_palette

    async def _emit_stage_update(
        self,
        campaign: CampaignResponse,
        run: VideoPipelineRun,
        stage: VideoPipelineStageState,
    ) -> None:
        await self.store.set_video_pipeline(campaign.campaign_id, run)
        await self.band.post_room_message(
            campaign_id=campaign.campaign_id,
            room_id=campaign.room_id,
            sender=stage.owner_agent,
            event_type=EventType.VIDEO_PIPELINE_STAGE,
            message=f"[{stage.sponsor_tag}] {stage.label}: {stage.status.upper()} ({stage.duration_ms}ms) — {stage.detail}",
            payload={
                "pipeline_id": run.pipeline_id,
                "stage": stage.model_dump(mode="json"),
                "pipeline": run.model_dump(mode="json"),
            },
            trigger_mentions=False,
        )

    async def run(
        self,
        campaign: CampaignResponse,
        req: VideoPipelineRequest,
    ) -> VideoPipelineRun:
        """Run all 5 automated pipeline stages and persist deliverables."""
        t0 = time.perf_counter()
        stages = _initial_stages()
        stage_map = {s.stage_id: s for s in stages}
        palette = (
            campaign.visual_output.color_palette
            if campaign.visual_output and campaign.visual_output.color_palette
            else list(self.default_palette)
        )

        run = VideoPipelineRun(
            campaign_id=campaign.campaign_id,
            preset=req.preset,
            status="running",
            stages=stages,
        )

        logger.info(
            "Starting automated video pipeline",
            extra={
                "structured_data": {
                    "pipeline_id": run.pipeline_id,
                    "campaign_id": campaign.campaign_id,
                    "preset": req.preset,
                }
            },
        )

        try:
            # ------------------------------------------------------------------
            # Stage 1: Director Plan (Lyzr + Finch)
            # ------------------------------------------------------------------
            s1 = stage_map["director_plan"]
            s1.status = "running"
            s1_t0 = time.perf_counter()

            plan = select_director_plan(campaign, req)
            try:
                self.finch_loader.record_invocation(
                    "video_production_automation",
                    agent_handle=AgentHandle.VISUAL.value,
                    campaign_id=campaign.campaign_id,
                    duration_ms=4,
                )
            except KeyError:
                pass

            run.selected_shot_style = plan.shot_style
            run.selected_variant_style = plan.variant_style if len(plan.cuts) > 2 else None
            run.selected_voice = plan.voice
            run.selected_avatar = plan.avatar
            run.voiceover_script = plan.voiceover_script
            run.director_rationale = plan.rationale

            s1.duration_ms = max(1, int((time.perf_counter() - s1_t0) * 1000))
            s1.status = "completed"
            s1.detail = (
                f"{len(plan.cuts)} cut(s) planned · Style={plan.shot_style} · "
                f"Host={plan.avatar} · Voice={plan.voice}"
            )
            await self._emit_stage_update(campaign, run, s1)

            # ------------------------------------------------------------------
            # Stage 2: Shared Audio Mastering (Voiceover + Soundtrack + Foley)
            # ------------------------------------------------------------------
            s2 = stage_map["audio_mastering"]
            s2.status = "running"
            s2_t0 = time.perf_counter()

            warmup_hook = (
                campaign.copy_output.platform_copies[0].headline
                if campaign.copy_output and campaign.copy_output.platform_copies
                else f"{campaign.request.brand_name} — Reimagined"
            )
            warmup_tagline = (
                campaign.copy_output.campaign_tagline
                if campaign.copy_output
                else f"{campaign.request.brand_tone} craft built for {campaign.request.target_audience[:42]}"
            )
            warmup_cta = (
                campaign.copy_output.platform_copies[0].call_to_action
                if campaign.copy_output and campaign.copy_output.platform_copies
                else plan.cta_label
            )
            warmup_spec = VideoRenderSpec(
                brand_name=campaign.request.brand_name,
                tagline=warmup_tagline,
                hook=warmup_hook,
                description=campaign.request.product_description,
                target_audience=campaign.request.target_audience,
                brand_tone=campaign.request.brand_tone,
                cta_label=warmup_cta,
                platforms=list(campaign.request.platforms),
                palette=palette,
                shot_style=plan.shot_style,
                duration_sec=req.duration_sec,
                fps=req.fps,
                enable_voiceover=req.enable_voiceover,
                voice=plan.voice,
                voiceover_script=plan.voiceover_script,
            )
            audio_meta = await asyncio.to_thread(prepare_shared_video_audio, warmup_spec)
            s2.duration_ms = max(1, int((time.perf_counter() - s2_t0) * 1000))
            s2.status = "completed"
            s2.detail = (
                f"Shared audio mastered ({audio_meta.get('voiceover_bytes', 0)} B VO, "
                f"reused across {len(plan.cuts)} cut(s))"
            )
            await self._emit_stage_update(campaign, run, s2)

            # ------------------------------------------------------------------
            # Stage 3: Bounded Parallel Multi-Format Render
            # ------------------------------------------------------------------
            s3 = stage_map["parallel_render"]
            s3.status = "running"
            s3_t0 = time.perf_counter()

            async def _render_single(planned: PlannedCut) -> tuple[PlannedCut, VisualAsset, int]:
                c_t0 = time.perf_counter()
                asset = await self.render_asset_fn(
                    campaign=campaign,
                    palette=palette,
                    aspect_ratio=planned.aspect_ratio,
                    shot_style=planned.shot_style,
                    enable_voiceover=req.enable_voiceover,
                    voice=plan.voice,
                    voiceover_script=plan.voiceover_script,
                    enable_character=req.enable_character,
                    character_avatar=plan.avatar,
                    character_position=req.character_position,
                    namaste_character_overlay=req.namaste_character_overlay,
                    fps=req.fps,
                    duration_sec=(
                        max(req.duration_sec, 12.0)
                        if planned.aspect_ratio == "9:16"
                        else req.duration_sec
                    ),
                )
                return planned, asset, max(1, int((time.perf_counter() - c_t0) * 1000))

            rendered_tuples = await asyncio.gather(*[_render_single(cut) for cut in plan.cuts])
            s3.duration_ms = max(1, int((time.perf_counter() - s3_t0) * 1000))
            s3.status = "completed"
            s3.detail = ", ".join(
                f"{p.aspect_ratio} ({p.shot_style})" for p, _, _ in rendered_tuples
            )
            await self._emit_stage_update(campaign, run, s3)

            # ------------------------------------------------------------------
            # Stage 4: Agent37 Container & Stream QA Verification
            # ------------------------------------------------------------------
            s4 = stage_map["agent37_qa"]
            s4.status = "running"
            s4_t0 = time.perf_counter()

            a37_job = await self.agent37.run_campaign_render_job(
                campaign.campaign_id,
                f"video-pipeline qa preset={req.preset} cuts={len(rendered_tuples)}",
            )
            await self.store.update_sponsor_telemetry(
                campaign.campaign_id,
                "agent37",
                {
                    "last_job_id": a37_job.job_id,
                    "sandbox_id": a37_job.sandbox_id,
                    "runtime_enabled": self.agent37.runtime_enabled,
                    "volume_name": self.agent37.volume_name,
                    "exit_code": a37_job.exit_code,
                },
            )

            cut_artifacts: list[VideoPipelineCutArtifact] = []
            for planned, asset, render_ms in rendered_tuples:
                qa_info = await asyncio.to_thread(inspect_mp4_artifact, Path(asset.file_path))
                cut_artifacts.append(
                    VideoPipelineCutArtifact(
                        asset=asset,
                        shot_style=planned.shot_style,
                        aspect_ratio=planned.aspect_ratio,
                        cut_role=planned.cut_role,
                        file_size_bytes=int(qa_info["file_size_bytes"]),
                        qa_passed=bool(qa_info["qa_passed"]),
                        qa_score=int(qa_info["qa_score"]),
                        has_audio_stream=bool(qa_info["has_audio_stream"]),
                        agent37_job_id=a37_job.job_id,
                        render_duration_ms=render_ms,
                    )
                )

            run.cuts = cut_artifacts
            run.qa_score = (
                round(sum(c.qa_score for c in cut_artifacts) / len(cut_artifacts))
                if cut_artifacts
                else 100
            )
            s4.duration_ms = max(1, int((time.perf_counter() - s4_t0) * 1000))
            s4.status = "completed"
            s4.detail = f"QA {run.qa_score}/100 across {len(cut_artifacts)} cut(s) via `{a37_job.job_id}`"
            await self._emit_stage_update(campaign, run, s4)

            # ------------------------------------------------------------------
            # Stage 5: Atomic Storefront Persistence & BAND Broadcast
            # ------------------------------------------------------------------
            s5 = stage_map["publish_assets"]
            s5.status = "running"
            s5_t0 = time.perf_counter()

            await self.store.append_visual_assets(
                campaign.campaign_id,
                [c.asset for c in cut_artifacts],
            )
            run.status = "completed"
            run.completed_at = utc_now()
            run.total_duration_ms = max(1, int((time.perf_counter() - t0) * 1000))
            s5.duration_ms = max(1, int((time.perf_counter() - s5_t0) * 1000))
            s5.status = "completed"
            s5.detail = f"Published {len(cut_artifacts)} cut(s) in {run.total_duration_ms}ms"

            await self.store.set_video_pipeline(campaign.campaign_id, run)
            for c in cut_artifacts:
                await self.band.post_room_message(
                    campaign_id=campaign.campaign_id,
                    room_id=campaign.room_id,
                    sender=AgentHandle.VISUAL.value,
                    event_type=EventType.ASSET_GENERATED,
                    message=f"[Video Pipeline] Ready: {c.asset.title} (QA {c.qa_score}/100)",
                    payload={"asset": c.asset.model_dump(mode="json"), "pipeline_id": run.pipeline_id},
                    trigger_mentions=False,
                )
            await self._emit_stage_update(campaign, run, s5)

            logger.info(
                "Automated video pipeline completed",
                extra={
                    "structured_data": {
                        "pipeline_id": run.pipeline_id,
                        "campaign_id": campaign.campaign_id,
                        "cuts": len(cut_artifacts),
                        "qa_score": run.qa_score,
                        "total_duration_ms": run.total_duration_ms,
                    }
                },
            )
            return run
        except Exception as exc:
            run.status = "failed"
            run.error = str(exc)
            run.completed_at = utc_now()
            run.total_duration_ms = max(1, int((time.perf_counter() - t0) * 1000))
            for st in stages:
                if st.status == "running":
                    st.status = "failed"
                    st.detail = str(exc)
            await self.store.set_video_pipeline(campaign.campaign_id, run)
            raise
