import {
  AdalTraceSummary,
  Agent37HealthReport,
  Agent37JobResult,
  AgentEvent,
  AgentSender,
  BandCriticReport,
  BandDelegationEdge,
  BandFocusWindow,
  BandGovernanceReport,
  BandLoopGuardState,
  BandParticipant,
  BandPolicyAuthority,
  BandRoomState,
  BandSharedMemory,
  BandTaskExecution,
  CampaignAssets,
  CampaignBrief,
  CampaignVideoAsset,
  CharacterAvatarId,
  CharacterPosition,
  ColorSwatch,
  ContextHandoffPayload,
  FinchSkillCard,
  FinchTelemetrySummary,
  IntegrationAuthUrl,
  IntegrationProvider,
  IntegrationStatus,
  LyzrMarketIntel,
  MetaAdVariant,
  PublishCampaignRequest,
  PublishCampaignResponse,
  PublishReceipt,
  PipelineStage,
  Platform,
  SocialPost,
  VideoAspectRatio,
  VideoPipelineCutArtifact,
  VideoPipelineOptions,
  VideoPipelinePreset,
  VideoPipelineRun,
  VideoPipelineStageState,
  VideoPipelineStageStatus,
  VideoShotStyle,
  VisualCreative,
} from "@/types/campaign";
import { buildSimulatedCampaignAssets } from "@/data/presets";
import { detectProductCategory, getPosterMetadataForBrief, getProductVisualOptions } from "@/lib/productImagery";
import { PosterTheme } from "@/types/campaign";

let discoveredApiBase: string | null = null;

function createCorrelationId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `pixelate-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function integrationRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const { apiBase } = resolveBackendEndpoints();
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: {
      "X-Correlation-ID": createCorrelationId(),
      ...(init?.headers || {}),
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = typeof payload.detail === "string" ? payload.detail : "The publishing request failed.";
    throw new Error(detail);
  }
  return payload as T;
}

export async function fetchIntegrationStatus(): Promise<IntegrationStatus> {
  const raw = await integrationRequest<{
    providers: Record<string, any>;
    accounts?: Record<string, Array<Record<string, string>>>;
  }>("/api/integrations/status");
  const providers = Object.fromEntries(
    Object.entries(raw.providers || {}).map(([key, provider]) => [key, {
      provider: provider.provider,
      configured: Boolean(provider.configured),
      connected: Boolean(provider.connected),
      mode: provider.mode,
      accountId: provider.account_id ?? null,
      accountLabel: provider.account_label ?? null,
      maskedToken: provider.masked_token ?? null,
      scopes: provider.scopes || [],
      detail: provider.detail ?? null,
    }])
  ) as IntegrationStatus["providers"];
  return { providers, accounts: raw.accounts || {} };
}

export async function fetchIntegrationAuthUrl(
  provider: IntegrationProvider
): Promise<IntegrationAuthUrl> {
  const raw = await integrationRequest<any>(`/api/integrations/${provider}/auth-url`);
  return {
    provider: raw.provider,
    configured: Boolean(raw.configured),
    authorization_url: raw.authorization_url ?? null,
    mode: raw.mode,
    detail: raw.detail ?? null,
  };
}

export function getIntegrationAuthorizeUrl(provider: IntegrationProvider): string {
  const { apiBase } = resolveBackendEndpoints();
  return `${apiBase}/api/integrations/${provider}/authorize`;
}

export async function disconnectIntegration(
  provider: IntegrationProvider
): Promise<IntegrationStatus> {
  const raw = await integrationRequest<{
    providers: Record<string, any>;
    accounts?: Record<string, Array<Record<string, string>>>;
  }>(`/api/integrations/${provider}/disconnect`, { method: "POST" });
  const providers = Object.fromEntries(
    Object.entries(raw.providers || {}).map(([key, p]) => [key, {
      provider: p.provider,
      configured: Boolean(p.configured),
      connected: Boolean(p.connected),
      mode: p.mode,
      accountId: p.account_id ?? null,
      accountLabel: p.account_label ?? null,
      maskedToken: p.masked_token ?? null,
      scopes: p.scopes || [],
      detail: p.detail ?? null,
    }])
  ) as IntegrationStatus["providers"];
  return { providers, accounts: raw.accounts || {} };
}

export async function publishCompletedCampaign(
  campaignId: string,
  request: PublishCampaignRequest
): Promise<PublishCampaignResponse> {
  const raw = await integrationRequest<any>(
    `/api/campaigns/${encodeURIComponent(campaignId)}/publish`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request) }
  );
  const receipts: PublishReceipt[] = (raw.receipts || []).map((receipt: any) => ({
    channel: receipt.channel,
    mode: receipt.mode,
    status: receipt.status,
    externalId: receipt.external_id ?? null,
    campaignId: receipt.campaign_id ?? null,
    adsetId: receipt.adset_id ?? null,
    adId: receipt.ad_id ?? null,
    externalUrl: receipt.external_url ?? null,
    detail: receipt.detail ?? null,
  }));
  return {
    campaign_id: raw.campaign_id,
    receipts,
    correlation_id: raw.correlation_id,
  };
}

function resolveBackendEndpoints(): { apiBase: string; wsBase: string } {
  const envApi = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "");
  const envWs = process.env.NEXT_PUBLIC_WS_BASE_URL?.replace(/\/$/, "");

  if (envApi) {
    const derivedWs =
      envWs ||
      envApi.replace(/^https:/, "wss:").replace(/^http:/, "ws:");
    return { apiBase: envApi, wsBase: derivedWs };
  }

  if (discoveredApiBase) {
    const derivedWs =
      envWs ||
      discoveredApiBase.replace(/^https:/, "wss:").replace(/^http:/, "ws:");
    return { apiBase: discoveredApiBase, wsBase: derivedWs };
  }

  if (typeof window !== "undefined") {
    const { protocol, hostname, port, origin, host } = window.location;
    // In local Next.js dev mode (`localhost:3000`), default to FastAPI on `:8000`
    if (
      (hostname === "localhost" || hostname === "127.0.0.1") &&
      port === "3000"
    ) {
      return {
        apiBase: "http://localhost:8000",
        wsBase: envWs || "ws://localhost:8000",
      };
    }
    // Same-origin deployment (Render, Agent37, Docker single-service)
    const wsProtocol = protocol === "https:" ? "wss:" : "ws:";
    return {
      apiBase: origin,
      wsBase: envWs || `${wsProtocol}//${host}`,
    };
  }

  return {
    apiBase: "http://localhost:8000",
    wsBase: envWs || "ws://localhost:8000",
  };
}

/**
 * Probe the orchestrator `/health` endpoint to wake cold-started containers
 * (e.g., Render) and discover active local backend ports during Next.js dev.
 */
