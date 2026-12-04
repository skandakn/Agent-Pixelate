import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CampaignBriefStudio } from "@/components/CampaignBriefStudio";
import { DEMO_PRESETS } from "@/data/presets";

describe("CampaignBriefStudio campaign label", () => {
  it("shows the launched campaign instead of an unrelated starter blueprint", () => {
    const brief = {
      ...DEMO_PRESETS[0].brief,
      productName: "Chronos Titanium Watch",
      productDescription: "A titanium smartwatch with a sapphire OLED display.",
    };

    render(
      <CampaignBriefStudio
        brief={brief}
        status="completed"
        onChangeBrief={vi.fn()}
        onLaunch={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    expect(screen.getByText("Current Campaign")).toBeInTheDocument();
    expect(screen.getAllByText("Chronos Titanium Watch").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "AI Noise-Canceling Earbuds" })).not.toBeInTheDocument();
  });

  it("keeps blueprint choices available before launching a campaign", () => {
    render(
      <CampaignBriefStudio
        brief={DEMO_PRESETS[0].brief}
        status="idle"
        onChangeBrief={vi.fn()}
        onLaunch={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "AI Noise-Canceling Earbuds" }));
    expect(screen.getByText("Or Choose A Blueprint:")).toBeInTheDocument();
  });
});
