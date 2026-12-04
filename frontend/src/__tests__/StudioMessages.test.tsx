import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CampaignCraftingFooter, StudioWelcomeBanner } from "@/components/StudioMessages";

describe("StudioMessages", () => {
  it("shows the welcome headline and campaign crafting message", () => {
    render(
      <>
        <StudioWelcomeBanner />
        <CampaignCraftingFooter />
      </>,
    );

    expect(screen.getByRole("heading", { name: "Welcome to Pixelate Studio" })).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Your campaign is being crafted");
  });
});
