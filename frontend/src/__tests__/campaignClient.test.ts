import { describe, it, expect, vi, afterEach } from "vitest";
import { buildSimulatedCampaignAssets, CUSTOM_STARTER_TEMPLATES, DEMO_PRESETS } from "@/data/presets";
import {
  adaptBackendCampaignToAssets,
  buildSimulatedSponsorTelemetry,
  launchCampaignSession,
  pingOrchestratorHealth,
} from "@/lib/campaignClient";

describe("campaignClient & Asset Builders", () => {
  it("builds comprehensive simulated campaign assets for all presets", () => {
    DEMO_PRESETS.forEach((preset) => {
      const assets = buildSimulatedCampaignAssets(preset.brief, "camp_test_sim");
      expect(assets.campaignId).toBe("camp_test_sim");
      expect(assets.brief.productName).toBe(preset.brief.productName);
      expect(assets.palette).toHaveLength(5);
      expect(assets.creatives.length).toBeGreaterThanOrEqual(1);
      expect(assets.socialPosts.length).toBeGreaterThanOrEqual(1);
      expect(assets.metaAds.length).toBeGreaterThanOrEqual(1);
      expect(assets.hashtags.length).toBeGreaterThanOrEqual(3);
      expect(assets.handoff).not.toBeNull();
      expect(assets.storyboard).toHaveLength(4);

      // Verify poster metadata presence
      assets.creatives.forEach((creative) => {
        expect(creative.headline).toBeDefined();
        expect(creative.badge).toBeDefined();
        expect(creative.tagline).toBeDefined();
        expect(creative.ctaText).toBeDefined();
        expect(creative.features?.length).toBeGreaterThanOrEqual(3);
        expect(creative.posterTheme).toBeDefined();
      });
    });
  });

  it("ensures each color swatch has a hex and role token", () => {
    const assets = buildSimulatedCampaignAssets(DEMO_PRESETS[0].brief, "camp_swatch");
    assets.palette.forEach((swatch) => {
      expect(swatch.hex).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(swatch.name).toBeDefined();
      expect(swatch.role).toBeDefined();
    });
  });

  it("builds complete 5-sponsor simulated telemetry (Lyzr, BAND, Finch, Agent37, AdaL)", () => {
    const sim = buildSimulatedSponsorTelemetry(DEMO_PRESETS[0].brief, "camp_sim_5");
    expect(sim.lyzrIntel.performancePrediction.creativeIqScore).toBeGreaterThan(0);
    expect(sim.lyzrIntel.enhancedCopyVariants.length).toBeGreaterThanOrEqual(2);
    expect(sim.bandGovernance.avgFocusSavingsPct).toBeGreaterThan(0);
    expect(sim.finchTelemetry.totalSkills).toBeGreaterThanOrEqual(9);
    expect(sim.agent37Status.health.persistentMountPath).toBe("/data/campaigns");
    expect(sim.adalTraces.spanCount).toBeGreaterThanOrEqual(2);
  });

  it("keeps backend AI image first and binds copy_output headlines/taglines onto AetherFlow AI posters", () => {
    const aetherBrief = CUSTOM_STARTER_TEMPLATES.find((t) => t.id === "starter-saas")!.brief;
    const adapted = adaptBackendCampaignToAssets(
      {
        campaign_id: "camp_aether_01",
        status: "completed",
        created_at: "2026-12-02T03:00:00Z",
        visual_output: {
          creative_direction: "Dark-mode telemetry interface framed for platform architects.",
          mood_keywords: ["Bold", "Autonomous"],
          color_palette: ["#09090B", "#8B5CF6", "#06B6D4", "#272736", "#F8FAFC"],
          typography_direction: "Geometric Display",
          assets: [
            {
              asset_id: "asset_1_abc",
              title: "AetherFlow AI — Hero Launch Spotlight",
              platform: "linkedin",
              aspect_ratio: "16:9",
              asset_url: "/api/campaigns/camp_aether_01/assets/asset_1_linkedin.png",
              mime_type: "image/png",
              prompt_used: "Autonomous AI DevTools dashboard",
            },
          ],
        },
        copy_output: {
          campaign_tagline: "12-Second PR Reviews Without Drift.",
          brand_voice_summary: "Crisp engineering authority",
          key_messages: ["Automated PR reviews"],
          platform_copies: [
            {
              platform: "linkedin",
              headline: "Ship 12-Second Agentic PR Reviews",
              subheadline: "Zero-drift repo docs",
              body_copy: "AetherFlow AI automates PR reviews and WCAG verification.",
              call_to_action: "Deploy Workflow",
              hashtags: ["#AetherFlowAI"],
            },
          ],
        },
      },
      aetherBrief,
      "http://127.0.0.1:8011"
    );

    expect(adapted.creatives).toHaveLength(1);
    const hero = adapted.creatives[0];
    expect(hero.imageUrl).toBe(
      "http://127.0.0.1:8011/api/campaigns/camp_aether_01/assets/asset_1_linkedin.png"
    );
    expect(hero.options?.[0].imageUrl).toBe(hero.imageUrl);
    expect(hero.options?.[0].label).toBe("AI Studio Render");
    expect(hero.headline).toBe("Ship 12-Second Agentic PR Reviews");
    expect(hero.tagline).toBe("12-Second PR Reviews Without Drift.");
    expect(hero.ctaText).toBe("DEPLOY WORKFLOW →");
    expect(hero.headline).not.toContain("SILENCE THE CITY");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("pings orchestrator health and recovers from transient 503 + blocked WebSocket without falling back to Mock Mode", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ status: "ok" }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        json: async () => ({ detail: "warming up" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 202,
        json: async () => ({
          campaign_id: "camp_retry_ok",
          ws_url: "/ws/campaign/camp_retry_ok",
        }),
      });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("WebSocket", function BlockedWs() {
      throw new Error("WebSocket blocked by proxy");
    });

    const healthy = await pingOrchestratorHealth();
    expect(healthy).toBe(true);

    const aetherBrief = CUSTOM_STARTER_TEMPLATES.find((t) => t.id === "starter-saas")!.brief;
    const modes: Array<{ mode: string; notice?: string }> = [];
    const ids: string[] = [];

    const controller = launchCampaignSession(aetherBrief, false, {
      onCampaignId: (id) => ids.push(id),
      onModeResolved: (mode, notice) => modes.push({ mode, notice }),
      onEvent: () => {},
      onPartialAssets: () => {},
      onComplete: () => {},
      onError: () => {},
    });

    await new Promise((r) => setTimeout(r, 1500));
    controller.cancel();

    expect(ids).toEqual(["camp_retry_ok"]);
    expect(modes[0]).toEqual({ mode: "live", notice: undefined });
  });
});
