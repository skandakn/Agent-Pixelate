/**
 * Agent Pixelate — Centralized Campaign & Telemetry Store (Zustand)
 *
 * Provides reactive global state for multi-agent campaign orchestration,
 * real-time BAND room telemetry, and commercial ad poster customizer controls.
 */

import { create } from "zustand";
import {
  AdalTraceSummary,
  Agent37HealthReport,
  Agent37JobResult,
  AgentEvent,
  BandGovernanceReport,
  CampaignAssets,
  CampaignBrief,
  FinchSkillCard,
  FinchTelemetrySummary,
  IntegrationStatus,
  LyzrMarketIntel,
  MetaAdsObjective,
  PipelineStage,
  PosterTheme,
  PublishReceipt,
  PublishTarget,
  VideoPipelineRun,
} from "@/types/campaign";
import { DEMO_PRESETS } from "@/data/presets";

export type CampaignExecutionStatus =
  | "idle"
  | "running"
  | "awaiting_approval"
  | "completed"
  | "error";

export interface CampaignStoreState {
  // --- Brief & Specification ---
  brief: CampaignBrief;
  status: CampaignExecutionStatus;
  campaignId: string | null;
  mode: "live" | "mock";
  modeNotice: string | null;

  // --- Real-time Agent Telemetry & BAND Feed ---
  events: AgentEvent[];
  currentStage: PipelineStage;

  // --- Campaign Assets & Creatives ---
  partialAssets: Partial<CampaignAssets>;
  finalAssets: CampaignAssets | null;

  // --- 5-Sponsor Platform Intelligence State (BAND, AdaL, Finch, Lyzr, Agent37) ---
  lyzrIntel: LyzrMarketIntel | null;
  bandGovernanceReport: BandGovernanceReport | null;
  finchSkills: FinchSkillCard[];
  finchTelemetry: FinchTelemetrySummary | null;
  agent37Status: { health: Agent37HealthReport; recentJobs: Agent37JobResult[] } | null;
  adalTraces: AdalTraceSummary | null;

  // --- Automated Video Pipeline State ---
  videoPipelineRun: VideoPipelineRun | null;
  isRunningVideoPipeline: boolean;

  // --- Publishing & external integration state ---
  integrationStatus: IntegrationStatus | null;
  publishTargets: PublishTarget[];
  isPublishing: boolean;
  publishError: string | null;
  publishReceipts: PublishReceipt[];
  publishApprovalConfirmed: boolean;
  autoPublishAfterApprove: boolean;
  metaDailyBudget: number;
  metaCopyVariantIndex: number;
  metaObjective: MetaAdsObjective;
  metaCta: string;
  metaAdAccountId: string;
  metaPageId: string;
  metaDestinationUrl: string;
  metaCountryCode: string;
  metaPixelId: string;
  youtubeChannelId: string;

  // --- Commercial Ad Poster Customizer State ---
  selectedCreativeIndex: number;
  selectedStyleIndex: number;
  activePosterTheme: PosterTheme;
  selectedHeadlineIndex: number;
  customHeadline: string | null;
  showPosterOverlay: boolean;
  previewAspect: "4:5" | "1:1" | "16:9" | "9:16";