export async function pingOrchestratorHealth(signal?: AbortSignal): Promise<boolean> {
  const { apiBase } = resolveBackendEndpoints();
  const candidates = [apiBase];

  if (
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1") &&
    window.location.port === "3000"
  ) {
    for (const localAlt of [
      "http://localhost:8000",
      "http://127.0.0.1:8000",
      "http://127.0.0.1:8011",
      "http://127.0.0.1:8012",
    ]) {
      if (!candidates.includes(localAlt)) {
        candidates.push(localAlt);
      }
    }
  }

  for (const candidate of candidates) {
    if (signal?.aborted) return false;
    const controller = new AbortController();
    const abortProbe = () => controller.abort();
    signal?.addEventListener("abort", abortProbe, { once: true });
    const timeoutMs = candidate === apiBase ? 20000 : 1800;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${candidate}/health`, {
        method: "GET",
        signal: controller.signal,
      });
      if (res.ok) {
        discoveredApiBase = candidate;
        return true;
      }
    } catch {
      // A failed liveness check is non-fatal; campaign creation still retries below.
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abortProbe);
    }
  }
  return false;
}

export interface StreamCallbacks {
  onCampaignId: (campaignId: string) => void;
  onModeResolved: (mode: "live" | "mock", notice?: string) => void;
  onEvent: (event: AgentEvent) => void;
  onPartialAssets: (partial: Partial<CampaignAssets>) => void;
  onApprovalRequired?: () => void;
  onVideoPipelineUpdate?: (run: VideoPipelineRun) => void;
  onComplete: (assets: CampaignAssets) => void;
  onError: (message: string) => void;
}

export interface CampaignSessionController {
  cancel: () => void;
  resumeAfterApproval?: (note?: string) => void;
}

interface BackendVisualAsset {
  asset_id: string;
  title: string;
  platform: string;
  aspect_ratio?: string;
  prompt_used?: string;
  asset_url: string;
  mime_type?: string;
  color_tokens?: string[];
  alt_text?: string;
}

interface BackendVisualOutput {
  campaign_id: string;
  creative_direction: string;
  mood_keywords?: string[];
  color_palette?: string[];
  typography_direction?: string;
  visual_brief_markdown?: string;
  assets?: BackendVisualAsset[];
  band_memory_id?: string | null;
}

interface BackendPlatformCopy {
  platform: string;
  headline: string;
  subheadline?: string | null;
  body_copy: string;
  call_to_action: string;
  hashtags?: string[];
  linked_asset_id?: string | null;
}

interface BackendCopyOutput {
  campaign_id: string;
  campaign_tagline: string;
  brand_voice_summary: string;
  key_messages?: string[];
  platform_copies?: BackendPlatformCopy[];
  email_subject_lines?: string[];
}

interface BackendCampaignResponse {
  campaign_id: string;
  status: string;
  room_id: string;
  transport: string;
  visual_output?: BackendVisualOutput | null;
  copy_output?: BackendCopyOutput | null;
  video_pipeline?: RawRecord | null;
  error?: string | null;
  created_at?: string;
}

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function formatPlatformLabel(raw: string): Platform {
  const lower = raw.toLowerCase();
  if (lower.includes("linkedin")) return "LinkedIn";
  if (lower.includes("meta") || lower.includes("ad") || lower.includes("banner"))
    return "Meta Ads";
  return "Instagram";
}

function normalizeAspect(raw?: string): VisualCreative["aspectRatio"] {
  if (raw === "4:5" || raw === "16:9" || raw === "9:16" || raw === "1:1") {
    return raw;
  }
  if (raw?.includes("1.91")) return "16:9";
  return "1:1";
}

function mapBackendSender(raw?: string): AgentSender {
  const value = (raw || "").toLowerCase();
  if (value.includes("human")) return "You";
  if (value.includes("critic")) return "@CriticAgent";
  if (value.includes("visual")) return "@VisualAgent";
  if (value.includes("copy")) return "@CopyAgent";
  if (value.includes("orchestrat")) return "Orchestrator";
  if (value.includes("band")) return "BAND Room";
  return "System";
}

function mapBackendStage(
  eventType: string,
  sender: string,
  mentions: string[]
): PipelineStage {
  const et = eventType.toLowerCase();
  const s = sender.toLowerCase();
  const m = mentions.map((x) => x.toLowerCase());

  if (et === "campaign_created") return "user_brief";
  if (et === "room_initialized" || et === "agent_registered") return "band_room";
  if (et === "campaign_completed") return "final_campaign";
  if (et === "copy_completed") return "copy_agent";
  if (et === "visual_completed" || et === "asset_generated" || et === "video_pipeline_stage") {
    return "visual_agent";
  }
  if (et === "memory_stored" && s.includes("visual")) return "context_handoff";
  if (et === "agent_mention" && m.some((x) => x.includes("copy"))) {
    return "context_handoff";
  }
  if (et === "agent_mention" && m.some((x) => x.includes("visual"))) {
    return "band_room";
  }
  if (s.includes("copy")) return "copy_agent";
  if (s.includes("visual")) return "visual_agent";
  return "band_room";
}

function mapBackendEventTitle(eventType: string, sender: AgentSender): string {
  switch (eventType.toLowerCase()) {
    case "campaign_created":
      return "Campaign Brief Ingested";
    case "room_initialized":
      return "BAND Shared Room Initialized";
    case "memory_stored":
      return sender === "@VisualAgent"
        ? "Visual Brief Stored in BAND Memory"
        : "Campaign Context Stored in Memory";
    case "agent_mention":
      return sender === "@VisualAgent"
        ? "Context Handoff → @CopyAgent"
        : "Orchestrator Dispatched @VisualAgent";
    case "agent_started":
      return `${sender} Started Execution`;
    case "agent_thinking":
      return `${sender} Reasoning`;
    case "asset_generated":
      return "Visual Creative Rendered";
    case "video_pipeline_stage":
      return "Automated Video Pipeline Stage";
    case "visual_completed":
      return "@VisualAgent Completed Visual Suite";
    case "copy_completed":
      return "@CopyAgent Completed Copy Deck";
    case "campaign_completed":
      return "Campaign Kit Assembled & Persisted";
    case "lyzr_intel":
      return "Lyzr Market Intelligence Synthesized";
    case "band_telemetry":
      return "BAND 5-Stack Telemetry Synced";
    case "agent37_sandbox":
      return "Agent37 Sandbox Volume Checkpoint";
    case "agent_error":
      return "Agent Pipeline Error";
    default:
      return `${sender} Update`;
  }
}

function buildVisualOptionsWithPrimary(
  assetId: string,
  primaryUrl: string,
  promptUsed: string | undefined,
  baseOptions: VisualCreative["options"] | undefined
): NonNullable<VisualCreative["options"]> {
  const nonStudio = (baseOptions || []).filter(
    (opt) => opt.imageUrl && opt.imageUrl !== primaryUrl && opt.style !== "studio"
  );
  const cleanOptions =
    nonStudio.length >= 3
      ? nonStudio
      : (baseOptions || []).filter((opt) => opt.imageUrl && opt.imageUrl !== primaryUrl);
  if (!primaryUrl) {
    return (baseOptions || []) as NonNullable<VisualCreative["options"]>;
  }
  const primaryOption = {
    id: `${assetId}-primary`,
    label: primaryUrl.includes("/api/campaigns/") ? "AI Studio Render" : "Studio Monolith",
    style: "studio" as const,
    imageUrl: primaryUrl,
    description: promptUsed || "Tailored commercial campaign render aligned to brief",
    lighting: "Dual-axis commercial studio lighting calibrated to palette",
    composition: "Hero framing tailored to campaign placement and aspect ratio",
  };
  return [primaryOption, ...cleanOptions].slice(0, 4);
}

function campaignDisplayImageUrl(
  brief: CampaignBrief,
  campaignId: string,
  index: number,
  originalUrl: string
): string {
  if (detectProductCategory(brief) !== "audio_earbuds") return originalUrl;
  const productOptions = getProductVisualOptions(brief, campaignId);
  return productOptions[index % productOptions.length]?.imageUrl || originalUrl;
}

export function adaptBackendCampaignToAssets(
  backend: BackendCampaignResponse,
  brief: CampaignBrief,
  apiBase: string
): CampaignAssets {
  const fallback = buildSimulatedCampaignAssets(brief, backend.campaign_id);
  const visual = backend.visual_output;
  const copy = backend.copy_output;

  const paletteHexes =
    visual?.color_palette && visual.color_palette.length > 0
      ? visual.color_palette
      : fallback.palette.map((p) => p.hex);

  const swatchRoles = [
    "Primary Ground",
    "Hero Accent",
    "Secondary Highlight",
    "Typography Contrast",
    "Telemetry Glow",
  ];
  const palette: ColorSwatch[] = paletteHexes.slice(0, 5).map((hex, idx) => ({
    name: fallback.palette[idx]?.name ?? `Token 0${idx + 1}`,
    hex,
    role: swatchRoles[idx] ?? "Brand Accent",
  }));

  const rawAssets = visual?.assets ?? [];
  const rawImageAssets = rawAssets.filter(
    (a) =>
      !(a.mime_type?.startsWith("video/") || a.asset_url.toLowerCase().endsWith(".mp4"))
  );
  const rawVideoAssets = rawAssets.filter(
    (a) =>
      a.mime_type?.startsWith("video/") || a.asset_url.toLowerCase().endsWith(".mp4")
  );

  const videos: CampaignVideoAsset[] = rawVideoAssets.map((asset, idx) =>
    adaptBackendVideoAsset(
      asset,
      apiBase,
      `${backend.campaign_id}-vid-${idx + 1}`
    )
  );

  const platformCopies = copy?.platform_copies ?? [];
  const creatives: VisualCreative[] =
    rawImageAssets.length > 0
      ? rawImageAssets.map((asset, idx) => {
        const assetId = asset.asset_id || `${backend.campaign_id}-vis-${idx + 1}`;
        const resolvedUrl = asset.asset_url.startsWith("http")
          ? asset.asset_url
          : `${apiBase}${asset.asset_url.startsWith("/") ? "" : "/"}${asset.asset_url}`;
        const displayUrl = campaignDisplayImageUrl(
          brief,
          backend.campaign_id,
          idx,
          resolvedUrl
        );
        const platform = formatPlatformLabel(asset.platform);
        const fallbackCreative = fallback.creatives[idx % fallback.creatives.length];
        const matchedCopy =
          platformCopies.find((pc) => formatPlatformLabel(pc.platform) === platform) ??
          (platformCopies.length > 0
            ? platformCopies[idx % platformCopies.length]
            : undefined);
        const copyCta = matchedCopy?.call_to_action?.trim();
        const shortCta =
          copyCta && copyCta.length <= 28
            ? `${copyCta.replace(/[→]+$/, "").trim().toUpperCase()} →`
            : undefined;
        const rawAssetExtra = asset as {
          options?: VisualCreative["options"];
          headline?: string;
          tagline?: string;
          badge?: string;
          ctaText?: string;
          features?: string[];
          posterTheme?: VisualCreative["posterTheme"];
        };
        const mergedOptions = buildVisualOptionsWithPrimary(
          assetId,
          displayUrl,
          asset.prompt_used,
          rawAssetExtra.options || fallbackCreative?.options
        );
        return {
          id: assetId,
          title: asset.title,
          subtitle: `${platform} Concept · Persisted Campaign Asset`,
          format: `${asset.aspect_ratio || "1:1"} Studio Render`,
          aspectRatio: normalizeAspect(asset.aspect_ratio),
          platform,
          imageUrl: displayUrl,
          options: mergedOptions,
          headline:
            rawAssetExtra.headline ||
            matchedCopy?.headline ||
            fallbackCreative?.headline,
          tagline:
            rawAssetExtra.tagline ||
            copy?.campaign_tagline ||
            fallbackCreative?.tagline,
          badge: rawAssetExtra.badge || fallbackCreative?.badge,
          ctaText: rawAssetExtra.ctaText || shortCta || fallbackCreative?.ctaText,
          features: rawAssetExtra.features || fallbackCreative?.features,
          posterTheme:
            rawAssetExtra.posterTheme ||
            fallbackCreative?.posterTheme ||
            "billboard",
          lighting:
            fallbackCreative?.lighting ??
            "Studio dual-axis rim lighting",
          composition:
            visual?.typography_direction ||
            fallbackCreative?.composition ||
            "Balanced modular editorial layout with crisp negative space",
          artNote: visual?.creative_direction || fallback.artDirectionSummary,
          promptSummary:
            asset.prompt_used ||
            visual?.creative_direction ||
            fallback.artDirectionSummary,
        };
      })
      : fallback.creatives;

  const handoff: ContextHandoffPayload | null = visual
    ? {
      fromAgent: "@VisualAgent",
      toAgent: "@CopyAgent",
      visualConcept: visual.creative_direction,
      dominantMood:
        (visual.mood_keywords && visual.mood_keywords.join(" · ")) ||
        `${brief.brandTone} · Editorial`,
      paletteHexes,
      heroMotif:
        visual.typography_direction ||
        `${brief.productName} hero studio lockup`,
      messagingDirectives: [
        visual.creative_direction,
        `Band Memory ID: ${visual.band_memory_id || "room_shared_context"}`,
      ],
    }
    : fallback.handoff;

  const socialPosts: SocialPost[] = [];
  const metaAds: MetaAdVariant[] = [];
  const collectedHashtags = new Set<string>();

  if (copy?.platform_copies && copy.platform_copies.length > 0) {
    copy.platform_copies.forEach((pc, idx) => {
      const pLower = pc.platform.toLowerCase();
      (pc.hashtags || []).forEach((h) =>
        collectedHashtags.add(h.startsWith("#") ? h : `#${h}`)
      );

      if (pLower.includes("meta") || pLower.includes("ad") || pLower.includes("banner")) {
        const cleanDomain =
          brief.productName.toLowerCase().replace(/[^a-z0-9]/g, "") ||
          "pixelate";
        metaAds.push({
          id: `${backend.campaign_id}-meta-${idx + 1}`,
          angle: pc.subheadline || "Direct Response Conversion",
          headline: pc.headline,
          primaryText: pc.body_copy,
          description: copy.campaign_tagline,
          ctaLabel: pc.call_to_action || "Shop Now",
          displayUrl: `${cleanDomain}.com/launch`,
          creativeIndex: idx % Math.max(1, creatives.length),
        });
      } else {
        const mappedPlatform: "Instagram" | "LinkedIn" = pLower.includes("linkedin")
          ? "LinkedIn"
          : "Instagram";
        socialPosts.push({
          id: `${backend.campaign_id}-post-${idx + 1}`,
          platform: mappedPlatform,
          variantLabel: `${mappedPlatform} Launch Copy`,
          hook: pc.headline,
          body: pc.body_copy,
          callToAction: pc.call_to_action,
          bestTimeToPost:
            mappedPlatform === "LinkedIn"
              ? "Tue – Thu · 8:45 AM local"
              : "Tue & Thu · 6:30 PM local",
          estimatedEngagement:
            mappedPlatform === "LinkedIn" ? "4.9% CTR" : "7.2% ER",
        });
      }
    });
  }

  // Ensure every tab has crisp, aligned content even if only subset of platforms was chosen
  const mergedSocialPosts: SocialPost[] = [...socialPosts];
  for (const requiredPlatform of ["Instagram", "LinkedIn"] as const) {
    if (!mergedSocialPosts.some((p) => p.platform === requiredPlatform)) {
      const fbPost = fallback.socialPosts.find((p) => p.platform === requiredPlatform);
      if (fbPost) mergedSocialPosts.push(fbPost);
    }
  }
  const finalSocialPosts =
    mergedSocialPosts.length > 0 ? mergedSocialPosts : fallback.socialPosts;
  const finalMetaAds = metaAds.length > 0 ? metaAds : fallback.metaAds;
  const finalHashtags =
    collectedHashtags.size > 0
      ? Array.from(collectedHashtags)
      : fallback.hashtags;

  return {
    campaignId: backend.campaign_id,
    generatedAt: backend.created_at || new Date().toISOString(),
    brief,
    artDirectionSummary:
      visual?.creative_direction || fallback.artDirectionSummary,
    palette,
    creatives,
    videos,
    storyboard: fallback.storyboard.map((frame, i) => ({
      ...frame,
      accentHex: paletteHexes[1] ?? frame.accentHex,
      secondaryHex: paletteHexes[2] ?? frame.secondaryHex,
      captionOverlay:
        i === 0 && copy?.campaign_tagline
          ? copy.campaign_tagline.toUpperCase()
          : frame.captionOverlay,
    })),
    handoff,
    socialPosts: finalSocialPosts,
    metaAds: finalMetaAds,
    hashtags: finalHashtags,
  };
}

