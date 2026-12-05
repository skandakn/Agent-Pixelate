"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import type {
  CampaignStatus,
  CampaignVideoAsset,
  VideoPipelineRun,
} from "@/types/campaign";

export async function fetchNamasteModel(
  loader: GLTFLoader,
  signal: AbortSignal,
): Promise<GLTF> {
  const modelUrl = new URL("/models/yellow-coat-girl-namaste.gltf", window.location.origin);
  const response = await fetch(modelUrl, { signal, cache: "force-cache" });
  if (!response.ok) throw new Error(`Model request failed (HTTP ${response.status})`);
  const json = await response.text();

  return new Promise((resolve, reject) => {
    loader.parse(json, `${window.location.origin}/models/`, resolve, reject);
  });
}

export function resolveNamasteScene(gltf: GLTF): THREE.Group {
  const modelScene = gltf.scene ?? gltf.scenes?.[0];
  if (!modelScene || typeof modelScene.traverse !== "function") {
    throw new Error("The 3D model file does not contain a usable scene.");
  }
  return modelScene;
}

const MARQUEE_COPY_INDICES = [0, 1, 2, 3] as const;

export const NAMASTE_SHOWCASE_SECTION_CLASS = "relative mt-4 overflow-hidden bg-transparent";

/** Renders the bright, stylish background marquee behind the transparent 3D host canvas. */
export function NamasteCraftingMarquee() {
  return (
    <div
      aria-hidden="true"
      className="namaste-marquee-mask pointer-events-none absolute inset-x-0 top-[50%] z-0 -translate-y-1/2 select-none overflow-hidden"
    >
      <div className="animate-namaste-marquee whitespace-nowrap">
        {MARQUEE_COPY_INDICES.map((index) => (
          <span
            key={index}
            className="mx-6 inline-flex items-baseline gap-3 font-display text-3xl font-black uppercase tracking-[0.12em] sm:text-4xl"
          >
            <span className="bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 bg-clip-text text-transparent">
              Your campaign is being
            </span>
            <span className="bg-gradient-to-r from-violet-600 via-fuchsia-500 to-orange-500 bg-clip-text italic text-transparent">
              crafted
            </span>
            <span className="text-orange-500">✦</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export interface NamasteShowcaseVisibilityState {
  status: CampaignStatus;
  videos?: CampaignVideoAsset[];
  videoPipelineRun?: VideoPipelineRun | null;
  isRunningVideoPipeline?: boolean;
  isRenderingCut?: boolean;
  videoRenderError?: string | null;
}

/** Shows the 3D showcase while campaign or video rendering is in progress, then hides it once videos finish rendering. */
export function shouldShowNamasteShowcase({
  status,
  videos = [],
  videoPipelineRun = null,
  isRunningVideoPipeline = false,
  isRenderingCut = false,
  videoRenderError = null,
}: NamasteShowcaseVisibilityState): boolean {
  if (status === "idle" || status === "error") {
    return false;
  }

  // Keep visible while an explicit pipeline batch or custom cut render is actively running.
  if (isRunningVideoPipeline || isRenderingCut || videoPipelineRun?.status === "running") {
    return true;
  }

  // Hide immediately once the video pipeline completes/fails, an error occurs, or any MP4 finishes rendering,
  // even if campaign status has not yet transitioned away from running or awaiting_approval.
  const hasRenderedVideo = videos.some((video) => Boolean(video.videoUrl));
  if (
    videoPipelineRun?.status === "completed" ||
    videoPipelineRun?.status === "failed" ||
    Boolean(videoRenderError) ||
    hasRenderedVideo
  ) {
    return false;
  }

  return true;
}

export function removeEmbeddedLightsAndCameras(model: THREE.Group): void {
  const nodesToRemove: THREE.Object3D[] = [];
  model.traverse((node) => {
    if (node instanceof THREE.Light || node instanceof THREE.Camera) nodesToRemove.push(node);
  });
  nodesToRemove.forEach((node) => node.removeFromParent());
}

export function characterColorForBounds(bounds: THREE.Box3): string {
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());

  if (center.y > 3.25 && size.x > 0.4) return "#F97316"; // orange hair
  if (center.y > 3.0 && center.y < 3.3 && size.x < 0.25 && size.y < 0.15) return "#24150F"; // eyes and mouth
  if (center.y > 3.0) return "#F4BDA8"; // face
  if (center.y >= 2.45 && center.y < 2.95 && center.z > 0.38 && size.x > 0.25) return "#12BFA5"; // hands
  if (center.y >= 2.45 && center.y < 2.95 && center.z > 0.38 && size.x < 0.15) return "#FFF7E8"; // coat detail
  if (center.y > 1.75 && center.y < 2.15 && Math.abs(center.x) > 0.25) return "#FFF0D7"; // coat pockets
  if (center.y < 1.75) return "#F2B9A1"; // legs
  return "#FFC928"; // yellow coat and sleeves
}

export function colorNamasteCharacter(model: THREE.Group): void {
  model.updateMatrixWorld(true);
  const sourceMaterials = new Set<THREE.Material>();

  model.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const bounds = new THREE.Box3().setFromObject(node);
    const color = characterColorForBounds(bounds);
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    materials.forEach((material) => sourceMaterials.add(material));
    const tinted = materials.map((material) => {
      const copy = material.clone();
      if ("color" in copy) copy.color.set(color);
      if (copy instanceof THREE.MeshStandardMaterial) {
        copy.roughness = 0.78;
        copy.metalness = 0;
      }
      return copy;
    });
    node.material = Array.isArray(node.material) ? tinted : tinted[0];
  });

  sourceMaterials.forEach((material) => material.dispose());
}

/** Interactive studio-only character showcase; it is not captured in exported videos. */
export function NamasteModelShowcase() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.background = null;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x9a7555, 1.25));
    const key = new THREE.DirectionalLight(0xfff3d5, 1.55);
    key.position.set(3, 5, 5);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.5);
    fill.position.set(-4, 2, 1);
    scene.add(fill);
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 1.15, 5.6);
    camera.lookAt(0, -0.15, 0);
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);

    let model: THREE.Group | null = null;
    let modelBaseY = 0;
    let frame = 0;
    let dragging = false;
    let lastX = 0;
    let targetRotation = 0;
    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    let disposed = false;
    const controller = new AbortController();
    const loader = new GLTFLoader();
    const showLoadError = (error: unknown) => {
      if (disposed || controller.signal.aborted) return;
      const detail = error instanceof Error ? error.message : String(error);
      console.error("Namaste showcase GLTF load failed", error);
      setLoadError(detail || "Unknown model loading error");
    };

    // Fetch explicitly so HTTP failures can be distinguished from GLTF parse errors.
    fetchNamasteModel(loader, controller.signal)
      .then((gltf) => {
        if (disposed) return;
        model = resolveNamasteScene(gltf);
        removeEmbeddedLightsAndCameras(model);
        const bounds = new THREE.Box3().setFromObject(model);
        const size = bounds.getSize(new THREE.Vector3());
        if (!Number.isFinite(size.y) || size.y <= 0) {
          setLoadError("Model file has no usable 3D bounds.");
          return;
        }
        // Color using the source model's original coordinates before fitting it to the viewer.
        colorNamasteCharacter(model);
        model.scale.setScalar(2.45 / size.y);
        const scaled = new THREE.Box3().setFromObject(model);
        const center = scaled.getCenter(new THREE.Vector3());
        model.position.set(-center.x, -1.45 - scaled.min.y, -center.z);
        modelBaseY = model.position.y;
        scene.add(model);
      })
      .catch(showLoadError);

    const animate = (timestamp: number) => {
      frame = requestAnimationFrame(animate);
      if (model) {
        const idleTurn = Math.sin(timestamp * 0.00028) * 0.12;
        model.rotation.y += (targetRotation + idleTurn - model.rotation.y) * 0.035;
        model.position.y = modelBaseY + Math.sin(timestamp * 0.0012) * 0.018;
      }
      renderer.render(scene, camera);
    };
    animate(0);
    const pointerDown = (event: PointerEvent) => {
      dragging = true;
      lastX = event.clientX;
      host.setPointerCapture(event.pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      if (!dragging) return;
      targetRotation += (event.clientX - lastX) * 0.012;
      lastX = event.clientX;
    };
    const pointerUp = () => { dragging = false; };
    host.addEventListener("pointerdown", pointerDown);
    host.addEventListener("pointermove", pointerMove);
    host.addEventListener("pointerup", pointerUp);
    host.addEventListener("pointercancel", pointerUp);

    return () => {
      cancelAnimationFrame(frame);
      disposed = true;
      controller.abort();
      observer.disconnect();
      host.removeEventListener("pointerdown", pointerDown);
      host.removeEventListener("pointermove", pointerMove);
      host.removeEventListener("pointerup", pointerUp);
      host.removeEventListener("pointercancel", pointerUp);
      scene.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.geometry.dispose();
          const materials = Array.isArray(node.material) ? node.material : [node.material];
          materials.forEach((material) => material.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [loadAttempt]);

  return (
    <section className={NAMASTE_SHOWCASE_SECTION_CLASS}>
      <NamasteCraftingMarquee />
      <div ref={hostRef} aria-label="Interactive 3D Namaste host model" role="img" className="relative z-10 h-[270px] w-full cursor-grab touch-pan-y active:cursor-grabbing" />
      {loadError && (
        <div role="alert" className="absolute inset-x-3 bottom-3 rounded-lg bg-white/95 px-3 py-2 text-center text-xs text-rose-700 shadow-sm">
          <p>3D host load failed: {loadError}</p>
          <button type="button" className="mt-1 font-semibold underline" onClick={() => { setLoadError(null); setLoadAttempt((attempt) => attempt + 1); }}>
            Retry model
          </button>
        </div>
      )}
    </section>
  );
}
