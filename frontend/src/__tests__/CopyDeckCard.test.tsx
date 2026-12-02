import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CopyDeckCard } from "@/components/CopyDeckCard";
import { buildSimulatedCampaignAssets, DEMO_PRESETS } from "@/data/presets";

beforeEach(() => {
  Object.defineProperty(navigator, "clipboard", {
    value: {
      writeText: vi.fn().mockResolvedValue(undefined),
    },
    configurable: true,
  });
});

describe("CopyDeckCard", () => {
  it("switches across Instagram, LinkedIn, and Meta Ads tabs and copies full deck", async () => {
    const assets = buildSimulatedCampaignAssets(DEMO_PRESETS[0].brief, "camp_copy_test");

    render(
      <CopyDeckCard
        assets={assets}
        socialPosts={assets.socialPosts}
        metaAds={assets.metaAds}
        hashtags={assets.hashtags}
        creatives={assets.creatives}
        selectedPlatforms={DEMO_PRESETS[0].brief.platforms}
        isLoading={false}
        onExportJson={vi.fn()}
        onExportZip={vi.fn()}
        isExportingZip={false}
      />
    );

    expect(screen.getByRole("heading", { name: "Copy Deck" })).toBeInTheDocument();
    const instagramHook = assets.socialPosts.find((p) => p.platform === "Instagram")?.hook;
    if (instagramHook) {
      expect(screen.getByText(instagramHook)).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole("button", { name: "LinkedIn" }));
    const linkedinHook = assets.socialPosts.find((p) => p.platform === "LinkedIn")?.hook;
    if (linkedinHook) {
      expect(screen.getByText(linkedinHook)).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole("button", { name: "Meta Ads" }));
    expect(screen.getAllByText(assets.metaAds[0].headline).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Ad Copy/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Copy Deck/i }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1);
  });
});