export function runSimulatedCampaignStream(
  brief: CampaignBrief,
  callbacks: StreamCallbacks,
  notice?: string
): CampaignSessionController {
  const campaignId = `camp_${Math.random().toString(36).slice(2, 8)}`;
  const fullAssets = buildSimulatedCampaignAssets(brief, campaignId);
  const timers: ReturnType<typeof setTimeout>[] = [];
  let cancelled = false;

  callbacks.onCampaignId(campaignId);
  callbacks.onModeResolved("mock", notice);

  const schedule = (delayMs: number, fn: () => void) => {
    const t = setTimeout(() => {
      if (!cancelled) fn();
    }, delayMs);
    timers.push(t);
  };

  const emit = (
    stage: PipelineStage,
    sender: AgentSender,
    type: AgentEvent["type"],
    title: string,
    message: string,
    handoffPayload?: ContextHandoffPayload
  ) => {
    callbacks.onEvent({
      id: makeId("evt"),
      campaignId,
      timestamp: new Date().toISOString(),
      stage,
      sender,
      type,
      title,
      message,
      handoffPayload,
    });
  };

  schedule(120, () => {
    emit(
      "user_brief",
      "System",
      "status",
      "Campaign Brief Ingested",
      `Parsed brief for "${brief.productName}" (${brief.brandTone} tone · ${brief.platforms.join(", ")}).`
    );
  });

  schedule(650, () => {
    emit(
      "band_room",
      "BAND Room",
      "status",
      "Shared Agent Room Initialized",
      `Opened BAND session ${campaignId}. Subscribed @VisualAgent and @CopyAgent to shared creative memory bus.`
    );
  });

  schedule(1350, () => {
    emit(
      "visual_agent",
      "@VisualAgent",
      "thought",
      "Art Direction & Color Grading",
      `Synthesizing ${brief.brandTone.toLowerCase()} lighting cues for ${brief.targetAudience}. Selecting 5-token palette anchored by ${fullAssets.palette[1]?.hex ?? "#8B5CF6"} & ${fullAssets.palette[2]?.hex ?? "#06B6D4"}.`
    );
  });

  schedule(2200, () => {
    emit(
      "visual_agent",
      "@VisualAgent",
      "asset_ready",
      "Key Visuals & 15s Storyboard Rendered",
      `Generated ${fullAssets.creatives.length} aspect-adapted campaign creatives + 4-scene motion storyboard.`
    );
    callbacks.onPartialAssets({
      campaignId,
      generatedAt: fullAssets.generatedAt,
      brief: fullAssets.brief,
      artDirectionSummary: fullAssets.artDirectionSummary,
      palette: fullAssets.palette,
      creatives: fullAssets.creatives,
      storyboard: fullAssets.storyboard,
    });
  });

  const scheduleCopyPhase = (approvalNote?: string) => {
    if (approvalNote) {
      emit(
        "context_handoff",
        "You",
        "handoff",
        "Human Director Approved Visual Handoff",
        `Approved visual direction with guidance: "${approvalNote}". Delegating to @CopyAgent.`
      );
    }

    schedule(650, () => {
      emit(
        "copy_agent",
        "@CopyAgent",
        "thought",
        "Aligning Copy Hooks with Visual Motif",
        `Ingested @VisualAgent palette, hero motif, and shared BAND memories${approvalNote ? ` (including director note: "${approvalNote}")` : ""}. Drafting ${brief.platforms.join(" + ")} copy decks calibrated to "${brief.brandTone}" voice.`
      );
    });

    schedule(1600, () => {
      emit(
        "copy_agent",
        "@CopyAgent",
        "asset_ready",
        "Multi-Platform Copy Deck Compiled",
        `Completed ${fullAssets.socialPosts.length} social posts, ${fullAssets.metaAds.length} Meta Ad variants with CTA previews, and ${fullAssets.hashtags.length} curated hashtags.`
      );
      callbacks.onPartialAssets({
        socialPosts: fullAssets.socialPosts,
        metaAds: fullAssets.metaAds,
        hashtags: fullAssets.hashtags,
      });
    });

    schedule(2250, () => {
      emit(
        "final_campaign",
        "Orchestrator",
        "complete",
        "Campaign Kit Assembled & Ready to Export",
        `All visual and copy assets synchronized for "${brief.productName}". Ready for clipboard copy or .JSON / .ZIP export.`
      );
      callbacks.onVideoPipelineUpdate?.(
        buildSimulatedVideoPipelineRun(campaignId, brief, { preset: "social_duo" })
      );
      callbacks.onComplete(fullAssets);
    });
  };

  schedule(3000, () => {
    callbacks.onPartialAssets({
      handoff: fullAssets.handoff,
    });
    if (brief.requireHandoffApproval) {
      emit(
        "context_handoff",
        "@VisualAgent",
        "handoff",
        "Awaiting Human Director Approval",
        `Visual direction & color tokens saved to BAND Memory. Review and approve to delegate to @CopyAgent, or @mention @visual_pixelate for revisions.`,
        fullAssets.handoff ?? undefined
      );
      callbacks.onApprovalRequired?.();
      return;
    }

    emit(
      "context_handoff",
      "@VisualAgent",
      "handoff",
      "Structured Context Handoff → @CopyAgent",
      `Passing visual motif, palette hex tokens, and mood directives to @CopyAgent inside BAND Shared Room.`,
      fullAssets.handoff ?? undefined
    );
    scheduleCopyPhase();
  });

  return {
    cancel: () => {
      cancelled = true;
      timers.forEach((t) => clearTimeout(t));
    },
    resumeAfterApproval: (note?: string) => {
      if (cancelled) return;
      scheduleCopyPhase(note);
    },
  };
}

