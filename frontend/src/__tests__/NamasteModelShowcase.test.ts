import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchNamasteModel,
  removeEmbeddedLightsAndCameras,
  resolveNamasteScene,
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