  // --- Actions ---
  // Accept either direct values or React-style updater callbacks to avoid stale closure bugs
  // during async WebSocket streams and rapid interactive poster customization.
  setBrief: (brief: CampaignBrief | ((prev: CampaignBrief) => CampaignBrief)) => void;
  setStatus: (status: CampaignExecutionStatus) => void;
  setCampaignId: (id: string | null) => void;
  setMode: (mode: "live" | "mock", notice?: string | null) => void;
  addEvent: (event: AgentEvent) => void;
  setEvents: (events: AgentEvent[]) => void;
  setCurrentStage: (stage: PipelineStage) => void;
  setPartialAssets: (partial: Partial<CampaignAssets> | ((prev: Partial<CampaignAssets>) => Partial<CampaignAssets>)) => void;
  setFinalAssets: (assets: CampaignAssets | null) => void;
  setLyzrIntel: (intel: LyzrMarketIntel | null) => void;
  setBandGovernanceReport: (report: BandGovernanceReport | null) => void;
  setFinchCatalog: (skills: FinchSkillCard[], telemetry: FinchTelemetrySummary | null) => void;
  setAgent37Status: (status: { health: Agent37HealthReport; recentJobs: Agent37JobResult[] } | null) => void;
  setAdalTraces: (traces: AdalTraceSummary | null) => void;
  setVideoPipelineRun: (run: VideoPipelineRun | null) => void;
  setIsRunningVideoPipeline: (running: boolean) => void;
  setIntegrationStatus: (status: IntegrationStatus | null) => void;
  togglePublishTarget: (target: PublishTarget, selected: boolean) => void;
  setPublishing: (loading: boolean, error?: string | null) => void;
  setPublishReceipts: (receipts: PublishReceipt[]) => void;
  setPublishApprovalConfirmed: (confirmed: boolean) => void;
  setAutoPublishAfterApprove: (enabled: boolean) => void;
  setMetaAdsConfig: (config: Partial<Pick<CampaignStoreState,
    "metaDailyBudget" | "metaCopyVariantIndex" | "metaObjective" | "metaCta" | "metaAdAccountId" |
    "metaPageId" | "metaDestinationUrl" | "metaCountryCode" | "metaPixelId"
  >>) => void;
  setYoutubeChannelId: (channelId: string) => void;
  setSelectedCreativeIndex: (idx: number) => void;
  setSelectedStyleIndex: (idx: number) => void;
  setActivePosterTheme: (theme: PosterTheme) => void;
  setSelectedHeadlineIndex: (idx: number) => void;
  setCustomHeadline: (headline: string | null) => void;
  setShowPosterOverlay: (show: boolean | ((prev: boolean) => boolean)) => void;
  setPreviewAspect: (aspect: "4:5" | "1:1" | "16:9" | "9:16") => void;
  resetSession: () => void;
}

const INITIAL_BRIEF: CampaignBrief = DEMO_PRESETS[0].brief;