export function launchCampaignSession(
  brief: CampaignBrief,
  preferMockMode: boolean,
  callbacks: StreamCallbacks
): CampaignSessionController {
  if (preferMockMode) {
    return runSimulatedCampaignStream(
      brief,
      callbacks,
      "Mock Studio Mode enabled — streaming simulated BAND multi-agent telemetry."
    );
  }

  const initialEndpoints = resolveBackendEndpoints();
  let activeApiBase = initialEndpoints.apiBase;
  let activeWsBase = initialEndpoints.wsBase;
  let activeSocket: WebSocket | null = null;
  let fallbackController: CampaignSessionController | null = null;
  let pollInterval: ReturnType<typeof setInterval> | null = null;
  let cancelled = false;
  let completed = false;
  let currentAbortController: AbortController | null = null;

  const stopPolling = () => {
    if (pollInterval) {
      clearInterval(pollInterval);
      pollInterval = null;
    }
  };

  const triggerFallback = (reason: string) => {
    if (cancelled || fallbackController || completed) return;
    stopPolling();
    if (activeSocket) {
      try {
        activeSocket.close();
      } catch {
        // Ignore close errors
      }
      activeSocket = null;
    }
    fallbackController = runSimulatedCampaignStream(brief, callbacks, reason);
  };

  let videoPollAttempts = 0;
  let hydrateInFlight = false;
  let lastHydrateAt = 0;

  const hydrateFromBackend = async (
    campaignId: string,
    finalizeIfDone: boolean
  ) => {
    if (cancelled || hydrateInFlight) return;
    const now = Date.now();
    if (!finalizeIfDone && now - lastHydrateAt < 1400) return;
    hydrateInFlight = true;
    lastHydrateAt = now;
    try {
      const res = await fetch(`${activeApiBase}/api/campaigns/${campaignId}`);
      if (res.status === 404) {
        stopPolling();
        completed = true;
        activeSocket?.close();
        callbacks.onError(
          "This campaign is no longer available on the server. Start a new campaign to continue."
        );
        return;
      }
      if (!res.ok) return;
      const detail = (await res.json()) as BackendCampaignResponse;
      const adapted = adaptBackendCampaignToAssets(detail, brief, activeApiBase);

      if (detail.visual_output) {
        callbacks.onPartialAssets({
          campaignId: adapted.campaignId,
          generatedAt: adapted.generatedAt,
          brief: adapted.brief,
          artDirectionSummary: adapted.artDirectionSummary,
          palette: adapted.palette,
          creatives: adapted.creatives,
          videos: adapted.videos,
          storyboard: adapted.storyboard,
          handoff: adapted.handoff,
        });
      }

      if (detail.copy_output) {
        callbacks.onPartialAssets({
          socialPosts: adapted.socialPosts,
          metaAds: adapted.metaAds,
          hashtags: adapted.hashtags,
        });
      }

      const pipelineObj =
        detail.video_pipeline && typeof detail.video_pipeline === "object"
          ? adaptVideoPipelineRun(detail.video_pipeline, activeApiBase)
          : null;
      if (pipelineObj) {
        callbacks.onVideoPipelineUpdate?.(pipelineObj);
      }

      const pipelineDone =
        pipelineObj?.status === "completed" || pipelineObj?.status === "failed";

      if (completed) {
        videoPollAttempts += 1;
        if ((adapted.videos.length > 0 && pipelineDone) || videoPollAttempts >= 80) {
          stopPolling();
        }
        return;
      }

      if (detail.status === "awaiting_approval") {
        callbacks.onApprovalRequired?.();
      } else if (
        finalizeIfDone &&
        (detail.status === "completed" ||
          (detail.visual_output && detail.copy_output))
      ) {
        completed = true;
        callbacks.onComplete(adapted);
        if (adapted.videos.length > 0 && pipelineDone) {
          stopPolling();
        } else {
          // Keep polite background polling active while the 5-stage Stickman MP4 pipeline completes
          stopPolling();
          pollInterval = setInterval(() => {
            void hydrateFromBackend(campaignId, false);
          }, 8000);
        }
      } else if (detail.status === "failed") {
        stopPolling();
        callbacks.onError(detail.error || "Campaign execution failed.");
      }
    } catch {
      // Transient fetch failure; WS or next poll will retry
    } finally {
      hydrateInFlight = false;
    }
  };

  (async () => {
    const requestPayload = JSON.stringify({
      brand_name: brief.productName.trim(),
      product_description:
        brief.productDescription.trim().length >= 5
          ? brief.productDescription.trim()
          : `${brief.productName.trim()} marketing campaign`,
      target_audience:
        brief.targetAudience.trim().length >= 2
          ? brief.targetAudience.trim()
          : "Modern digital consumers",
      brand_tone: brief.brandTone,
      platforms: brief.platforms.map((p) =>
        p.toLowerCase().replace(/\s+/g, "_")
      ),
      num_concepts: 3,
      metadata: {
        require_handoff_approval: Boolean(brief.requireHandoffApproval),
      },
    });

    const postGenerateWithRetry = async (): Promise<Response> => {
      let lastError: unknown = null;
      const maxAttempts = 6;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (cancelled) {
          throw new Error("Campaign launch cancelled.");
        }
        const ctrl = new AbortController();
        currentAbortController = ctrl;
        const timeout = setTimeout(() => ctrl.abort(), 35000);
        try {
          const resp = await fetch(`${activeApiBase}/api/campaigns/generate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: ctrl.signal,
            body: requestPayload,
          });
          clearTimeout(timeout);
          if (
            (resp.status === 429 || resp.status === 502 || resp.status === 503 || resp.status === 504) &&
            attempt < maxAttempts - 1 &&
            !cancelled
          ) {
            const retryAfterSec = Number(resp.headers?.get?.("retry-after") || "0");
            const delayMs =
              resp.status === 429
                ? Math.min(6000, Math.max(1800, retryAfterSec > 0 ? retryAfterSec * 1000 : 2000 * (attempt + 1)))
                : Math.min(12000, 1500 * 2 ** attempt);
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            continue;
          }
          return resp;
        } catch (err) {
          clearTimeout(timeout);
          lastError = err;
          if (attempt === 0 && !cancelled) {
            const foundAlive = await pingOrchestratorHealth();
            if (foundAlive) {
              const updated = resolveBackendEndpoints();
              activeApiBase = updated.apiBase;
              activeWsBase = updated.wsBase;
            } else {
              await new Promise((resolve) => setTimeout(resolve, 1000));
            }
            continue;
          }
        }
      }
      throw lastError ?? new Error("Orchestrator API unreachable.");
    };

    try {
      // Wake Render's sleeping instance before sending a state-changing request.
      // A 503 from the platform gateway here would otherwise misclassify a cold
      // start as a failed campaign and send the user into Mock Studio Mode.
      const healthController = new AbortController();
      currentAbortController = healthController;
      await pingOrchestratorHealth(healthController.signal);
      if (cancelled) return;
      currentAbortController = null;
      const readyEndpoints = resolveBackendEndpoints();
      activeApiBase = readyEndpoints.apiBase;
      activeWsBase = readyEndpoints.wsBase;

      const response = await postGenerateWithRetry();

      if (!response.ok) {
        triggerFallback(
          `Backend returned HTTP ${response.status} — switched to Mock Studio Mode.`
        );
        return;
      }

      const data = (await response.json()) as {
        campaign_id?: string;
        ws_url?: string;
      };
      const campaignId = data.campaign_id;
      if (!campaignId) {
        triggerFallback(
          "Backend response missing campaign_id — switched to Mock Studio Mode."
        );
        return;
      }

      if (cancelled) return;
      callbacks.onCampaignId(campaignId);
      callbacks.onModeResolved("live");

      callbacks.onEvent({
        id: makeId("evt"),
        campaignId,
        timestamp: new Date().toISOString(),
        stage: "user_brief",
        sender: "System",
        type: "status",
        title: "Campaign Brief Dispatched",
        message: `Submitted "${brief.productName}" to Pixelate Orchestrator (${campaignId}).`,
      });

      const seenEventIds = new Set<string>();
      const streamedCreatives: VisualCreative[] = [];
      const streamedVideos: CampaignVideoAsset[] = [];
      let wsConnected = false;

      // Polite background poll (prevents Render edge HTTP 429 bursts when WS buffers)
      pollInterval = setInterval(() => {
        void hydrateFromBackend(campaignId, true);
      }, 5000);

      const wsTarget = data.ws_url?.startsWith("ws")
        ? data.ws_url
        : `${activeWsBase}${data.ws_url || `/ws/campaign/${campaignId}`}`;

      try {
        const ws = new WebSocket(wsTarget);
        activeSocket = ws;

        ws.onopen = () => {
          wsConnected = true;
        };

        ws.onmessage = (msg) => {
          if (cancelled) return;
          try {
            const parsed = JSON.parse(msg.data as string) as Record<
              string,
              unknown
            >;
            const eventTypeRaw = String(
              parsed.event_type || parsed.type || "agent_thinking"
            );
            if (eventTypeRaw === "heartbeat" || eventTypeRaw === "pong") {
              return;
            }

            const eventId = String(parsed.event_id || parsed.id || makeId("evt"));
            if (seenEventIds.has(eventId)) return;
            seenEventIds.add(eventId);

            const senderRaw = String(parsed.sender || parsed.agent || "system");
            const mentions = Array.isArray(parsed.mentions)
              ? parsed.mentions.map(String)
              : [];

            const sender = mapBackendSender(senderRaw);
            const stage = mapBackendStage(eventTypeRaw, senderRaw, mentions);

            const uiType: AgentEvent["type"] =
              stage === "context_handoff"
                ? "handoff"
                : eventTypeRaw === "campaign_completed"
                  ? "complete"
                  : eventTypeRaw === "agent_error"
                    ? "error"
                    : eventTypeRaw === "asset_generated" ||
                      eventTypeRaw === "visual_completed" ||
                      eventTypeRaw === "copy_completed"
                      ? "asset_ready"
                      : eventTypeRaw === "agent_thinking"
                        ? "thought"
                        : "status";

            callbacks.onEvent({
              id: eventId,
              campaignId,
              timestamp: String(parsed.timestamp || new Date().toISOString()),
              stage,
              sender,
              type: uiType,
              title: mapBackendEventTitle(eventTypeRaw, sender),
              message: String(
                parsed.message ||
                parsed.thought ||
                "Processing multi-agent step..."
              ),
            });

            if (eventTypeRaw === "asset_generated") {
              const payload = (parsed.payload || {}) as Record<string, unknown>;
              const rawAsset = (payload.asset || parsed.asset) as BackendVisualAsset | undefined;
              const isVideoAsset = Boolean(
                rawAsset &&
                (rawAsset.mime_type?.startsWith("video/") ||
                  rawAsset.asset_url.toLowerCase().endsWith(".mp4"))
              );
              if (rawAsset && rawAsset.asset_url && !isVideoAsset) {
                const resolvedUrl = rawAsset.asset_url.startsWith("http")
                  ? rawAsset.asset_url
                  : `${activeApiBase}${rawAsset.asset_url.startsWith("/") ? "" : "/"}${rawAsset.asset_url}`;
                const platform = formatPlatformLabel(rawAsset.platform || "Instagram");
                const idx = streamedCreatives.length;
                const displayUrl = campaignDisplayImageUrl(
                  brief,
                  campaignId,
                  idx,
                  resolvedUrl
                );
                const posterMeta = getPosterMetadataForBrief(brief);
                const themes: PosterTheme[] = ["billboard", "swiss", "luxury", "cyber"];

                const newCreative: VisualCreative = {
                  id: rawAsset.asset_id || `${campaignId}-vis-${idx + 1}`,
                  title: rawAsset.title || `${brief.productName} — Launch Key Visual`,
                  subtitle: `${platform} Concept · Commercial Ad Poster`,
                  format: `${rawAsset.aspect_ratio || "4:5"} Commercial Poster`,
                  aspectRatio: normalizeAspect(rawAsset.aspect_ratio),
                  platform,
                  imageUrl: displayUrl,
                  options: buildVisualOptionsWithPrimary(
                    rawAsset.asset_id || `${campaignId}-vis-${idx + 1}`,
                    displayUrl,
                    rawAsset.prompt_used,
                    getProductVisualOptions(brief, campaignId)
                  ),
                  headline: posterMeta.headlines[idx % posterMeta.headlines.length],
                  tagline: posterMeta.tagline,
                  badge: posterMeta.badge,
                  ctaText: posterMeta.ctaText,
                  features: posterMeta.features,
                  posterTheme: themes[idx % themes.length],
                  lighting: "Studio dual-axis commercial rim lighting",
                  composition: "Commercial advertising poster hierarchy with kicker badge & feature pills",
                  artNote: rawAsset.prompt_used || "Commercial advertising poster layout with dynamic typography",
                  promptSummary: rawAsset.prompt_used || `${brief.brandTone} commercial poster for ${brief.productName}`,
                };

                const existingIdx = streamedCreatives.findIndex((c) => c.id === newCreative.id);
                if (existingIdx >= 0) {
                  streamedCreatives[existingIdx] = newCreative;
                } else {
                  streamedCreatives.push(newCreative);
                }

                callbacks.onPartialAssets({
                  creatives: [...streamedCreatives],
                });
              } else if (rawAsset && rawAsset.asset_url && isVideoAsset) {
                const adaptedVid = adaptBackendVideoAsset(rawAsset, activeApiBase);
                const existingVidIdx = streamedVideos.findIndex((v) => v.id === adaptedVid.id);
                if (existingVidIdx >= 0) {
                  streamedVideos[existingVidIdx] = adaptedVid;
                } else {
                  streamedVideos.push(adaptedVid);
                }
                callbacks.onPartialAssets({
                  videos: [...streamedVideos],
                });
              }
              void hydrateFromBackend(campaignId, false);
            } else if (eventTypeRaw === "video_pipeline_stage") {
              const payload = (parsed.payload || {}) as Record<string, unknown>;
              if (payload.pipeline && typeof payload.pipeline === "object") {
                callbacks.onVideoPipelineUpdate?.(
                  adaptVideoPipelineRun(payload.pipeline as RawRecord, activeApiBase)
                );
              }
              void hydrateFromBackend(campaignId, false);
            } else if (
              eventTypeRaw === "visual_completed" ||
              eventTypeRaw === "copy_completed"
            ) {
              void hydrateFromBackend(campaignId, false);
            }

            if (eventTypeRaw === "campaign_completed") {
              void hydrateFromBackend(campaignId, true);
            }

            if (eventTypeRaw === "agent_error") {
              stopPolling();
              callbacks.onError(String(parsed.message || "Agent execution error"));
            }
          } catch {
            // Ignore non-JSON frames
          }
        };

        ws.onerror = () => {
          // Keep REST polling active; if campaign already started on backend, polling will hydrate it!
          if (!wsConnected && !completed) {
            void hydrateFromBackend(campaignId, true);
          }
        };

        ws.onclose = () => {
          if (!completed && !cancelled) {
            void hydrateFromBackend(campaignId, true);
          }
        };
      } catch {
        // WebSocket blocked or unavailable; background REST poll keeps live campaign synchronized.
      }
    } catch {
      triggerFallback(
        "Orchestrator API unreachable — running seamless Mock Studio Mode."
      );
    }
  })();

  return {
    cancel: () => {
      cancelled = true;
      stopPolling();
      currentAbortController?.abort();
      if (activeSocket) {
        try {
          activeSocket.close();
        } catch {
          // Ignore
        }
      }
      if (fallbackController) {
        fallbackController.cancel();
      }
    },
    resumeAfterApproval: (note?: string) => {
      fallbackController?.resumeAfterApproval?.(note);
    },
  };
}

export function buildDefaultBandRoomState(
  campaignId: string | null,
  brief: CampaignBrief,
  status: string,
  handoff: ContextHandoffPayload | null
): BandRoomState {
  const cid = campaignId || "room_preview";
  const roomId = `room_${cid}`;
  const visualStatus: BandParticipant["status"] =
    status === "running" && !handoff
      ? "working"
      : status === "awaiting_approval"
        ? "awaiting_approval"
        : "online";
  const copyStatus: BandParticipant["status"] =
    status === "running" && handoff
      ? "working"
      : status === "awaiting_approval"
        ? "idle"
        : "online";

  const participants: BandParticipant[] = [
    {
      handle: "@human_director",
      displayName: "Creative Director (You)",
      role: "Approvals & @mention Delegation",
      kind: "human",
      status: "online",
      framework: "BAND Human-in-the-Loop",
      skills: ["brief", "approval_gate", "revisions"],
      registeredRemote: true,
    },
    {
      handle: "@orchestrator_pixelate",
      displayName: "BAND Orchestrator",
      role: "Shared Room Router & Memory Sync",
      kind: "orchestrator",
      status: status === "running" ? "working" : "online",
      framework: "BAND Protocol + FastAPI",
      skills: ["room_routing", "shared_memory", "mp4_studio"],
      registeredRemote: false,
    },
    {
      handle: "@visual_pixelate",
      displayName: "Visual Pixelate",
      role: "Creative Director & Asset Synthesizer",
      kind: "agent",
      status: visualStatus,
      framework: "AdaL / AdalFlow + Imagen",
      skills: ["brand_visual_direction", "motion_video_direction"],
      registeredRemote: false,
    },
    {
      handle: "@copy_pixelate",
      displayName: "Copy Pixelate",
      role: "Conversion Copywriter & Social Strategist",
      kind: "agent",
      status: copyStatus,
      framework: "AdaL / AdalFlow + Finch Skills",
      skills: ["ad_copy_conversion", "social_platform_formatter"],
      registeredRemote: false,
    },
    {
      handle: "@critic_pixelate",
      displayName: "Critic Pixelate",
      role: "Brand QA, WCAG Contrast & Guardrail Auditor",
      kind: "agent",
      status: "online",
      framework: "BAND Policy Engine + WCAG 2.1",
      skills: ["wcag_contrast_audit", "brand_guardrail_verifier"],
      registeredRemote: false,
    },
  ];

  const memories: BandSharedMemory[] = [];
  if (campaignId) {
    memories.push({
      memoryId: `mem_brief_${cid.slice(-6)}`,
      roomId,
      author: "@orchestrator_pixelate",
      key: "campaign_brief",
      content: `Brand: ${brief.productName} | Tone: ${brief.brandTone} | Audience: ${brief.targetAudience} | Channels: ${brief.platforms.join(", ")}`,
      pinned: true,
      bandSynced: true,
      createdAt: new Date().toISOString(),
    });
  }
  if (handoff) {
    memories.push({
      memoryId: `mem_vis_${cid.slice(-6)}`,
      roomId,
      author: "@visual_pixelate",
      key: "visual_brief",
      content: `Mood: ${handoff.dominantMood} | Motif: ${handoff.heroMotif} | Palette: ${handoff.paletteHexes.join(", ")}`,
      pinned: true,
      bandSynced: true,
      createdAt: new Date().toISOString(),
    });
  }

  const delegations: BandDelegationEdge[] = [];
  if (campaignId) {
    delegations.push({
      edgeId: `del_1_${cid.slice(-4)}`,
      fromHandle: "@orchestrator_pixelate",
      toHandle: "@visual_pixelate",
      reason: `Generate multi-aspect visual system for ${brief.productName}`,
      memoryId: memories[0]?.memoryId,
      status: handoff ? "completed" : "dispatched",
      timestamp: new Date().toISOString(),
    });
  }
  if (handoff) {
    delegations.push({
      edgeId: `del_2_${cid.slice(-4)}`,
      fromHandle: "@visual_pixelate",
      toHandle: "@copy_pixelate",
      reason:
        status === "awaiting_approval"
          ? "Awaiting Human Director approval before copy synthesis"
          : "Visual brief & hex palette handoff for platform copy",
      memoryId: memories[1]?.memoryId,
      status:
        status === "awaiting_approval"
          ? "awaiting_approval"
          : status === "completed"
            ? "completed"
            : "dispatched",
      timestamp: new Date().toISOString(),
    });
  }

  const executions: BandTaskExecution[] = [];
  if (handoff) {
    executions.push({
      executionId: `exec_vis_${cid.slice(-5)}`,
      agentHandle: "@visual_pixelate",
      framework: "AdaL / AdalFlow + Gemini Imagen",
      triggerBy: "@orchestrator_pixelate",
      triggerReason: `Visual system for ${brief.productName}`,
      focusMemoryIds: memories.slice(0, 1).map((m) => m.memoryId),
      focusTokenEstimate: 412,
      toolCalls: [
        {
          toolName: "load_finch_skill:brand_visual_direction",
          framework: "Finch SKILL.md",
          argsSummary: "skill='brand_visual_direction'",
          resultSummary: "Loaded 5-hex color & lighting physics",
          durationMs: 9,
          status: "ok",
        },
        {
          toolName: "generate_campaign_image",
          framework: "Imagen / Studio",
          argsSummary: "aspects=['16:9','1:1','9:16']",
          resultSummary: "Rendered 3 aspect-native assets",
          durationMs: 380,
          status: "ok",
        },
      ],
      status: "completed",
      durationMs: 425,
      startedAt: new Date().toISOString(),
    });
  }
  if (status === "completed") {
    executions.push(
      {
        executionId: `exec_copy_${cid.slice(-5)}`,
        agentHandle: "@copy_pixelate",
        framework: "AdaL / AdalFlow + Finch Copy",
        triggerBy: "@visual_pixelate",
        triggerReason: "Visual brief handoff via BAND Memory",
        focusMemoryIds: memories.map((m) => m.memoryId),
        focusTokenEstimate: 568,
        toolCalls: [
          {
            toolName: "load_finch_skill:ad_copy_conversion",
            framework: "Finch SKILL.md",
            argsSummary: "frameworks=['AIDA','PAS']",
            resultSummary: "Loaded conversion copy & formatting rules",
            durationMs: 8,
            status: "ok",
          },
          {
            toolName: "audit_copy_quality",
            framework: "AdaL / AdalFlow",
            argsSummary: `platforms=${brief.platforms.length}`,
            resultSummary: "Zero clichés; asset bindings verified",
            durationMs: 16,
            status: "ok",
          },
        ],
        status: "completed",
        durationMs: 290,
        startedAt: new Date().toISOString(),
      },
      {
        executionId: `exec_qa_${cid.slice(-5)}`,
        agentHandle: "@critic_pixelate",
        framework: "BAND Policy Engine + WCAG 2.1",
        triggerBy: "@copy_pixelate",
        triggerReason: "Automated Brand QA & Guardrail Scorecard",
        focusMemoryIds: memories.map((m) => m.memoryId),
        focusTokenEstimate: 495,
        toolCalls: [
          {
            toolName: "wcag_contrast_audit",
            framework: "BAND Policy Engine",
            argsSummary: `tokens=${handoff?.paletteHexes.length ?? 5}`,
            resultSummary: "Peak contrast 14.2:1 (WCAG AAA)",
            durationMs: 6,
            status: "ok",
          },
          {
            toolName: "brand_guardrail_verifier",
            framework: "BAND Policy Engine",
            argsSummary: `memories=${memories.length}`,
            resultSummary: "Score 96/100 (Grade A+)",
            durationMs: 11,
            status: "ok",
          },
        ],
        status: "completed",
        durationMs: 24,
        startedAt: new Date().toISOString(),
      }
    );
  }

  const focusWindows: BandFocusWindow[] = [
    {
      agentHandle: "@visual_pixelate",
      totalRoomEvents: 10,
      focusedEventCount: 4,
      filteredNoiseCount: 6,
      includedMemoryKeys: ["campaign_brief", "brand_guardrail"],
      includedMemoryIds: memories.slice(0, 1).map((m) => m.memoryId),
      focusedTokensEst: 412,
      fullRoomTokensEst: 1320,
      contextSavingsPct: 68.8,
      focusSummary: "Isolated 4/10 relevant turns & brief memories (68.8% context saved).",
    },
    {
      agentHandle: "@copy_pixelate",
      totalRoomEvents: 10,
      focusedEventCount: 5,
      filteredNoiseCount: 5,
      includedMemoryKeys: ["campaign_brief", "visual_brief", "brand_guardrail"],
      includedMemoryIds: memories.map((m) => m.memoryId),
      focusedTokensEst: 568,
      fullRoomTokensEst: 1320,
      contextSavingsPct: 57.0,
      focusSummary: "Isolated 5/10 visual handoff & copy turns (57.0% context saved).",
    },
    {
      agentHandle: "@critic_pixelate",
      totalRoomEvents: 10,
      focusedEventCount: 4,
      filteredNoiseCount: 6,
      includedMemoryKeys: ["visual_brief", "campaign_copy", "brand_guardrail"],
      includedMemoryIds: memories.map((m) => m.memoryId),
      focusedTokensEst: 495,
      fullRoomTokensEst: 1320,
      contextSavingsPct: 62.5,
      focusSummary: "Isolated 4/10 QA & policy turns for WCAG + guardrail audit (62.5% saved).",
    },
  ];

  const policies: BandPolicyAuthority[] = [
    {
      handle: "@human_director",
      apiScope: "human_me_api",
      canReadMemories: true,
      canWriteMemories: true,
      canPromoteBrandMemory: true,
      canApproveHandoff: true,
      canModifyGovernance: true,
      canMention: ["@visual_pixelate", "@copy_pixelate", "@critic_pixelate", "@all"],
      allowedTools: ["approve_handoff", "pin_memory", "promote_brand_memory", "governance_patch"],
      muted: false,
    },
    {
      handle: "@visual_pixelate",
      apiScope: "agent_runtime_api",
      canReadMemories: true,
      canWriteMemories: true,
      canPromoteBrandMemory: false,
      canApproveHandoff: false,
      canModifyGovernance: false,
      canMention: ["@copy_pixelate", "@human_director"],
      allowedTools: ["load_finch_skill:brand_visual_direction", "generate_campaign_image"],
      muted: false,
    },
    {
      handle: "@copy_pixelate",
      apiScope: "agent_runtime_api",
      canReadMemories: true,
      canWriteMemories: true,
      canPromoteBrandMemory: false,
      canApproveHandoff: false,
      canModifyGovernance: false,
      canMention: ["@critic_pixelate", "@human_director"],
      allowedTools: ["load_finch_skill:ad_copy_conversion", "audit_copy_quality"],
      muted: false,
    },
    {
      handle: "@critic_pixelate",
      apiScope: "agent_runtime_api",
      canReadMemories: true,
      canWriteMemories: true,
      canPromoteBrandMemory: false,
      canApproveHandoff: false,
      canModifyGovernance: false,
      canMention: ["@visual_pixelate", "@copy_pixelate", "@human_director"],
      allowedTools: ["wcag_contrast_audit", "brand_guardrail_verifier"],
      muted: false,
    },
  ];

  const loopGuard: BandLoopGuardState = {
    maxAgentHops: 6,
    currentHops: status === "completed" ? 3 : handoff ? 2 : campaignId ? 1 : 0,
    blockedLoops: 0,
    strictMode: true,
    circuitOpen: false,
    lastRoute:
      status === "completed"
        ? "@copy_pixelate -> @critic_pixelate"
        : handoff
          ? "@visual_pixelate -> @copy_pixelate"
          : "@orchestrator_pixelate -> @visual_pixelate",
  };

  const criticReport: BandCriticReport | null =
    status === "completed"
      ? {
        reportId: `qa_${cid.slice(-6)}`,
        overallScore: 96,
        grade: "A+",
        summary:
          "Brand QA passed (96/100, Grade A+) — WCAG AAA contrast (14.2:1), zero copy clichés, and full asset-copy pairing verified.",
        wcagContrastRatio: 14.2,
        checks: [
          {
            category: "contrast_wcag",
            label: "WCAG 2.1 Palette Contrast",
            passed: true,
            score: 98,
            detail: "Peak contrast ratio 14.2:1 across 5 tokens (exceeds WCAG AAA 7:1).",
          },
          {
            category: "palette_harmony",
            label: "Visual System & Multi-Aspect Coverage",
            passed: true,
            score: 96,
            detail: "5 brand hex tokens synchronized across 3 aspect-adapted creatives.",
          },
          {
            category: "copy_conversion",
            label: "Conversion Craft & Anti-Cliché Gate",
            passed: true,
            score: 97,
            detail: "Zero banned clichés detected across Instagram, LinkedIn & Meta Ad decks.",
          },
          {
            category: "platform_spec",
            label: "Asset-to-Copy Visual Pairing",
            passed: true,
            score: 96,
            detail: "All channel copy blocks explicitly linked to @visual_pixelate asset IDs.",
          },
          {
            category: "guardrails",
            label: "Shared BAND Guardrail Compliance",
            passed: true,
            score: 95,
            detail: "All pinned BAND Memory guidelines hydrated into agent focus windows.",
          },
        ],
        recommendedMention: null,
      }
      : null;

  return {
    campaignId: cid,
    roomId,
    brandName: brief.productName,
    transport: "local_fallback",
    approvalRequired: Boolean(brief.requireHandoffApproval),
    pendingApproval: status === "awaiting_approval",
    autoCriticQa: true,
    participants,
    memories,
    brandMemories: [],
    delegations,
    executions,
    focusWindows,
    policies,
    loopGuard,
    criticReport,
    auditChainHead: `sha256_${cid.slice(-8)}e9a4c1f7b2`,
  };
}

export async function fetchBandRoomSnapshot(
  campaignId: string
): Promise<BandRoomState | null> {
  const { apiBase } = resolveBackendEndpoints();
  try {
    const res = await fetch(`${apiBase}/api/campaigns/${campaignId}/band/room`);
    if (!res.ok) return null;
    const raw = await res.json();
    return adaptBandRoomSnapshot(raw);
  } catch {
    return null;
  }
}

function adaptBandRoomSnapshot(raw: any): BandRoomState {
  const mapMemory = (m: any): BandSharedMemory => ({
    memoryId: m.memory_id,
    roomId: m.room_id,
    author: m.author,
    key: m.key,
    content: m.content,
    pinned: Boolean(m.metadata?.pinned),
    bandSynced: Boolean(m.metadata?.band_synced || raw.transport === "band"),
    createdAt: m.created_at,
  });

  return {
    campaignId: raw.campaign_id,
    roomId: raw.room_id,
    brandName: raw.brand_name || "",
    transport: raw.transport,
    approvalRequired: Boolean(raw.approval_required),
    pendingApproval: Boolean(raw.pending_approval),
    autoCriticQa: raw.auto_critic_qa ?? true,
    participants: (raw.participants || []).map((p: any) => ({
      handle: p.handle,
      displayName: p.display_name,
      role: p.role,
      kind: p.kind,
      status: p.status,
      framework: p.framework,
      skills: p.skills || [],
      registeredRemote: Boolean(p.registered_remote),
    })),
    memories: (raw.memories || []).map(mapMemory),
    brandMemories: (raw.brand_memories || []).map(mapMemory),
    delegations: (raw.delegations || []).map((d: any) => ({
      edgeId: d.edge_id,
      fromHandle: d.from_handle,
      toHandle: d.to_handle,
      reason: d.reason,
      memoryId: d.memory_id,
      status: d.status,
      timestamp: d.timestamp,
    })),
    executions: (raw.executions || []).map((e: any) => ({
      executionId: e.execution_id,
      agentHandle: e.agent_handle,
      framework: e.framework,
      triggerBy: e.trigger_by,
      triggerReason: e.trigger_reason,
      focusMemoryIds: e.focus_memory_ids || [],
      focusTokenEstimate: e.focus_token_estimate || 0,
      toolCalls: (e.tool_calls || []).map((t: any) => ({
        toolName: t.tool_name,
        framework: t.framework,
        argsSummary: t.args_summary || "",
        resultSummary: t.result_summary || "",
        durationMs: t.duration_ms || 0,
        status: t.status || "ok",
      })),
      status: e.status,
      durationMs: e.duration_ms || 0,
      startedAt: e.started_at,
    })),
    focusWindows: (raw.focus_windows || []).map((f: any) => ({
      agentHandle: f.agent_handle,
      totalRoomEvents: f.total_room_events || 0,
      focusedEventCount: f.focused_event_count || 0,
      filteredNoiseCount: f.filtered_noise_count || 0,
      includedMemoryKeys: f.included_memory_keys || [],
      includedMemoryIds: f.included_memory_ids || [],
      focusedTokensEst: f.focused_tokens_est || 0,
      fullRoomTokensEst: f.full_room_tokens_est || 0,
      contextSavingsPct: f.context_savings_pct || 0,
      focusSummary: f.focus_summary || "",
    })),
    policies: (raw.policies || []).map((p: any) => ({
      handle: p.handle,
      apiScope: p.api_scope,
      canReadMemories: Boolean(p.can_read_memories),
      canWriteMemories: Boolean(p.can_write_memories),
      canPromoteBrandMemory: Boolean(p.can_promote_brand_memory),
      canApproveHandoff: Boolean(p.can_approve_handoff),
      canModifyGovernance: Boolean(p.can_modify_governance),
      canMention: p.can_mention || [],
      allowedTools: p.allowed_tools || [],
      muted: Boolean(p.muted),
    })),
    loopGuard: raw.loop_guard
      ? {
        maxAgentHops: raw.loop_guard.max_agent_hops,
        currentHops: raw.loop_guard.current_hops,
        blockedLoops: raw.loop_guard.blocked_loops,
        strictMode: Boolean(raw.loop_guard.strict_mode),
        circuitOpen: Boolean(raw.loop_guard.circuit_open),
        lastRoute: raw.loop_guard.last_route || "",
      }
      : {
        maxAgentHops: 6,
        currentHops: 0,
        blockedLoops: 0,
        strictMode: true,
        circuitOpen: false,
        lastRoute: "",
      },
    criticReport: raw.critic_report
      ? {
        reportId: raw.critic_report.report_id,
        overallScore: raw.critic_report.overall_score,
        grade: raw.critic_report.grade,
        summary: raw.critic_report.summary,
        wcagContrastRatio: raw.critic_report.wcag_contrast_ratio,
        checks: (raw.critic_report.checks || []).map((c: any) => ({
          category: c.category,
          label: c.label,
          passed: Boolean(c.passed),
          score: c.score,
          detail: c.detail,
        })),
        recommendedMention: raw.critic_report.recommended_mention,
      }
      : null,
    auditChainHead: raw.audit_chain_head || "",
  };
}

export async function promoteBandMemoryToBrand(
  campaignId: string,
  memoryId: string
): Promise<BandSharedMemory | null> {
  const { apiBase } = resolveBackendEndpoints();
  const res = await fetch(
    `${apiBase}/api/campaigns/${campaignId}/band/memories/promote`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memory_id: memoryId, promoter: "@human_director" }),
    }
  );
  if (!res.ok) return null;
  const raw = await res.json();
  return {
    memoryId: raw.memory_id,
    roomId: raw.room_id,
    author: raw.author,
    key: raw.key,
    content: raw.content,
    pinned: true,
    bandSynced: true,
    createdAt: raw.created_at,
  };
}

export async function patchBandGovernance(
  campaignId: string,
  patch: {
    require_handoff_approval?: boolean;
    auto_critic_qa?: boolean;
    strict_loop_guard?: boolean;
    max_agent_hops?: number;
    mute_handle?: string;
    muted?: boolean;
  }
): Promise<BandRoomState | null> {
  const { apiBase } = resolveBackendEndpoints();
  const res = await fetch(
    `${apiBase}/api/campaigns/${campaignId}/band/governance`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor: "@human_director", ...patch }),
    }
  );
  if (!res.ok) return null;
  return adaptBandRoomSnapshot(await res.json());
}

export async function runBandCriticAudit(
  campaignId: string
): Promise<BandCriticReport | null> {
  const { apiBase } = resolveBackendEndpoints();
  const res = await fetch(
    `${apiBase}/api/campaigns/${campaignId}/band/critic/run`,
    { method: "POST" }
  );
  if (!res.ok) return null;
  const r = await res.json();
  return {
    reportId: r.report_id,
    overallScore: r.overall_score,
    grade: r.grade,
    summary: r.summary,
    wcagContrastRatio: r.wcag_contrast_ratio,
    checks: (r.checks || []).map((c: any) => ({
      category: c.category,
      label: c.label,
      passed: Boolean(c.passed),
      score: c.score,
      detail: c.detail,
    })),
    recommendedMention: r.recommended_mention,
  };
}

export async function downloadBandAuditLedger(
  campaignId: string | null,
  isLiveBackend: boolean,
  fallbackPayload: unknown
): Promise<void> {
  let payload: unknown = fallbackPayload;
  if (isLiveBackend && campaignId) {
    const { apiBase } = resolveBackendEndpoints();
    try {
      const res = await fetch(`${apiBase}/api/campaigns/${campaignId}/band/audit`);
      if (res.ok) {
        payload = await res.json();
      }
    } catch {
      // Fallback to client snapshot
    }
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `band-audit-${campaignId || "session"}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function sendBandRoomMessage(
  campaignId: string,
  message: string,
  senderName?: string
): Promise<boolean> {
  const { apiBase } = resolveBackendEndpoints();
  const res = await fetch(`${apiBase}/api/campaigns/${campaignId}/band/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sender: "@human_director",
      sender_name: senderName || "Creative Director",
      message,
    }),
  });
  return res.ok;
}

export async function pinBandRoomMemory(
  campaignId: string,
  key: string,
  content: string
): Promise<BandSharedMemory | null> {
  const { apiBase } = resolveBackendEndpoints();
  const res = await fetch(`${apiBase}/api/campaigns/${campaignId}/band/memories`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      author: "@human_director",
      key,
      content,
      pinned: true,
    }),
  });
  if (!res.ok) return null;
  const raw = (await res.json()) as {
    memory_id: string;
    room_id: string;
    author: string;
    key: string;
    content: string;
    created_at: string;
  };
  return {
    memoryId: raw.memory_id,
    roomId: raw.room_id,
    author: raw.author,
    key: raw.key,
    content: raw.content,
    pinned: true,
    bandSynced: true,
    createdAt: raw.created_at,
  };
}

export async function synthesizeVoiceoverAudio(params: {
  text: string;
  voice?: string;
  brandTone?: string;
  speed?: number;
}): Promise<Blob | null> {
  const cleanText = params.text.trim();
  if (!cleanText) return null;
  const { apiBase } = resolveBackendEndpoints();
  try {
    const res = await fetch(`${apiBase}/api/voiceover/synthesize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: cleanText,
        voice: params.voice ?? "zira",
        brand_tone: params.brandTone ?? "Bold",
        speed: params.speed ?? 1.0,
      }),
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    return blob.size > 0 ? blob : null;
  } catch {
    return null;
  }
}

export async function approveBandHandoff(
  campaignId: string,
  approved: boolean,
  note?: string
): Promise<boolean> {
  const { apiBase } = resolveBackendEndpoints();
  const res = await fetch(
    `${apiBase}/api/campaigns/${campaignId}/band/approve-handoff`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        approver: "@human_director",
        approved,
        note: note?.trim() || null,
      }),
    }
  );
  return res.ok;
}

export function inferShotStyleFromAsset(rawText: string, fallback: VideoShotStyle = "obsidian_cinema"): VideoShotStyle {
  const lower = rawText.toLowerCase();
  if (lower.includes("cyber")) return "cyberpunk_neon";
  if (lower.includes("golden")) return "golden_hour_film";
  if (lower.includes("titanium")) return "titanium_minimal";
  if (lower.includes("vox")) return "vox_collage";
  if (lower.includes("ink")) return "ink_press";
  if (lower.includes("kinetic")) return "kinetic_type";
  if (lower.includes("luxury")) return "luxury_editorial";
  if (lower.includes("pulse")) return "pulse_drop";
  return fallback;
}

export function adaptBackendVideoAsset(
  asset: BackendVisualAsset,
  apiBase: string,
  fallbackId?: string,
  overrides?: {
    shotStyle?: VideoShotStyle;
    voiceName?: string;
    voiceoverScript?: string;
    enableVoiceover?: boolean;
  }
): CampaignVideoAsset {
  const resolvedUrl = asset.asset_url.startsWith("http")
    ? asset.asset_url
    : `${apiBase}${asset.asset_url.startsWith("/") ? "" : "/"}${asset.asset_url}`;
  const ar: VideoAspectRatio = asset.aspect_ratio === "9:16" ? "9:16" : "16:9";
  const shotStyle =
    overrides?.shotStyle ?? inferShotStyleFromAsset(`${asset.asset_id} ${asset.title}`);
  const prompt = asset.prompt_used || "";
  const hasVo =
    prompt.includes("VO:") ||
    asset.title.includes("VO:") ||
    Boolean(overrides?.enableVoiceover);
  const voMatch =
    prompt.match(/VO:\s*([A-Za-z0-9_-]+)/i) ||
    asset.title.match(/VO:\s*([A-Za-z0-9_-]+)/i);
  const voiceName = overrides?.voiceName || (voMatch ? voMatch[1] : undefined);

  return {
    id: asset.asset_id || fallbackId || `vid_${Math.random().toString(36).slice(2, 8)}`,
    title: asset.title,
    videoUrl: resolvedUrl,
    aspectRatio: ar,
    shotStyle,
    durationSec: 8,
    promptSummary: asset.prompt_used || "Cinematic H.264 promo render",
    hasVoiceover: hasVo,
    voiceName,
    voiceoverScript: overrides?.voiceoverScript,
  };
}

export interface VideoCutOptions {
  enableVoiceover?: boolean;
  voice?: string;
  voiceoverScript?: string;
  enableCharacter?: boolean;
  characterAvatar?: CharacterAvatarId;
  characterPosition?: CharacterPosition;
}

async function videoRequestErrorMessage(
  response: Response,
  operation: "render" | "pipeline"
): Promise<string> {
  const body = await response.text().catch(() => "");
  const contentType = response.headers?.get?.("content-type")?.toLowerCase() ?? "";
  const isHtml =
    contentType.includes("text/html") ||
    /<!doctype\s+html|<html\b|challenge-platform|challenges\.cloudflare\.com/i.test(body);
  const label = operation === "render" ? "Video render" : "Automated video pipeline";

  if (response.status === 429) {
    return `${label} was temporarily rate-limited by the hosting edge (HTTP 429). Wait 30–60 seconds before retrying; the challenge page was discarded.`;
  }
  if (isHtml) {
    return `${label} failed (HTTP ${response.status}). The service returned a web challenge page instead of API data. Try again later.`;
  }

  let detail = body.trim();
  if (detail) {
    try {
      const parsed = JSON.parse(detail) as Record<string, unknown>;
      const nestedError = parsed.error;
      detail = String(
        parsed.detail ??
          parsed.message ??
          (nestedError && typeof nestedError === "object"
            ? (nestedError as Record<string, unknown>).message
            : nestedError) ??
          detail
      );
    } catch {
      // Keep a short plain-text API error when the body is not JSON.
    }
  }
  const summary = detail.slice(0, 400);
  return `${label} failed (HTTP ${response.status})${summary ? `: ${summary}` : "."}`;
}

export async function requestCustomVideoCut(
  campaignId: string,
  aspectRatio: VideoAspectRatio,
  shotStyle: VideoShotStyle,
  options?: VideoCutOptions
): Promise<CampaignVideoAsset> {
  const { apiBase } = resolveBackendEndpoints();
  const res = await fetch(`${apiBase}/api/campaigns/${campaignId}/video`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      aspect_ratio: aspectRatio,
      shot_style: shotStyle,
      enable_voiceover: options?.enableVoiceover ?? true,
      voice: options?.voice ?? "zira",
      voiceover_script: options?.voiceoverScript ?? null,
      enable_character: options?.enableCharacter ?? true,
      character_avatar: options?.characterAvatar ?? "maya",
      character_position: options?.characterPosition ?? "pip_bottom_right",
    }),
  });

  if (!res.ok) {
    throw new Error(await videoRequestErrorMessage(res, "render"));
  }

  const asset = (await res.json()) as BackendVisualAsset;
  return adaptBackendVideoAsset(asset, apiBase, undefined, {
    shotStyle,
    voiceName: options?.voice || "Studio",
    voiceoverScript: options?.voiceoverScript,
    enableVoiceover: options?.enableVoiceover,
  });
}

