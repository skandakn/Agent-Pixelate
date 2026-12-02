import { describe, expect, it, vi } from "vitest";
import {
  computeStickmanPose,
  drawStickmanExplainerScene,
  solveTwoBoneIK,
} from "@/lib/stickmanExplainer";
import { ThreeWorldStage } from "@/lib/threeWorldStage";

describe("stickmanExplainer", () => {
  it("solveTwoBoneIK preserves exact segment lengths within reach and respects invert polarity", () => {
    const resNormal = solveTwoBoneIK(100, 100, 150, 140, 45, 45, false);
    const resInverted = solveTwoBoneIK(100, 100, 150, 140, 45, 45, true);

    const upperLen = Math.hypot(resNormal.joint.x - 100, resNormal.joint.y - 100);
    const lowerLen = Math.hypot(resNormal.end.x - resNormal.joint.x, resNormal.end.y - resNormal.joint.y);

    expect(upperLen).toBeCloseTo(45, 1);
    expect(lowerLen).toBeCloseTo(45, 1);
    expect(resNormal.joint.y).not.toBeCloseTo(resInverted.joint.y, 1);
  });

  it("choreographs walk-in on Beat 0, pointing baton on Beat 1, and victory jump on Beat 3", () => {
    const common = {
      stageWidth: 1280,
      stageHeight: 720,
      isSpeaking: true,
      audioEnergy: 0.72,
      avatarId: "maya" as const,
      position: "pip_bottom_right" as const,
      pointTarget: { x: 520, y: 310 },
    };

    const beat0WalkStart = computeStickmanPose({
      ...common,
      timeMs: 300,
      progress: 0.03,
      beatIndex: 0,
      beatProgress: 0.1,
    });
    const beat0WalkSettled = computeStickmanPose({
      ...common,
      timeMs: 2200,
      progress: 0.2,
      beatIndex: 0,
      beatProgress: 0.8,
    });
    expect(beat0WalkSettled.rootX).toBeGreaterThan(beat0WalkStart.rootX);
    expect(beat0WalkStart.mood).toBe("curious");

    const beat1Pointing = computeStickmanPose({
      ...common,
      timeMs: 4200,
      progress: 0.35,
      beatIndex: 1,
      beatProgress: 0.4,
    });
    expect(beat1Pointing.mood).toBe("explaining");
    expect(beat1Pointing.batonTip).not.toBeNull();
    expect(beat1Pointing.batonTip!.x).toBeGreaterThan(beat1Pointing.frontHand.x);

    const beat3Hop = computeStickmanPose({
      ...common,
      timeMs: 10500,
      progress: 0.88,
      beatIndex: 3,
      beatProgress: 0.38,
    });
    expect(beat3Hop.mood).toBe("celebrating");
    expect(beat3Hop.jumpLiftPx).toBeGreaterThan(10);
  });

  it("renders ThreeWorldStage fallback and Stickman Explainer scene safely on mocked Canvas2D", () => {
    const fillTextCalls: string[] = [];
    const ctx = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      lineCap: "butt",
      lineJoin: "miter",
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
      setLineDash: vi.fn(),
      measureText: vi.fn(() => ({ width: 90 })),
      fillText: vi.fn((text: string) => fillTextCalls.push(text)),
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D;

    const stage = new ThreeWorldStage();
    stage.renderAndComposite(ctx, {
      timeSec: 4.5,
      progress: 0.38,
      beatIndex: 1,
      beatProgress: 0.5,
      width: 1280,
      height: 720,
      shotStyle: "cyberpunk_neon",
      productName: "AetherFlow AI",
      paletteHexes: ["#070A14", "#00F0FF", "#FF007F"],
      audioEnergy: 0.65,
      heroImage: null,
    });

    drawStickmanExplainerScene(ctx, {
      timeMs: 4500,
      progress: 0.38,
      beatIndex: 1,
      beatProgress: 0.5,
      width: 1280,
      height: 720,
      isLightGround: false,
      isSpeaking: true,
      audioEnergy: 0.65,
      avatarId: "maya",
      position: "pip_bottom_right",
      productName: "AetherFlow AI",
      tagline: "12-second multi-agent PR reviews",
      features: ["12s Multi-Agent Reviews", "WCAG Verification", "Zero-Drift Docs"],
      targetAudience: "Engineering Directors",
      platforms: ["LinkedIn", "Meta Ads"],
      paletteHexes: ["#070A14", "#00F0FF", "#FF007F"],
      ctaText: "LAUNCH DROP ->",
      activeSentence: "AetherFlow dispatches PR reviews in 12 seconds.",
      primaryColor: "#00F0FF",
      accentColor: "#FF007F",
    });

    expect(fillTextCalls.some((t) => t.includes("12s Multi-Agent Reviews"))).toBe(true);
    expect(fillTextCalls.some((t) => t.includes("02 // KEY PRODUCT ADVANTAGES"))).toBe(true);
    stage.dispose();
  });
});
