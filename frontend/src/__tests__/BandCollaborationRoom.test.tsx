import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { BandCollaborationRoom } from "@/components/BandCollaborationRoom";
import {
  buildDefaultBandRoomState,
  buildSimulatedSponsorTelemetry,
} from "@/lib/campaignClient";
import { DEMO_PRESETS } from "@/data/presets";

describe("BandCollaborationRoom", () => {
  it("navigates Room, Memory, Focus, and Control tabs and invokes QA audit", () => {
    const brief = DEMO_PRESETS[0].brief;
    const roomState = buildDefaultBandRoomState("camp_band_ui", brief, "completed", null);
    const sim = buildSimulatedSponsorTelemetry(brief, "camp_band_ui");
    const onRunCritic = vi.fn();

    render(
      <BandCollaborationRoom
        roomState={roomState}
        events={[]}
        status="completed"
        governanceReport={sim.bandGovernance}
        isLiveBackend={false}
        isSendingMessage={false}
        isPinningMemory={false}
        isApproving={false}
        isRunningCritic={false}
        onSendMessage={vi.fn()}
        onPinMemory={vi.fn()}
        onPromoteMemory={vi.fn()}
        onApproveHandoff={vi.fn()}
        onPatchGovernance={vi.fn()}
        onRunCritic={onRunCritic}
        onExportAudit={vi.fn()}
      />
    );

    expect(screen.getByText("Agent Collaboration Room")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Memory/i }));
    expect(screen.getByText(/Active Room Memories/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Focus/i }));
    expect(screen.getByText(/BAND Per-Agent Focus Isolation/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Control/i }));
    expect(screen.getByText(/@critic_pixelate Brand QA Scorecard/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Run QA Audit/i }));
    expect(onRunCritic).toHaveBeenCalledTimes(1);
  });
});