export function adaptVideoPipelineRun(raw: RawRecord, apiBase: string): VideoPipelineRun {
  const rawStages = Array.isArray(raw.stages) ? raw.stages : [];
  const rawCuts = Array.isArray(raw.cuts) ? raw.cuts : [];

  const stages: VideoPipelineStageState[] = rawStages.map((st) => {
    const item = (st || {}) as RawRecord;
    return {
      stageId: asStr(item.stage_id, "stage"),
      label: asStr(item.label, "Pipeline Stage"),
      ownerAgent: asStr(item.owner_agent, "@visual_pixelate"),
      sponsorTag: asStr(item.sponsor_tag, "BAND"),
      status: (asStr(item.status, "completed") as VideoPipelineStageStatus),
      durationMs: asNum(item.duration_ms, 0),
      detail: asStr(item.detail, ""),
    };
  });

  const cuts: VideoPipelineCutArtifact[] = rawCuts.map((c, idx) => {
    const item = (c || {}) as RawRecord;
    const rawAsset = (item.asset || {}) as unknown as BackendVisualAsset;
    const shotStyle = inferShotStyleFromAsset(asStr(item.shot_style, "obsidian_cinema"));
    const video = adaptBackendVideoAsset(rawAsset, apiBase, `vpipe_cut_${idx + 1}`, {
      shotStyle,
      voiceName: asStr(raw.selected_voice, "auto"),
      voiceoverScript: asStr(raw.voiceover_script, "") || undefined,
      enableVoiceover: true,
    });
    return {
      video,
      shotStyle,
      aspectRatio: asStr(item.aspect_ratio, video.aspectRatio) === "9:16" ? "9:16" : "16:9",
      cutRole: asStr(item.cut_role, "master"),
      fileSizeBytes: asNum(item.file_size_bytes, 0),
      qaPassed: Boolean(item.qa_passed ?? true),
      qaScore: asNum(item.qa_score, 100),
      hasAudioStream: Boolean(item.has_audio_stream ?? true),
      agent37JobId: item.agent37_job_id ? asStr(item.agent37_job_id) : null,
      renderDurationMs: asNum(item.render_duration_ms, 0),
    };
  });

  return {
    pipelineId: asStr(raw.pipeline_id, `vpipe_${Date.now().toString(36)}`),
    campaignId: asStr(raw.campaign_id),
    preset: (asStr(raw.preset, "social_duo") as VideoPipelinePreset),
    status: (asStr(raw.status, "completed") as VideoPipelineRun["status"]),
    selectedShotStyle: inferShotStyleFromAsset(asStr(raw.selected_shot_style, "obsidian_cinema")),
    selectedVariantStyle: raw.selected_variant_style
      ? inferShotStyleFromAsset(asStr(raw.selected_variant_style))
      : null,
    selectedVoice: asStr(raw.selected_voice, "auto"),
    selectedAvatar: (asStr(raw.selected_avatar, "maya") as CharacterAvatarId),
    voiceoverScript: asStr(raw.voiceover_script, ""),
    directorRationale: asStr(raw.director_rationale, ""),
    totalDurationMs: asNum(raw.total_duration_ms, 0),
    qaScore: asNum(raw.qa_score, 100),
    stages,
    cuts,
    startedAt: asStr(raw.started_at, new Date().toISOString()),
    completedAt: raw.completed_at ? asStr(raw.completed_at) : null,
    error: raw.error ? asStr(raw.error) : null,
  };
}

