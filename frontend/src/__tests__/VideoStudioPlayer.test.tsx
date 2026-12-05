import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { VideoStudioPlayer } from "@/components/VideoStudioPlayer";
import { ThreeWorldStage } from "@/lib/threeWorldStage";
import * as stickmanExplainer from "@/lib/stickmanExplainer";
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
  it("shows the studio preview instead of a false MP4 loading screen before the first render", () => {
    const preset = DEMO_PRESETS[0];
    render(
      <VideoStudioPlayer
        campaignId="camp_live_preview"
        brief={preset.brief}
        videos={[]}
        isLiveBackend={true}
        isRenderingCut={false}
        renderError={null}
        onRenderCustomCut={vi.fn()}
      />
    );

    expect(screen.getByText(/(Three.js Product Stage|3D Product Stage) \+ Stickman Presenter/i)).toBeInTheDocument();
    expect(screen.getByText(/Yellow Coat Girl & Namaste Host/i)).toBeInTheDocument();
    expect(screen.getByText(/720p HD · 24fps/i)).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByText("Rendering video...")).not.toBeInTheDocument();
    expect(document.querySelector("canvas")).toBeInTheDocument();
  });

  it("keeps the generated default narration short enough for a fast social video render", () => {
    const preset = DEMO_PRESETS[0];
    render(
      <VideoStudioPlayer
        campaignId="camp_short_narration"
        brief={preset.brief}
        videos={[]}
        isLiveBackend={true}
        isRenderingCut={false}
        renderError={null}
        onRenderCustomCut={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Edit Script/i }));
    const script = screen.getByPlaceholderText("Enter narration script...") as HTMLTextAreaElement;
    expect(script.value.split(/\s+/).length).toBeLessThanOrEqual(20);
  });

  it("keeps the Namaste showcase out of video frames and preserves the stickman presenter", async () => {
    const preset = DEMO_PRESETS[0];
    const renderSpy = vi.spyOn(ThreeWorldStage.prototype, "renderAndComposite");
    const stickmanSpy = vi.spyOn(stickmanExplainer, "drawStickmanExplainerScene");
    render(
      <VideoStudioPlayer
        campaignId="camp_character_separation"
        brief={preset.brief}
        videos={[]}
        isLiveBackend={true}
        isRenderingCut={false}
        renderError={null}
        onRenderCustomCut={vi.fn()}
      />
    );

    await waitFor(() => expect(renderSpy).toHaveBeenCalled());
    expect(renderSpy.mock.calls[0][1]).not.toHaveProperty("showNamasteCharacter");
    expect(stickmanSpy).toHaveBeenCalled();
    expect(screen.getByText(/Stickman Presenter/i)).toBeInTheDocument();
    renderSpy.mockRestore();
    stickmanSpy.mockRestore();
  });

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

  it("disables manual rendering while the automated video pipeline is active", () => {
    const preset = DEMO_PRESETS[0];
    render(
      <VideoStudioPlayer
        campaignId="camp_pipeline_busy"
        brief={preset.brief}
        videos={[]}
        isLiveBackend={true}
        isRenderingCut={false}
        isRunningVideoPipeline={true}
        renderError={null}
        onRenderCustomCut={vi.fn()}
      />
    );

    expect(
      screen.getByRole("button", { name: /Render Video \(16:9 MP4\)/i })
    ).toBeDisabled();
  });

  it("renders Automated 5-Stage Video Pipeline UI, selects preset, and invokes onRunVideoPipeline", () => {
    const preset = DEMO_PRESETS[0];
    const onRunVideoPipeline = vi.fn();
    render(
      <VideoStudioPlayer
        campaignId="camp_pipeline_ui"
        brief={preset.brief}
        videos={[
          {
            id: "vid_ready",
            title: "Ready MP4",
            videoUrl: "https://example.com/ready.mp4",
            aspectRatio: "16:9",
            shotStyle: "obsidian_cinema",
            durationSec: 8,
            promptSummary: "Rendered video",
          },
        ]}
        isLiveBackend={true}
        isRenderingCut={false}
        renderError={null}
        onRenderCustomCut={vi.fn()}
        isRunningVideoPipeline={false}
        onRunVideoPipeline={onRunVideoPipeline}
        videoPipelineRun={{
          pipelineId: "vpipe_demo_1",
          campaignId: "camp_pipeline_ui",
          preset: "social_duo",
          status: "completed",
          selectedShotStyle: "titanium_minimal",
          selectedVariantStyle: null,
          selectedVoice: "zira",
          selectedAvatar: "leo",
          voiceoverScript: "Introducing LumaDrop Hydro.",
          directorRationale: "Minimalist studio choreography matched to brief.",
          totalDurationMs: 3200,
          qaScore: 100,
          stages: [
            { stageId: "director_plan", label: "Director Plan", ownerAgent: "@visual_pixelate", sponsorTag: "Lyzr + Finch", status: "completed", durationMs: 12, detail: "2 cuts" },
            { stageId: "audio_mastering", label: "Voice & Foley", ownerAgent: "@visual_pixelate", sponsorTag: "AdaL Cache", status: "completed", durationMs: 240, detail: "VO cached" },
            { stageId: "parallel_render", label: "Multi-Format Encode", ownerAgent: "@orchestrator_pixelate", sponsorTag: "BAND Mesh", status: "completed", durationMs: 2800, detail: "16:9 + 9:16" },
            { stageId: "agent37_qa", label: "Container & Stream QA", ownerAgent: "@critic_pixelate", sponsorTag: "Agent37", status: "completed", durationMs: 90, detail: "100/100" },
            { stageId: "publish_assets", label: "Publish to Studio", ownerAgent: "@orchestrator_pixelate", sponsorTag: "BAND Room", status: "completed", durationMs: 15, detail: "Ready" },
          ],
          cuts: [
            {
              video: {
                id: "vid_master",
                title: "Master 16:9",
                videoUrl: "http://localhost:8000/api/campaigns/camp_pipeline_ui/assets/master.mp4",
                aspectRatio: "16:9",
                shotStyle: "titanium_minimal",
                durationSec: 8,
                promptSummary: "Automated cut",
              },
              shotStyle: "titanium_minimal",
              aspectRatio: "16:9",
              cutRole: "master",
              fileSizeBytes: 245760,
              qaPassed: true,
              qaScore: 100,
              hasAudioStream: true,
              agent37JobId: "a37-1",
              renderDurationMs: 1400,
            },
          ],
          startedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          error: null,
        }}
      />
    );

    const pipelinePanel = screen.getByTestId("video-automation-pipeline");
    expect(pipelinePanel).toHaveTextContent("Automated Video Pipeline");
    expect(pipelinePanel).toHaveTextContent("QA 100/100");
    expect(pipelinePanel).toHaveTextContent("16:9 · titanium_minimal (240 KB) · QA 100");

    const mp4 = document.querySelector("video");
    expect(mp4).toHaveAttribute("controls");
    expect(mp4).toHaveAttribute("preload", "metadata");
    expect(mp4).not.toHaveAttribute("loop");
    expect(mp4).not.toHaveAttribute("autoplay");
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();

    const presetSelect = screen.getByLabelText("Automated Video Pipeline Preset");
    fireEvent.change(presetSelect, { target: { value: "ab_suite" } });

    const runBtn = screen.getByTestId("run-video-pipeline-btn");
    fireEvent.click(runBtn);

    expect(onRunVideoPipeline).toHaveBeenCalledTimes(1);
    expect(onRunVideoPipeline).toHaveBeenCalledWith(
      expect.objectContaining({
        preset: "ab_suite",
        shotStyle: "auto",
        characterAvatar: "auto",
      })
    );
  });
});
