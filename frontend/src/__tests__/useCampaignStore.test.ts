import { describe, it, expect, beforeEach } from "vitest";
import { useCampaignStore } from "@/store/useCampaignStore";
import { DEMO_PRESETS } from "@/data/presets";
import { AgentEvent } from "@/types/campaign";

describe("useCampaignStore (Zustand Global State)", () => {
  beforeEach(() => {
    useCampaignStore.getState().resetSession();
  });

  it("initializes with default demo preset brief and idle status", () => {
    const state = useCampaignStore.getState();
    expect(state.status).toBe("idle");
    expect(state.brief.productName).toBe(DEMO_PRESETS[0].brief.productName);
    expect(state.activePosterTheme).toBe("billboard");
    expect(state.showPosterOverlay).toBe(true);
  });

  it("updates brief correctly via object or updater function", () => {
    const { setBrief } = useCampaignStore.getState();

    setBrief({
      ...DEMO_PRESETS[0].brief,
      productName: "Aether Pods Ultra",
    });

    expect(useCampaignStore.getState().brief.productName).toBe("Aether Pods Ultra");

    setBrief((prev) => ({
      ...prev,
      brandTone: "Luxury",
    }));

    expect(useCampaignStore.getState().brief.brandTone).toBe("Luxury");
  });

  it("accumulates telemetry events and updates currentStage", () => {
    const { addEvent } = useCampaignStore.getState();

    const mockEvent: AgentEvent = {
      id: "evt_101",
      campaignId: "camp_test_1",
      timestamp: new Date().toISOString(),
      stage: "visual_agent",
      sender: "@VisualAgent",
      type: "asset_ready",
      title: "Visual Creative Rendered",
      message: "Generated studio visual concept 1/3",
    };

    addEvent(mockEvent);

    const state = useCampaignStore.getState();
    expect(state.events).toHaveLength(1);
    expect(state.events[0].id).toBe("evt_101");
    expect(state.currentStage).toBe("visual_agent");
  });

  it("manages poster customizer theme and headline states", () => {
    const { setActivePosterTheme, setSelectedHeadlineIndex, setCustomHeadline } =
      useCampaignStore.getState();

    setActivePosterTheme("cyber");
    expect(useCampaignStore.getState().activePosterTheme).toBe("cyber");

    setSelectedHeadlineIndex(2);
    expect(useCampaignStore.getState().selectedHeadlineIndex).toBe(2);

    setCustomHeadline("NEXT-GEN CYBER ACOUSTICS");
    expect(useCampaignStore.getState().customHeadline).toBe(
      "NEXT-GEN CYBER ACOUSTICS"
    );
  });

  it("manages 5-sponsor intelligence state (Lyzr, BAND, Finch, Agent37, AdaL) and resets cleanly", () => {
    const {
      setLyzrIntel,
      setBandGovernanceReport,
      setFinchCatalog,
      setAgent37Status,
      setAdalTraces,
      setVideoPipelineRun,
      setIsRunningVideoPipeline,
      resetSession,
    } = useCampaignStore.getState();

    setLyzrIntel({
      sessionId: "sess_1",
      campaignId: "camp_1",
      brand: "NovaBrew",
      product: "Cold Brew",
      performancePrediction: {
        creativeIqScore: 88,
        ctrLikelihood: "high",
        brandSafetyPass: true,
        topRiskFactors: [],
        topStrengthFactors: ["Strong CTA"],
        lyzrModelUsed: "gpt-4o-mini",
      },
      competitorAnalysis: {
        brandCategory: "Beverage",
        dominantArchetypes: [],
        marketOpportunitySummary: "Strong visual hook",
      },
      enhancedCopyVariants: [],
      bestVariantId: "lyzr-v1",
      overallRecommendation: "Lead with v1",
      lyzrApiUsed: false,
      lyzrSdkInstalled: true,
      fallbackMode: true,
      generatedAt: new Date().toISOString(),
    });
    setBandGovernanceReport({
      totalCampaigns: 2,
      activeRooms: 2,
      bandTransport: "local_fallback",
      bandSdkInstalled: false,
      registeredRemoteAgents: 0,
      totalExecutions: 6,
      totalToolCalls: 12,
      totalAgentHops: 4,
      blockedLoopsTotal: 0,
      mutedAgentCount: 0,
      avgFocusSavingsPct: 41.2,
      avgCriticScore: 94,
      crossSessionBrandMemories: 2,
      auditChainHeads: { camp_1: "hash_1" },
    });
    setFinchCatalog(
      [
        {
          skillId: "brand_visual_direction",
          name: "brand-visual-direction",
          version: "1.0.0",
          displayName: "Brand Visual Direction",
          description: "5-hex palette",
          category: "creative",
          provider: "finchtech.ai",
          triggers: ["visual"],
        },
      ],
      {
        provider: "finchtech.ai",
        mcpUrl: "https://www.finchtech.ai/mcp",
        apiKeyConfigured: false,
        totalSkills: 9,
        totalInvocations: 4,
        countsBySkill: { brand_visual_direction: 2 },
      }
    );
    setAgent37Status({
      health: {
        runtimeEnabled: true,
        runtimeMode: "gvisor",
        apiKeyConfigured: true,
        apiBase: "https://api.agent37.com/v1",
        sandboxUrl: "https://sandbox.agent37.app",
        templateName: "agent37-base",
        instanceName: "prod",
        volumeName: "pixelate-campaign-assets",
        persistentMountPath: "/data/campaigns",
        activeSandboxes: ["sb_1"],
        recentJobsCount: 1,
      },
      recentJobs: [],
    });
    setAdalTraces({
      campaignId: "camp_1",
      framework: "AdaL / AdalFlow 1.1",
      tracingEnabled: true,
      spanCount: 3,
      spans: [],
      loadedSkills: ["brand_visual_direction"],
      optimizerIterations: 1,
    });
    setIsRunningVideoPipeline(true);
    setVideoPipelineRun({
      pipelineId: "vpipe_test_1",
      campaignId: "camp_1",
      preset: "social_duo",
      status: "completed",
      selectedShotStyle: "obsidian_cinema",
      selectedVariantStyle: null,
      selectedVoice: "david",
      selectedAvatar: "maya",
      voiceoverScript: "Launch script",
      directorRationale: "Matched bold product tone.",
      totalDurationMs: 420,
      qaScore: 99,
      stages: [],
      cuts: [],
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      error: null,
    });

    const state = useCampaignStore.getState();
    expect(state.lyzrIntel?.performancePrediction.creativeIqScore).toBe(88);
    expect(state.bandGovernanceReport?.avgFocusSavingsPct).toBe(41.2);
    expect(state.finchSkills).toHaveLength(1);
    expect(state.agent37Status?.health.runtimeMode).toBe("gvisor");
    expect(state.adalTraces?.spanCount).toBe(3);
    expect(state.videoPipelineRun?.pipelineId).toBe("vpipe_test_1");
    expect(state.isRunningVideoPipeline).toBe(true);

    resetSession();
    expect(useCampaignStore.getState().lyzrIntel).toBeNull();
    expect(useCampaignStore.getState().bandGovernanceReport).toBeNull();
    expect(useCampaignStore.getState().adalTraces).toBeNull();
    expect(useCampaignStore.getState().videoPipelineRun).toBeNull();
    expect(useCampaignStore.getState().isRunningVideoPipeline).toBe(false);
    expect(useCampaignStore.getState().videoPipelineRun).toBeNull();
    expect(useCampaignStore.getState().isRunningVideoPipeline).toBe(false);
  });

  it("tracks automated video pipeline run and resets cleanly", () => {
    const { setVideoPipelineRun, setIsRunningVideoPipeline, resetSession } =
      useCampaignStore.getState();

    setIsRunningVideoPipeline(true);
    setVideoPipelineRun({
      pipelineId: "vpipe_store_1",
      campaignId: "camp_1",
      preset: "social_duo",
      status: "completed",
      selectedShotStyle: "obsidian_cinema",
      selectedVariantStyle: null,
      selectedVoice: "david",
      selectedAvatar: "maya",
      voiceoverScript: "Store test",
      directorRationale: "Matched bold tone",
      totalDurationMs: 2100,
      qaScore: 100,
      stages: [],
      cuts: [],
      startedAt: new Date().toISOString(),
    });

    expect(useCampaignStore.getState().isRunningVideoPipeline).toBe(true);
    expect(useCampaignStore.getState().videoPipelineRun?.qaScore).toBe(100);

    resetSession();
    expect(useCampaignStore.getState().videoPipelineRun).toBeNull();
    expect(useCampaignStore.getState().isRunningVideoPipeline).toBe(false);
  });

  it("tracks publish targets, receipts, and approval preferences in the shared store", () => {
    const state = useCampaignStore.getState();
    state.togglePublishTarget("linkedin", true);
    state.togglePublishTarget("meta_ads_paused", true);
    state.setAutoPublishAfterApprove(true);
    state.setPublishApprovalConfirmed(true);
    state.setMetaAdsConfig({ metaDailyBudget: 35, metaObjective: "leads", metaCta: "SIGN_UP" });
    state.setPublishReceipts([{
      channel: "meta_ads_paused",
      mode: "sandbox_dry_run",
      status: "sandbox_simulated",
      externalId: "sandbox_123",
      campaignId: null,
      adsetId: null,
      adId: null,
      externalUrl: null,
      detail: "No external request was sent.",
    }]);

    expect(useCampaignStore.getState().publishTargets).toEqual(["linkedin", "meta_ads_paused"]);
    expect(useCampaignStore.getState().publishReceipts[0].externalId).toBe("sandbox_123");
    expect(useCampaignStore.getState().metaObjective).toBe("leads");
    expect(useCampaignStore.getState().autoPublishAfterApprove).toBe(true);

    useCampaignStore.getState().resetSession();
    expect(useCampaignStore.getState().publishTargets).toEqual([]);
    expect(useCampaignStore.getState().publishReceipts).toEqual([]);
    expect(useCampaignStore.getState().publishApprovalConfirmed).toBe(false);
    expect(useCampaignStore.getState().autoPublishAfterApprove).toBe(false);
  });
});
