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
    const welcomeBanner = screen.getByRole("region", { name: "Pixelate Studio welcome" });
    expect(welcomeBanner).toHaveClass("max-w-[1720px]");
    expect(welcomeBanner.firstElementChild).toHaveClass("lg:min-h-[176px]");
    expect(screen.getByRole("img", { name: /creative kit with a campaign poster, video card and copy card/i })).toBeInTheDocument();
    expect(screen.getByLabelText("Studio tools")).toHaveTextContent(/Visuals\s+Video studio\s+Campaigns/);
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Your campaign is being crafted");
  });
});
