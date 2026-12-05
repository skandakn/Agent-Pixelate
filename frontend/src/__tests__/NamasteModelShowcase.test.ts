import React from "react";
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  NAMASTE_SHOWCASE_SECTION_CLASS,
  NamasteCraftingMarquee,
  attachHeadphonesIfAudioCampaign,
  fetchNamasteModel,
  colorNamasteCharacter,
  removeEmbeddedLightsAndCameras,
  resolveNamasteScene,
  shouldShowNamasteShowcase,
  shouldWearHeadphones,
} from "@/components/NamasteModelShowcase";
import type { GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as THREE from "three";

describe("fetchNamasteModel", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("fetches the hosted model and parses its embedded GLTF data", async () => {
    const scene = {} as GLTF["scene"];
    const gltf = { scene } as GLTF;
    const parse = vi.fn((_data: string, _path: string, onLoad: (result: GLTF) => void) => onLoad(gltf));
    const loader = { parse } as unknown as GLTFLoader;
    const response = { ok: true, status: 200, text: vi.fn().mockResolvedValue('{"asset":{"version":"2.0"}}') };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));

    await expect(fetchNamasteModel(loader, new AbortController().signal)).resolves.toBe(gltf);

    expect(fetch).toHaveBeenCalledWith(
      new URL("/models/yellow-coat-girl-namaste.gltf", window.location.origin),
      expect.objectContaining({ cache: "force-cache" }),
    );
    expect(parse).toHaveBeenCalledWith(
      '{"asset":{"version":"2.0"}}',
      `${window.location.origin}/models/`,
      expect.any(Function),
      expect.any(Function),
    );
  });

  it("reports an HTTP failure instead of silently leaving an empty preview", async () => {
    const parse = vi.fn();
    const loader = { parse } as unknown as GLTFLoader;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));

    await expect(fetchNamasteModel(loader, new AbortController().signal)).rejects.toThrow(
      "Model request failed (HTTP 503)",
    );
    expect(parse).not.toHaveBeenCalled();
  });
});

describe("resolveNamasteScene", () => {
  it("uses the first declared scene when the GLTF has no default scene", () => {
    const declaredScene = new THREE.Group();
    const gltf = { scene: undefined, scenes: [declaredScene] } as unknown as GLTF;

    expect(resolveNamasteScene(gltf)).toBe(declaredScene);
  });

  it("returns the default scene when one exists", () => {
    const defaultScene = new THREE.Group();
    const otherScene = new THREE.Group();
    const gltf = { scene: defaultScene, scenes: [otherScene] } as GLTF;

    expect(resolveNamasteScene(gltf)).toBe(defaultScene);
  });

  it("shows a clear error for an asset without any scenes", () => {
    const gltf = { scene: undefined, scenes: [] } as unknown as GLTF;

    expect(() => resolveNamasteScene(gltf)).toThrow("does not contain a usable scene");
  });
});

describe("removeEmbeddedLightsAndCameras", () => {
  it("removes GLTF cameras and lights after traversal without corrupting child iteration", () => {
    const model = new THREE.Group();
    const character = new THREE.Group();
    const light = new THREE.DirectionalLight();
    const camera = new THREE.PerspectiveCamera();
    const finalMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    model.add(character, light, camera, finalMesh);

    expect(() => removeEmbeddedLightsAndCameras(model)).not.toThrow();
    expect(model.children).toEqual([character, finalMesh]);
    expect(() => model.traverse(() => undefined)).not.toThrow();
  });
});

describe("colorNamasteCharacter", () => {
  it("adds the reference palette to hair, face, eyes, coat, hands, pockets, and legs", () => {
    const model = new THREE.Group();
    const addMesh = (center: [number, number, number], size: [number, number, number]) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(...size),
        new THREE.MeshStandardMaterial({ color: "white" }),
      );
      mesh.position.set(...center);
      model.add(mesh);
      return mesh;
    };

    const hair = addMesh([0, 3.33, -0.17], [0.86, 0.88, 0.77]);
    const face = addMesh([0, 3.16, -0.18], [0.68, 0.95, 0.65]);
    const eye = addMesh([0.15, 3.23, 0.12], [0.18, 0.05, 0.06]);
    const coat = addMesh([0, 2.23, -0.21], [1.23, 1.72, 1.11]);
    const hand = addMesh([0.11, 2.55, 0.55], [0.37, 0.35, 0.38]);
    const pocket = addMesh([-0.36, 1.98, 0.06], [0.23, 0.27, 0.24]);
    const leg = addMesh([0.22, 0.52, -0.13], [0.4, 1.07, 0.5]);

    colorNamasteCharacter(model);

    expect((hair.material as THREE.MeshStandardMaterial).color.getHexString()).toBe("f97316");
    expect((face.material as THREE.MeshStandardMaterial).color.getHexString()).toBe("f4bda8");
    expect((eye.material as THREE.MeshStandardMaterial).color.getHexString()).toBe("24150f");
    expect((coat.material as THREE.MeshStandardMaterial).color.getHexString()).toBe("ffc928");
    expect((hand.material as THREE.MeshStandardMaterial).color.getHexString()).toBe("12bfa5");
    expect((pocket.material as THREE.MeshStandardMaterial).color.getHexString()).toBe("fff0d7");
    expect((leg.material as THREE.MeshStandardMaterial).color.getHexString()).toBe("f2b9a1");
  });
});

