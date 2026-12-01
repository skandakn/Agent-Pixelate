import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SponsorStackIntelPanel } from "@/components/SponsorStackIntelPanel";
import { buildSimulatedSponsorTelemetry } from "@/lib/campaignClient";
import { DEMO_PRESETS } from "@/data/presets";

describe("SponsorStackIntelPanel", () => {
  it("renders all 5 sponsor tabs and invokes Lyzr refresh callback", () => {
    const sim = buildSimulatedSponsorTelemetry(
      DEMO_PRESETS[0].brief,
      "camp_ui_sponsor_test"
    );
    const onRefreshLyzr = vi.fn();

    render(
      <SponsorStackIntelPanel
        lyzrIntel={sim.lyzrIntel}
        bandGovernance={sim.bandGovernance}
        finchSkills={sim.finchSkills}
        finchTelemetry={sim.finchTelemetry}
        agent37Status={sim.agent37Status}
        adalTraces={sim.adalTraces}
        isLiveBackend={true}
        onRefreshLyzr={onRefreshLyzr}
      />
    );

    // Default tab shows Lyzr Market Intelligence
    expect(
      screen.getByText(/Lyzr Studio v3 Pre-Launch Market Intelligence/i)
    ).toBeInTheDocument();
    expect(screen.getByText("86")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Re-run Lyzr Analysis/i })
    );
    expect(onRefreshLyzr).toHaveBeenCalledTimes(1);

    // Switch to BAND Mesh tab
    fireEvent.click(screen.getByRole("button", { name: /BAND Mesh/i }));
    expect(screen.getByText(/Active BAND Rooms/i)).toBeInTheDocument();

    // Switch to AdaL RAG tab
    fireEvent.click(screen.getByRole("button", { name: /AdaL RAG/i }));
    expect(screen.getByText(/BM25 RAG & Optimizer Tracing/i)).toBeInTheDocument();

    // Switch to Finch Skills tab
    fireEvent.click(screen.getByRole("button", { name: /Finch Skills/i }));
    expect(screen.getByText(/Progressive-Disclosure SKILL\.md Registry/i)).toBeInTheDocument();

    // Switch to Agent37 tab
    fireEvent.click(screen.getByRole("button", { name: /Agent37/i }));
    expect(screen.getByText(/Agent37 Persistent Sandbox Volume/i)).toBeInTheDocument();
    expect(screen.getByText("/data/campaigns")).toBeInTheDocument();
  });
});