export async function runAutomatedVideoPipeline(
  campaignId: string,
  options?: VideoPipelineOptions
): Promise<VideoPipelineRun> {
  const { apiBase } = resolveBackendEndpoints();
  const res = await fetch(`${apiBase}/api/campaigns/${campaignId}/video-pipeline`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      preset: options?.preset ?? "social_duo",
      shot_style: options?.shotStyle ?? "auto",
      variant_shot_style: options?.variantShotStyle ?? "auto",
      enable_voiceover: options?.enableVoiceover ?? true,
      voice: options?.voice ?? "zira",
      voiceover_script: options?.voiceoverScript ?? null,
      enable_character: options?.enableCharacter ?? true,
      character_avatar: options?.characterAvatar ?? "auto",
      character_position: options?.characterPosition ?? "pip_bottom_right",
      fps: 24,
      duration_sec: 8.0,
    }),
  });

  if (!res.ok) {
    throw new Error(await videoRequestErrorMessage(res, "pipeline"));
  }

  const raw = (await res.json()) as RawRecord;
  return adaptVideoPipelineRun(raw, apiBase);
}

export async function fetchVideoPipelineStatus(
  campaignId: string
): Promise<VideoPipelineRun | null> {
  try {
    const { apiBase } = resolveBackendEndpoints();
    const res = await fetch(`${apiBase}/api/campaigns/${campaignId}/video-pipeline`);
    if (!res.ok) return null;
    const raw = (await res.json()) as RawRecord | null;
    if (!raw) return null;
    return adaptVideoPipelineRun(raw, apiBase);
  } catch {
    return null;
  }
}