export const useCampaignStore = create<CampaignStoreState>((set) => ({
  // State
  brief: INITIAL_BRIEF,
  status: "idle",
  campaignId: null,
  mode: "live",
  modeNotice: null,
  events: [],
  currentStage: "user_brief",
  partialAssets: {},
  finalAssets: null,
  lyzrIntel: null,
  bandGovernanceReport: null,
  finchSkills: [],
  finchTelemetry: null,
  agent37Status: null,
  adalTraces: null,
  videoPipelineRun: null,
  isRunningVideoPipeline: false,
  integrationStatus: null,
  publishTargets: [],
  isPublishing: false,
  publishError: null,
  publishReceipts: [],
  publishApprovalConfirmed: false,
  autoPublishAfterApprove: false,
  metaDailyBudget: 20,
  metaCopyVariantIndex: 0,
  metaObjective: "traffic",
  metaCta: "LEARN_MORE",
  metaAdAccountId: "",
  metaPageId: "",
  metaDestinationUrl: "",
  metaCountryCode: "",
  metaPixelId: "",
  youtubeChannelId: "",
  selectedCreativeIndex: 0,
  selectedStyleIndex: 0,
  activePosterTheme: "billboard",
  selectedHeadlineIndex: 0,
  customHeadline: null,
  showPosterOverlay: true,
  previewAspect: "4:5",

  // Actions
  setBrief: (updater) =>
    set((state) => ({
      brief: typeof updater === "function" ? updater(state.brief) : updater,
    })),

  setStatus: (status) => set({ status }),

  setCampaignId: (campaignId) => set({ campaignId }),

  setMode: (mode, notice = null) => set({ mode, modeNotice: notice }),

  // Append live WebSocket events while keeping stage progress synchronized with backend transitions.
  addEvent: (event) =>
    set((state) => ({
      events: [...state.events, event],
      currentStage: event.stage,
    })),

  setEvents: (events) => set({ events }),

  setCurrentStage: (currentStage) => set({ currentStage }),

  // Merge incremental asset slices (creatives before copy) so UI cards stream in progressively.
  setPartialAssets: (updater) =>
    set((state) => ({
      partialAssets:
        typeof updater === "function" ? updater(state.partialAssets) : updater,
    })),

  setFinalAssets: (finalAssets) => set({ finalAssets }),

  setLyzrIntel: (lyzrIntel) => set({ lyzrIntel }),

  setBandGovernanceReport: (bandGovernanceReport) => set({ bandGovernanceReport }),

  setFinchCatalog: (finchSkills, finchTelemetry) => set({ finchSkills, finchTelemetry }),

  setAgent37Status: (agent37Status) => set({ agent37Status }),

  setAdalTraces: (adalTraces) => set({ adalTraces }),

  setVideoPipelineRun: (videoPipelineRun) => set({ videoPipelineRun }),

  setIsRunningVideoPipeline: (isRunningVideoPipeline) => set({ isRunningVideoPipeline }),

  setIntegrationStatus: (integrationStatus) => set({ integrationStatus }),

  togglePublishTarget: (target, selected) =>
    set((state) => ({
      publishTargets: selected
        ? state.publishTargets.includes(target)
          ? state.publishTargets
          : [...state.publishTargets, target]
        : state.publishTargets.filter((item) => item !== target),
      publishError: null,
    })),

  setPublishing: (isPublishing, publishError = null) => set({ isPublishing, publishError }),

  setPublishReceipts: (publishReceipts) => set({ publishReceipts, publishError: null }),

  setPublishApprovalConfirmed: (publishApprovalConfirmed) => set({ publishApprovalConfirmed }),

  setAutoPublishAfterApprove: (autoPublishAfterApprove) => set({ autoPublishAfterApprove }),

  setMetaAdsConfig: (config) => set(config),
  setYoutubeChannelId: (youtubeChannelId) => set({ youtubeChannelId }),

  setSelectedCreativeIndex: (selectedCreativeIndex) =>
    set({ selectedCreativeIndex, selectedStyleIndex: 0 }),

  setSelectedStyleIndex: (selectedStyleIndex) => set({ selectedStyleIndex }),

  setActivePosterTheme: (activePosterTheme) => set({ activePosterTheme }),

  setSelectedHeadlineIndex: (selectedHeadlineIndex) =>
    set({ selectedHeadlineIndex, customHeadline: null }),

  setCustomHeadline: (customHeadline) => set({ customHeadline }),

  setShowPosterOverlay: (updater) =>
    set((state) => ({
      showPosterOverlay:
        typeof updater === "function"
          ? updater(state.showPosterOverlay)
          : updater,
    })),

  setPreviewAspect: (previewAspect) => set({ previewAspect }),

  resetSession: () =>
    set({
      status: "idle",
      campaignId: null,
      events: [],
      currentStage: "user_brief",
      partialAssets: {},
      finalAssets: null,
      lyzrIntel: null,
      bandGovernanceReport: null,
      adalTraces: null,
      videoPipelineRun: null,
      isRunningVideoPipeline: false,
      publishTargets: [],
      isPublishing: false,
      publishError: null,
      publishReceipts: [],
      publishApprovalConfirmed: false,
      autoPublishAfterApprove: false,
      metaDailyBudget: 20,
      metaCopyVariantIndex: 0,
      metaObjective: "traffic",
      metaCta: "LEARN_MORE",
      metaAdAccountId: "",
      metaPageId: "",
      metaDestinationUrl: "",
      metaCountryCode: "",
      metaPixelId: "",
      youtubeChannelId: "",
      selectedCreativeIndex: 0,
      selectedStyleIndex: 0,
      selectedHeadlineIndex: 0,
      customHeadline: null,
      modeNotice: null,
    }),
}));
