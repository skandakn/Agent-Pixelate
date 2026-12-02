import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { VideoStudioPlayer } from "@/components/VideoStudioPlayer";
import { DEMO_PRESETS } from "@/data/presets";

// Lightweight canvas 2D mock for jsdom
beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    globalAlpha: 1,
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    rect: vi.fn(),
    roundRect: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    measureText: vi.fn(() => ({ width: 80 })),
    fillText: vi.fn(),
    drawImage: vi.fn(),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});

describe("VideoStudioPlayer", () => {
  it("renders clean broadcast studio chrome without fake social counters or Visit Advertiser button", () => {
    const preset = DEMO_PRESETS[0];
    render(
      <VideoStudioPlayer
        campaignId="camp_ui_test"
        brief={preset.brief}
        videos={[]}
        isLiveBackend={false}
        isRenderingCut={false}
        renderError={null}
        onRenderCustomCut={vi.fn()}
      />
    );

    // Must NOT contain fake YouTube vanity chrome
    expect(screen.queryByText(/subscribers/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/124,580 views/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Subscribe$/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/48K/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Visit Advertiser/i })).not.toBeInTheDocument();

    // Must show real studio audio & audition controls
    expect(screen.getByRole("button", { name: /Play Voiceover/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Audition Voice/i })).toBeInTheDocument();
  });

  it("requests backend neural voiceover synthesis when Audition Voice is clicked", async () => {
    const preset = DEMO_PRESETS[0];
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob([new Uint8Array([82, 73, 70, 70])], { type: "audio/wav" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const mockCreateObjectUrl = vi.fn(() => "blob:mock-audio");
    const mockRevokeObjectUrl = vi.fn();
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: mockCreateObjectUrl,
      revokeObjectURL: mockRevokeObjectUrl,
    });

    const mockPlay = vi.fn().mockResolvedValue(undefined);
    const mockPause = vi.fn();
    vi.stubGlobal(
      "Audio",
      vi.fn().mockImplementation(function MockAudio() {
        return {
          play: mockPlay,
          pause: mockPause,
          volume: 1,
          playbackRate: 1,
          currentTime: 0,
          onended: null,
          onerror: null,
        };
      })
    );

    render(
      <VideoStudioPlayer
        campaignId="camp_ui_audio"
        brief={preset.brief}
        videos={[]}
        isLiveBackend={true}
        isRenderingCut={false}
        renderError={null}
        onRenderCustomCut={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Audition Voice/i }));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/voiceover/synthesize"),
        expect.objectContaining({ method: "POST" })
      );
      expect(mockPlay).toHaveBeenCalled();
    });

    vi.unstubAllGlobals();
  });

  it("places Render Video action bar at the top above the player and invokes onRenderCustomCut", () => {
    const preset = DEMO_PRESETS[0];
    const onRenderCustomCut = vi.fn();
    render(
      <VideoStudioPlayer
        campaignId="camp_top_cta"
        brief={preset.brief}
        videos={[]}
        isLiveBackend={true}
        isRenderingCut={false}
        renderError={null}
        onRenderCustomCut={onRenderCustomCut}
      />
    );

    const renderBar = screen.getByTestId("video-studio-render-bar");
    const auditionBtn = screen.getByRole("button", { name: /Audition Voice/i });
    const renderBtn = screen.getByRole("button", { name: /Render Video \(16:9 MP4\)/i });

    expect(
      renderBar.compareDocumentPosition(auditionBtn) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    fireEvent.click(renderBtn);
    expect(onRenderCustomCut).toHaveBeenCalledTimes(1);
    expect(onRenderCustomCut).toHaveBeenCalledWith(
      "16:9",
      "obsidian_cinema",
      expect.objectContaining({
        enableVoiceover: true,
        enableCharacter: true,
      })
    );
  });
});
