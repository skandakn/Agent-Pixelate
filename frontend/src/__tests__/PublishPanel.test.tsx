import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PublishPanel } from "@/components/PublishPanel";
import { buildSimulatedCampaignAssets, DEMO_PRESETS } from "@/data/presets";
import { useCampaignStore } from "@/store/useCampaignStore";
import { IntegrationStatus } from "@/types/campaign";

const sandboxStatus: IntegrationStatus = {
  providers: {
    linkedin: { provider: "linkedin", configured: false, connected: false, mode: "sandbox_dry_run", accountId: null, accountLabel: null, maskedToken: null, scopes: [], detail: "OAuth is not configured." },
    meta_instagram: { provider: "meta_instagram", configured: false, connected: false, mode: "sandbox_dry_run", accountId: null, accountLabel: null, maskedToken: null, scopes: [], detail: "OAuth is not configured." },
    meta_ads: { provider: "meta_ads", configured: false, connected: false, mode: "sandbox_dry_run", accountId: null, accountLabel: null, maskedToken: null, scopes: [], detail: "OAuth is not configured." },
    youtube: { provider: "youtube", configured: false, connected: false, mode: "sandbox_dry_run", accountId: null, accountLabel: null, maskedToken: null, scopes: [], detail: "OAuth is not configured." },
  },
  accounts: {},
};

vi.mock("@/lib/campaignClient", () => ({
  fetchIntegrationStatus: vi.fn(async () => sandboxStatus),
  fetchIntegrationAuthUrl: vi.fn(async () => ({
    provider: "linkedin", configured: false, authorization_url: null,
    mode: "sandbox_dry_run", detail: "OAuth is not configured.",
  })),
  getIntegrationAuthorizeUrl: vi.fn((provider: string) => `http://localhost:8000/api/integrations/${provider}/authorize`),
}));

describe("PublishPanel", () => {
  beforeEach(() => {
    useCampaignStore.getState().resetSession();
    useCampaignStore.getState().setIntegrationStatus(null);
  });

  it("shows sandbox readiness and paused Meta ad settings", async () => {
    useCampaignStore.getState().togglePublishTarget("meta_ads_paused", true);
    useCampaignStore.getState().setPublishReceipts([
      {
        channel: "linkedin",
        mode: "sandbox_dry_run",
        status: "sandbox_simulated",
        externalId: "sandbox_123",
        campaignId: null,
        adsetId: null,
        adId: null,
        externalUrl: null,
        detail: "No external request was sent.",
      },
      {
        channel: "meta_ads_paused",
        mode: "live",
        status: "paused_draft",
        externalId: "ad-123",
        campaignId: "campaign-123",
        adsetId: "adset-123",
        adId: "ad-123",
        externalUrl: "https://adsmanager.facebook.com/example",
        detail: "Created with PAUSED status.",
      },
    ]);
    render(
      <PublishPanel
        campaignId="camp_panel_test"
        assets={buildSimulatedCampaignAssets(DEMO_PRESETS[0].brief, "camp_panel_test")}
        approved={false}
        onPublish={vi.fn()}
      />
    );

    expect((await screen.findAllByText("Sandbox")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Meta Ads review draft")).toBeInTheDocument();
    expect(screen.getByText(/created with/)).toHaveTextContent("PAUSED");
    expect(screen.getByLabelText(/Daily budget/)).toHaveValue(20);
    expect(screen.getByLabelText("Objective")).toHaveValue("traffic");
    expect(screen.getByLabelText("Call to action")).toHaveValue("LEARN_MORE");
    expect(screen.getByRole("button", { name: /Push PAUSED Draft to Meta Ads/ })).toBeEnabled();
    expect(screen.getByRole("heading", { name: "Delivery receipts" })).toBeInTheDocument();
    expect(screen.getByText("sandbox_123")).toBeInTheDocument();
    expect(screen.getByText(/Sandbox mode/)).toBeInTheDocument();
    expect((screen.getAllByText("PAUSED")).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Campaign ID:").parentElement).toHaveTextContent("campaign-123");
  });

  it("requires explicit drawer approval for live publishing and renders receipts", async () => {
    const liveStatus: IntegrationStatus = {
      ...sandboxStatus,
      providers: {
        ...sandboxStatus.providers,
        linkedin: {
          ...sandboxStatus.providers.linkedin,
          configured: true,
          connected: true,
          mode: "live",
          accountLabel: "Pixelate Member",
        },
      },
    };
    const { fetchIntegrationStatus } = await import("@/lib/campaignClient");
    vi.mocked(fetchIntegrationStatus).mockResolvedValueOnce(liveStatus);
    useCampaignStore.getState().togglePublishTarget("linkedin", true);
    const onPublish = vi.fn();
    render(
      <PublishPanel
        campaignId="camp_panel_live"
        assets={buildSimulatedCampaignAssets(DEMO_PRESETS[0].brief, "camp_panel_live")}
        approved={false}
        onPublish={onPublish}
      />
    );

    const publishButton = await screen.findByRole("button", { name: "Publish Now" });
    expect(publishButton).toBeDisabled();
    fireEvent.click(screen.getByLabelText("I approve these campaign assets for publishing"));
    expect(publishButton).toBeEnabled();
    fireEvent.click(publishButton);
    await waitFor(() => expect(onPublish).toHaveBeenCalledWith(true));
  });
});

