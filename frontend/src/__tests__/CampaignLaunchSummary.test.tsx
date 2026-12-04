import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CampaignLaunchSummary } from "@/components/CampaignLaunchSummary";
import { DEMO_PRESETS } from "@/data/presets";

describe("CampaignLaunchSummary", () => {
  it("shows the launched product and the exact description from its brief", () => {
    const brief = {
      ...DEMO_PRESETS[0].brief,
      productDescription: "A campaign brief description supplied by the user.",
    };

    render(<CampaignLaunchSummary brief={brief} />);

    expect(screen.getByRole("heading", { name: brief.productName })).toBeTruthy();
    expect(screen.getByLabelText("Campaign description").textContent).toBe(
      brief.productDescription
    );
    expect(screen.queryByText(/Instagram|LinkedIn|Bold/)).toBeNull();
  });
});