describe("shouldShowNamasteShowcase", () => {
  it("keeps the model visible until campaign generation and video rendering complete", () => {
    expect(shouldShowNamasteShowcase({ status: "idle" })).toBe(false);
    expect(shouldShowNamasteShowcase({ status: "error" })).toBe(false);
    expect(shouldShowNamasteShowcase({ status: "running" })).toBe(true);
    expect(shouldShowNamasteShowcase({ status: "awaiting_approval" })).toBe(true);

    // Campaign copy/posters done, waiting on async 5-stage MP4 video pipeline
    expect(
      shouldShowNamasteShowcase({ status: "completed", videos: [], videoPipelineRun: null }),
    ).toBe(true);
    expect(
      shouldShowNamasteShowcase({
        status: "completed",
        videos: [
          {
            id: "v1",
            title: "Cut 1",
            videoUrl: "https://example.com/v1.mp4",
            aspectRatio: "16:9",
            shotStyle: "obsidian_cinema",
            durationSec: 8,
            promptSummary: "cut",
          },
        ],
        videoPipelineRun: { status: "running" } as never,
      }),
    ).toBe(true);
    expect(
      shouldShowNamasteShowcase({
        status: "completed",
        videos: [
          {
            id: "v1",
            title: "Cut 1",
            videoUrl: "https://example.com/v1.mp4",
            aspectRatio: "16:9",
            shotStyle: "obsidian_cinema",
            durationSec: 8,
            promptSummary: "cut",
          },
        ],
        isRenderingCut: true,
      }),
    ).toBe(true);

    // Disappears once video rendering finishes (via pipeline completion or rendered MP4 asset)
    expect(
      shouldShowNamasteShowcase({
        status: "completed",
        videos: [
          {
            id: "v1",
            title: "Cut 1",
            videoUrl: "https://example.com/v1.mp4",
            aspectRatio: "16:9",
            shotStyle: "obsidian_cinema",
            durationSec: 8,
            promptSummary: "cut",
          },
        ],
        videoPipelineRun: { status: "completed" } as never,
        isRunningVideoPipeline: false,
        isRenderingCut: false,
      }),
    ).toBe(false);
    expect(
      shouldShowNamasteShowcase({
        status: "completed",
        videos: [
          {
            id: "v1",
            title: "Cut 1",
            videoUrl: "https://example.com/v1.mp4",
            aspectRatio: "16:9",
            shotStyle: "obsidian_cinema",
            durationSec: 8,
            promptSummary: "cut",
          },
        ],
        videoPipelineRun: null,
      }),
    ).toBe(false);
    expect(
      shouldShowNamasteShowcase({
        status: "completed",
        videos: [],
        videoPipelineRun: { status: "failed" } as never,
      }),
    ).toBe(false);
    expect(
      shouldShowNamasteShowcase({
        status: "completed",
        videos: [],
        videoRenderError: "Render failed",
      }),
    ).toBe(false);
    // Even if campaign status lags behind at running/awaiting_approval, completed video rendering hides the showcase
    expect(
      shouldShowNamasteShowcase({
        status: "running",
        videos: [
          {
            id: "v1",
            title: "Cut 1",
            videoUrl: "https://example.com/v1.mp4",
            aspectRatio: "16:9",
            shotStyle: "obsidian_cinema",
            durationSec: 8,
            promptSummary: "cut",
          },
        ],
        videoPipelineRun: { status: "completed" } as never,
      }),
    ).toBe(false);
    expect(
      shouldShowNamasteShowcase({
        status: "awaiting_approval",
        videos: [],
        videoPipelineRun: { status: "completed" } as never,
      }),
    ).toBe(false);
  });
});

describe("NamasteCraftingMarquee", () => {
  it("renders a transparent backdrop with bright animated crafting text", () => {
    expect(NAMASTE_SHOWCASE_SECTION_CLASS).toContain("bg-transparent");
    expect(NAMASTE_SHOWCASE_SECTION_CLASS).not.toContain("bg-white");

    const { container } = render(React.createElement(NamasteCraftingMarquee));
    const marqueeTrack = container.querySelector(".animate-namaste-marquee");
    expect(marqueeTrack).not.toBeNull();
    expect(marqueeTrack?.textContent).toContain("Your campaign is being");
    expect(marqueeTrack?.textContent).toContain("crafted");
    expect(marqueeTrack?.textContent).not.toContain("Live 3D preview");
  });
});

describe("attachHeadphonesIfAudioCampaign", () => {
  it("attaches 3D headphones for Aether/audio campaigns and skips non-audio products", () => {
    expect(shouldWearHeadphones("Aether Pods Pro", "AI noise-canceling earbuds")).toBe(true);
    expect(shouldWearHeadphones("LumaDrop Hydro", "Smart UV-C water bottle")).toBe(false);

    const model = new THREE.Group();
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.8, 0.7), new THREE.MeshStandardMaterial());
    head.position.set(0, 3.2, -0.17);
    model.add(head);

    expect(attachHeadphonesIfAudioCampaign(model, "LumaDrop Hydro", "Water bottle")).toBe(false);
    expect(model.getObjectByName("aether_headphones")).toBeUndefined();

    expect(attachHeadphonesIfAudioCampaign(model, "Aether Headphones", "Studio headphones")).toBe(true);
    expect(model.getObjectByName("aether_headphones")).toBeDefined();
  });
});