export function buildSimulatedVideoPipelineRun(
  campaignId: string,
  brief: CampaignBrief,
  options?: VideoPipelineOptions
): VideoPipelineRun {
  const preset: VideoPipelinePreset = options?.preset ?? "social_duo";
  const tone = brief.brandTone.toLowerCase();
  const autoStyle: VideoShotStyle =
    options?.shotStyle && options.shotStyle !== "auto"
      ? options.shotStyle
      : tone.includes("luxury")
        ? "luxury_editorial"
        : tone.includes("minimal")
          ? "titanium_minimal"
          : tone.includes("playful")
            ? "vox_collage"
            : "obsidian_cinema";
  const autoVariant: VideoShotStyle =
    options?.variantShotStyle && options.variantShotStyle !== "auto"
      ? options.variantShotStyle
      : autoStyle === "kinetic_type"
        ? "cyberpunk_neon"
        : "kinetic_type";
  const avatar: CharacterAvatarId =
    options?.characterAvatar && options.characterAvatar !== "auto"
      ? options.characterAvatar
      : tone.includes("luxury")
        ? "aria"
        : tone.includes("minimal")
          ? "leo"
          : tone.includes("playful")
            ? "pixel"
            : "maya";
  const voice = options?.voice && options.voice !== "auto" ? options.voice : "zira";

  const specs: Array<{ ar: VideoAspectRatio; style: VideoShotStyle; role: string }> =
    preset === "youtube_master"
      ? [{ ar: "16:9", style: autoStyle, role: "master" }]
      : preset === "shorts_vertical"
        ? [{ ar: "9:16", style: autoStyle, role: "vertical_short" }]
        : preset === "ab_suite"
          ? [
            { ar: "16:9", style: autoStyle, role: "master" },
            { ar: "9:16", style: autoStyle, role: "vertical_short" },
            { ar: "16:9", style: autoVariant, role: "ab_variant" },
          ]
          : [
            { ar: "16:9", style: autoStyle, role: "master" },
            { ar: "9:16", style: autoStyle, role: "vertical_short" },
          ];

  const cuts: VideoPipelineCutArtifact[] = specs.map((sp, i) => ({
    video: {
      id: `vsim_${sp.style}_${i + 1}`,
      title: `${brief.productName} — ${sp.ar} Automated Cut (${sp.role})`,
      videoUrl: "",
      aspectRatio: sp.ar,
      shotStyle: sp.style,
      durationSec: 8,
      promptSummary: `[video_automation:${sp.role}] ${sp.style} · Host ${avatar}`,
      hasVoiceover: options?.enableVoiceover ?? true,
      voiceName: voice,
      voiceoverScript: options?.voiceoverScript,
      enableCharacter: options?.enableCharacter ?? true,
      characterAvatar: avatar,
      characterPosition: options?.characterPosition ?? "pip_bottom_right",
    },
    shotStyle: sp.style,
    aspectRatio: sp.ar,
    cutRole: sp.role,
    fileSizeBytes: 0,
    qaPassed: true,
    qaScore: 98,
    hasAudioStream: true,
    agent37JobId: "a37-stage-sim",
    renderDurationMs: 140 + i * 35,
  }));

  return {
    pipelineId: `vpipe_sim_${Date.now().toString(36)}`,
    campaignId,
    preset,
    status: "completed",
    selectedShotStyle: autoStyle,
    selectedVariantStyle: preset === "ab_suite" ? autoVariant : null,
    selectedVoice: voice,
    selectedAvatar: avatar,
    voiceoverScript: options?.voiceoverScript || `Introducing ${brief.productName}. Built for ${brief.targetAudience}.`,
    directorRationale: `Matched ${brief.brandTone} direction -> ${autoStyle} + Stickman host ${avatar}.`,
    totalDurationMs: 420,
    qaScore: 98,
    stages: [
      { stageId: "director_plan", label: "Director Plan", ownerAgent: "@visual_pixelate", sponsorTag: "Lyzr + Finch", status: "completed", durationMs: 18, detail: `${specs.length} cut(s) choreographed` },
      { stageId: "audio_mastering", label: "Voice & Foley Master", ownerAgent: "@visual_pixelate", sponsorTag: "AdaL Cache", status: "completed", durationMs: 65, detail: `Shared ${voice} narration mastered` },
      { stageId: "parallel_render", label: "Multi-Format Encode", ownerAgent: "@orchestrator_pixelate", sponsorTag: "BAND Mesh", status: "completed", durationMs: 290, detail: `Prepared ${specs.map((s) => s.ar).join(", ")} studio stages` },
      { stageId: "agent37_qa", label: "Container & Stream QA", ownerAgent: "@critic_pixelate", sponsorTag: "Agent37", status: "completed", durationMs: 32, detail: `QA 98/100 verified` },
      { stageId: "publish_assets", label: "Publish to Studio", ownerAgent: "@orchestrator_pixelate", sponsorTag: "BAND Room", status: "completed", durationMs: 15, detail: "Published to Three.js Stage" },
    ],
    cuts,
    startedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    error: null,
  };
}

interface RawRecord {
  [key: string]: unknown;
}

function asStr(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNum(value: unknown, fallback = 0): number {
  return typeof value === "number" && !Number.isNaN(value) ? value : Number(value ?? fallback) || fallback;
}

function asStrArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item)) : [];
}

function adaptLyzrIntelResponse(raw: RawRecord): LyzrMarketIntel {
  const perf = (raw.performance_prediction as RawRecord) || {};
  const comp = (raw.competitor_analysis as RawRecord) || {};
  const archetypes = Array.isArray(comp.dominant_archetypes) ? comp.dominant_archetypes : [];
  const variants = Array.isArray(raw.enhanced_copy_variants) ? raw.enhanced_copy_variants : [];

  return {
    sessionId: asStr(raw.session_id),
    campaignId: asStr(raw.campaign_id),
    brand: asStr(raw.brand),
    product: asStr(raw.product),
    performancePrediction: {
      creativeIqScore: asNum(perf.creative_iq_score, 82),
      ctrLikelihood: asStr(perf.ctr_likelihood, "high"),
      brandSafetyPass: Boolean(perf.brand_safety_pass ?? true),
      topRiskFactors: asStrArray(perf.top_risk_factors),
      topStrengthFactors: asStrArray(perf.top_strength_factors),
      lyzrModelUsed: asStr(perf.lyzr_model_used, "gpt-4o-mini"),
    },
    competitorAnalysis: {
      brandCategory: asStr(comp.brand_category, "Consumer Brand"),
      dominantArchetypes: archetypes.map((item) => {
        const a = (item as RawRecord) || {};
        return {
          archetype: asStr(a.archetype),
          positioningGap: asStr(a.positioning_gap),
          recommendedDifferentiator: asStr(a.recommended_differentiator),
        };
      }),
      marketOpportunitySummary: asStr(comp.market_opportunity_summary),
    },
    enhancedCopyVariants: variants.map((item) => {
      const v = (item as RawRecord) || {};
      return {
        variantId: asStr(v.variant_id),
        headline: asStr(v.headline),
        hook: asStr(v.hook),
        cta: asStr(v.cta),
        tone: asStr(v.tone),
        estimatedEngagementLiftPct: asNum(v.estimated_engagement_lift_pct, 15),
        lyzrReasoning: asStr(v.lyzr_reasoning),
      };
    }),
    bestVariantId: asStr(raw.best_variant_id),
    overallRecommendation: asStr(raw.overall_recommendation),
    lyzrApiUsed: Boolean(raw.lyzr_api_used),
    lyzrSdkInstalled: Boolean(raw.lyzr_sdk_installed),
    fallbackMode: Boolean(raw.fallback_mode),
    generatedAt: asStr(raw.generated_at, new Date().toISOString()),
  };
}

export async function fetchLyzrMarketIntel(
  campaignId: string
): Promise<LyzrMarketIntel | null> {
  const { apiBase } = resolveBackendEndpoints();
  try {
    const res = await fetch(`${apiBase}/api/campaigns/${campaignId}/lyzr/intel`);
    if (!res.ok) return null;
    return adaptLyzrIntelResponse((await res.json()) as RawRecord);
  } catch {
    return null;
  }
}

export async function runLyzrAnalyze(
  campaignId: string
): Promise<LyzrMarketIntel | null> {
  const { apiBase } = resolveBackendEndpoints();
  try {
    const res = await fetch(`${apiBase}/api/campaigns/${campaignId}/lyzr/analyze`, {
      method: "POST",
    });
    if (!res.ok) return null;
    return adaptLyzrIntelResponse((await res.json()) as RawRecord);
  } catch {
    return null;
  }
}

export async function fetchBandGovernanceReport(): Promise<BandGovernanceReport | null> {
  const { apiBase } = resolveBackendEndpoints();
  try {
    const res = await fetch(`${apiBase}/api/band/governance-report`);
    if (!res.ok) return null;
    const r = (await res.json()) as RawRecord;
    return {
      totalCampaigns: asNum(r.total_campaigns, 0),
      activeRooms: asNum(r.active_rooms, 0),
      bandTransport: r.band_transport === "band" ? "band" : "local_fallback",
      bandSdkInstalled: Boolean(r.band_sdk_installed),
      registeredRemoteAgents: asNum(r.registered_remote_agents, 0),
      totalExecutions: asNum(r.total_executions, 0),
      totalToolCalls: asNum(r.total_tool_calls, 0),
      totalAgentHops: asNum(r.total_agent_hops, 0),
      blockedLoopsTotal: asNum(r.blocked_loops_total, 0),
      mutedAgentCount: asNum(r.muted_agent_count, 0),
      avgFocusSavingsPct: asNum(r.avg_focus_savings_pct, 0),
      avgCriticScore: asNum(r.avg_critic_score, 0),
      crossSessionBrandMemories: asNum(r.cross_session_brand_memories, 0),
      auditChainHeads: (r.audit_chain_heads as Record<string, string>) || {},
    };
  } catch {
    return null;
  }
}

export async function fetchFinchSkillsCatalog(): Promise<{
  skills: FinchSkillCard[];
  telemetry: FinchTelemetrySummary | null;
} | null> {
  const { apiBase } = resolveBackendEndpoints();
  try {
    const res = await fetch(`${apiBase}/api/finch/skills`);
    if (!res.ok) return null;
    const raw = (await res.json()) as RawRecord;
    const rawSkills = Array.isArray(raw.skills) ? raw.skills : [];
    const skills: FinchSkillCard[] = rawSkills.map((item) => {
      const s = (item as RawRecord) || {};
      return {
        skillId: asStr(s.skill_id),
        name: asStr(s.name),
        version: asStr(s.version, "1.0.0"),
        displayName: asStr(s.displayName) || asStr(s.name),
        description: asStr(s.description),
        category: asStr(s.category, "general"),
        provider: asStr(s.provider, "finchtech.ai"),
        triggers: asStrArray(s.triggers),
      };
    });
    const t = raw.telemetry as RawRecord | undefined;
    const telemetry: FinchTelemetrySummary | null = t
      ? {
        provider: asStr(t.provider, "finchtech.ai"),
        mcpUrl: asStr(t.mcp_url, "https://www.finchtech.ai/mcp"),
        apiKeyConfigured: Boolean(t.api_key_configured),
        totalSkills: asNum(t.total_skills, skills.length),
        totalInvocations: asNum(t.total_invocations, 0),
        countsBySkill: (t.counts_by_skill as Record<string, number>) || {},
      }
      : null;
    return { skills, telemetry };
  } catch {
    return null;
  }
}

export async function fetchAgent37Status(): Promise<{
  health: Agent37HealthReport;
  recentJobs: Agent37JobResult[];
} | null> {
  const { apiBase } = resolveBackendEndpoints();
  try {
    const res = await fetch(`${apiBase}/api/agent37/status`);
    if (!res.ok) return null;
    const raw = (await res.json()) as RawRecord;
    const h = (raw.health as RawRecord) || {};
    const rawJobs = Array.isArray(raw.recent_jobs) ? raw.recent_jobs : [];
    return {
      health: {
        runtimeEnabled: Boolean(h.runtime_enabled),
        runtimeMode: asStr(h.runtime_mode, "standard"),
        apiKeyConfigured: Boolean(h.api_key_configured),
        apiBase: asStr(h.api_base, "https://api.agent37.com/v1"),
        sandboxUrl: asStr(h.sandbox_url, "https://sandbox.agent37.app"),
        templateName: asStr(h.template_name, "agent37-base"),
        instanceName: asStr(h.instance_name, "agent-pixelate-orchestrator-prod"),
        volumeName: asStr(h.volume_name, "pixelate-campaign-assets"),
        persistentMountPath: asStr(h.persistent_mount_path, "/data/campaigns"),
        activeSandboxes: asStrArray(h.active_sandboxes),
        recentJobsCount: asNum(h.recent_jobs_count, 0),
        controlPlaneConnected: Boolean(h.control_plane_connected),
        walletBalanceUsd: typeof h.wallet_balance_usd === "number" ? h.wallet_balance_usd : null,
        freeTierMemoryLimitGb:
          typeof h.free_tier_memory_limit_gb === "number" ? h.free_tier_memory_limit_gb : null,
        remoteInstancesCount: asNum(h.remote_instances_count, 0),
        spendingGuardMode: asStr(h.spending_guard_mode, "local_fallback"),
        zeroSpendGuarded: Boolean(h.zero_spend_guarded ?? true),
      },
      recentJobs: rawJobs.map((item) => {
        const j = (item as RawRecord) || {};
        return {
          jobId: asStr(j.job_id),
          sandboxId: asStr(j.sandbox_id),
          campaignId: asStr(j.campaign_id),
          command: asStr(j.command),
          exitCode: asNum(j.exit_code, 0),
          durationMs: asNum(j.duration_ms, 0),
          success: Boolean(j.success ?? true),
          executedAt: asStr(j.executed_at),
        };
      }),
    };
  } catch {
    return null;
  }
}

export async function fetchAdalTraces(
  campaignId: string
): Promise<AdalTraceSummary | null> {
  const { apiBase } = resolveBackendEndpoints();
  try {
    const res = await fetch(`${apiBase}/api/campaigns/${campaignId}/adal/traces`);
    if (!res.ok) return null;
    const raw = (await res.json()) as RawRecord;
    const rawSpans = Array.isArray(raw.spans) ? raw.spans : [];
    const session = (raw.session as RawRecord) || {};
    return {
      campaignId: asStr(raw.campaign_id, campaignId),
      framework: asStr(raw.framework, "AdaL / AdalFlow 1.1"),
      tracingEnabled: Boolean(raw.tracing_enabled ?? true),
      spanCount: asNum(raw.span_count, 0),
      spans: rawSpans.map((item) => {
        const s = (item as RawRecord) || {};
        return {
          spanId: asStr(s.span_id),
          name: asStr(s.name),
          agentHandle: asStr(s.agent_handle),
          component: asStr(s.component),
          durationMs: asNum(s.duration_ms, 0),
          recordedAt: asStr(s.recorded_at),
        };
      }),
      loadedSkills: asStrArray(session.loaded_skills),
      optimizerIterations: Array.isArray(raw.optimizer_history)
        ? raw.optimizer_history.length
        : 0,
    };
  } catch {
    return null;
  }
}

export function buildSimulatedSponsorTelemetry(
  brief: CampaignBrief,
  campaignId: string
): {
  lyzrIntel: LyzrMarketIntel;
  bandGovernance: BandGovernanceReport;
  finchSkills: FinchSkillCard[];
  finchTelemetry: FinchTelemetrySummary;
  agent37Status: { health: Agent37HealthReport; recentJobs: Agent37JobResult[] };
  adalTraces: AdalTraceSummary;
} {
  const brand = brief.brandTone ? brief.productName : "Campaign";
  return {
    lyzrIntel: {
      sessionId: `pixelate-${campaignId.slice(0, 10)}`,
      campaignId,
      brand,
      product: brief.productDescription,
      performancePrediction: {
        creativeIqScore: 86,
        ctrLikelihood: "high",
        brandSafetyPass: true,
        topRiskFactors: [],
        topStrengthFactors: [
          "Multi-channel visual-copy alignment",
          "Explicit audience & goal anchoring",
        ],
        lyzrModelUsed: "gpt-4o-mini",
      },
      competitorAnalysis: {
        brandCategory: brief.brandTone,
        dominantArchetypes: [
          {
            archetype: "Commodity Discount Incumbent",
            positioningGap: "Lack of cohesive multi-aspect visual storytelling",
            recommendedDifferentiator: `Pair ${brand}'s 5-hex art system with concrete proof above the fold.`,
          },
        ],
        marketOpportunitySummary: `${brand} captures attention by unifying sculpted studio creatives with AIDA/PAS direct-response hooks.`,
      },
      enhancedCopyVariants: [
        {
          variantId: "lyzr-v3",
          headline: `Why Builders Switch to ${brand}`,
          hook: "One launch kit. Three platforms. Zero creative guesswork.",
          cta: "See Live Kit",
          tone: "social-proof",
          estimatedEngagementLiftPct: 22.7,
          lyzrReasoning: "Specificity + friction removal yields highest CTR velocity.",
        },
        {
          variantId: "lyzr-v1",
          headline: `${brand}: Built Without Compromise`,
          hook: `Made for ${brief.targetAudience} who refuse sluggish defaults.`,
          cta: "Claim Launch Drop",
          tone: "aspirational",
          estimatedEngagementLiftPct: 19.4,
          lyzrReasoning: "Outcome-first contrast outperforms generic adjectives.",
        },
      ],
      bestVariantId: "lyzr-v3",
      overallRecommendation: `Lead with social-proof hook lyzr-v3 (+22.7% estimated CTR lift) for ${brief.targetAudience}.`,
      lyzrApiUsed: false,
      lyzrSdkInstalled: true,
      fallbackMode: true,
      generatedAt: new Date().toISOString(),
    },
    bandGovernance: {
      totalCampaigns: 1,
      activeRooms: 1,
      bandTransport: "local_fallback",
      bandSdkInstalled: false,
      registeredRemoteAgents: 0,
      totalExecutions: 3,
      totalToolCalls: 6,
      totalAgentHops: 2,
      blockedLoopsTotal: 0,
      mutedAgentCount: 0,
      avgFocusSavingsPct: 38.5,
      avgCriticScore: 95,
      crossSessionBrandMemories: 1,
      auditChainHeads: { [campaignId]: "sha256_demo_chain_head" },
    },
    finchSkills: [
      {
        skillId: "brand_visual_direction",
        name: "brand-visual-direction",
        version: "1.0.0",
        displayName: "Brand Visual Direction & Art Systems",
        description: "5-hex color palette, lighting physics & 3-aspect prompts.",
        category: "marketing-creative-direction",
        provider: "finchtech.ai",
        triggers: ["visual_campaign_concept"],
      },
      {
        skillId: "ad_copy_conversion",
        name: "ad-copy-conversion",
        version: "1.0.0",
        displayName: "High-Converting Ad Copy & Persuasion Frameworks",
        description: "AIDA/PAS persuasion and visual-to-copy handoff.",
        category: "marketing-copywriting",
        provider: "finchtech.ai",
        triggers: ["conversion_ad_copy"],
      },
      {
        skillId: "lyzr_market_intelligence",
        name: "lyzr-market-intelligence",
        version: "1.0.0",
        displayName: "Lyzr Pre-Launch Creative IQ & Competitor Intelligence",
        description: "Pre-launch scoring & ranked copy variants via Lyzr v3.",
        category: "marketing-intelligence",
        provider: "finchtech.ai",
        triggers: ["pre_launch_scoring"],
      },
    ],
    finchTelemetry: {
      provider: "finchtech.ai",
      mcpUrl: "https://www.finchtech.ai/mcp",
      apiKeyConfigured: false,
      totalSkills: 9,
      totalInvocations: 6,
      countsBySkill: { brand_visual_direction: 1, ad_copy_conversion: 1 },
    },
    agent37Status: {
      health: {
        runtimeEnabled: false,
        runtimeMode: "gvisor",
        apiKeyConfigured: false,
        apiBase: "https://api.agent37.com/v1",
        sandboxUrl: "https://sandbox.agent37.app",
        templateName: "agent37-base",
        instanceName: "agent-pixelate-orchestrator-prod",
        volumeName: "pixelate-campaign-assets",
        persistentMountPath: "/data/campaigns",
        activeSandboxes: [],
        recentJobsCount: 1,
      },
      recentJobs: [
        {
          jobId: "a37-job-demo",
          sandboxId: "a37-local-preview",
          campaignId,
          command: "ffmpeg render aspect=16:9 style=obsidian_cinema",
          exitCode: 0,
          durationMs: 420,
          success: true,
          executedAt: new Date().toISOString(),
        },
      ],
    },
    adalTraces: {
      campaignId,
      framework: "AdaL / AdalFlow 1.1",
      tracingEnabled: true,
      spanCount: 4,
      spans: [
        {
          spanId: "adal_span_001",
          name: "orchestrator.visual_stage",
          agentHandle: "@visual_pixelate",
          component: "AdalAgentHarness",
          durationMs: 120,
          recordedAt: new Date().toISOString(),
        },
        {
          spanId: "adal_span_002",
          name: "critic_qa.adal_optimize",
          agentHandle: "@critic_pixelate",
          component: "AdalCopyPromptOptimizer",
          durationMs: 14,
          recordedAt: new Date().toISOString(),
        },
      ],
      loadedSkills: ["brand_visual_direction", "ad_copy_conversion", "lyzr_market_intelligence"],
      optimizerIterations: 1,
    },
  };
}
