/**
 * Three.js 3D Product Showcase World Stage Engine
 *
 * Distilled from starred repositories:
 * - mrdoob/three.js: Continuous GPU 3D stage, multi-light key/rim rig, orbital camera paths
 * - Alchemist0823/three.quarks: Volumetric particle drift & soft bokeh emissive sprites
 * - Leonxlnx/cinetic & leodavincs/kalem: Beat-choreographed 3D camera choreography
 *
 * Renders into an isolated WebGL canvas (with preserveDrawingBuffer: true for MediaRecorder
 * video capture) and composites cleanly onto the VideoStudioPlayer stage canvas.
 * Gracefully falls back to a true 3D-projected perspective canvas stage in environments
 * without WebGL (e.g., jsdom tests).
 */

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { VideoShotStyle } from "@/types/campaign";

export interface ThreeWorldRenderInput {
  timeSec: number;
  progress: number;
  beatIndex: number;
  beatProgress: number;
  width: number;
  height: number;
  shotStyle: VideoShotStyle;
  productName: string;
  paletteHexes: string[];
  audioEnergy: number;
  heroImage: HTMLImageElement | null;
  showNamasteCharacter?: boolean;
}

interface StageThemeColors {
  bgHex: number;
  fogHex: number;
  gridPrimaryHex: number;
  gridSecondaryHex: number;
  primaryCss: string;
  accentCss: string;
  isLight: boolean;
}

function easeSoftLand(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 4);
}

function parseHexNum(hex: string | undefined, fallback: number): number {
  if (!hex) return fallback;
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return parseInt(clean, 16);
}

function resolveThemeColors(
  shotStyle: VideoShotStyle,
  paletteHexes: string[]
): StageThemeColors {
  const palPrimary = paletteHexes[1] || paletteHexes[0] || "#10B981";
  const palAccent = paletteHexes[2] || paletteHexes[1] || "#06B6D4";

  switch (shotStyle) {
    case "vox_collage":
      return {
        bgHex: 0xf4efe6,
        fogHex: 0xf4efe6,
        gridPrimaryHex: 0xd6cfc2,
        gridSecondaryHex: 0xe7e0d4,
        primaryCss: palPrimary,
        accentCss: "#EAB308",
        isLight: true,
      };
    case "ink_press":
      return {
        bgHex: 0xf7f6f2,
        fogHex: 0xf7f6f2,
        gridPrimaryHex: 0xcbd5e1,
        gridSecondaryHex: 0xe2e8f0,
        primaryCss: "#18181B",
        accentCss: palAccent,
        isLight: true,
      };
    case "luxury_editorial":
      return {
        bgHex: 0x09080c,
        fogHex: 0x09080c,
        gridPrimaryHex: 0xd4af37,
        gridSecondaryHex: 0x2a2315,
        primaryCss: "#D4AF37",
        accentCss: "#F59E0B",
        isLight: false,
      };
    case "cyberpunk_neon":
      return {
        bgHex: 0x070a14,
        fogHex: 0x070a14,
        gridPrimaryHex: 0x00f0ff,
        gridSecondaryHex: 0x3b0764,
        primaryCss: "#00F0FF",
        accentCss: "#FF007F",
        isLight: false,
      };
    case "golden_hour_film":
      return {
        bgHex: 0x130d0a,
        fogHex: 0x130d0a,
        gridPrimaryHex: 0xf59e0b,
        gridSecondaryHex: 0x3b2416,
        primaryCss: "#F59E0B",
        accentCss: "#FBBF24",
        isLight: false,
      };
    case "titanium_minimal":
      return {
        bgHex: 0x0b1220,
        fogHex: 0x0b1220,
        gridPrimaryHex: 0x38bdf8,
        gridSecondaryHex: 0x1e293b,
        primaryCss: "#E2E8F0",
        accentCss: "#38BDF8",
        isLight: false,
      };
    case "pulse_drop":
      return {
        bgHex: 0x080714,
        fogHex: 0x080714,
        gridPrimaryHex: parseHexNum(palAccent, 0xec4899),
        gridSecondaryHex: 0x1e1b4b,
        primaryCss: palPrimary,
        accentCss: "#EC4899",
        isLight: false,
      };
    default:
      return {
        bgHex: 0x070b12,
        fogHex: 0x070b12,
        gridPrimaryHex: parseHexNum(palPrimary, 0x10b981),
        gridSecondaryHex: 0x162235,
        primaryCss: palPrimary,
        accentCss: palAccent,
        isLight: false,
      };
  }
}

function buildParticleSpriteCanvas(): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.65)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return c;
}

function paintHoloBillboardCanvas(
  canvas: HTMLCanvasElement,
  productName: string,
  heroImage: HTMLImageElement | null,
  theme: StageThemeColors
): boolean {
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Sleek dark display card ground
  const bgGrad = ctx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, theme.isLight ? "#FFFFFF" : "#0F172A");
  bgGrad.addColorStop(1, theme.isLight ? "#F1F5F9" : "#070B14");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  let drewHero = false;
  if (heroImage && heroImage.complete && heroImage.naturalWidth > 0) {
    try {
      const pad = 18;
      const boxW = w - pad * 2;
      const boxH = h - 96;
      const imgAspect = heroImage.naturalWidth / heroImage.naturalHeight;
      const boxAspect = boxW / boxH;
      let sx = 0;
      let sy = 0;
      let sw = heroImage.naturalWidth;
      let sh = heroImage.naturalHeight;
      if (imgAspect > boxAspect) {
        sw = heroImage.naturalHeight * boxAspect;
        sx = (heroImage.naturalWidth - sw) / 2;
      } else {
        sh = heroImage.naturalWidth / boxAspect;
        sy = (heroImage.naturalHeight - sh) / 2;
      }
      ctx.save();
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(pad, pad, boxW, boxH, 16);
      } else {
        ctx.rect(pad, pad, boxW, boxH);
      }
      ctx.clip();
      ctx.drawImage(heroImage, sx, sy, sw, sh, pad, pad, boxW, boxH);
      ctx.restore();
      drewHero = true;
    } catch {
      drewHero = false;
    }
  }

  if (!drewHero) {
    // Clean geometric product silhouette emblem
    const cx = w / 2;
    const cy = h * 0.42;
    const halo = ctx.createRadialGradient(cx, cy, 18, cx, cy, w * 0.36);
    halo.addColorStop(0, theme.primaryCss + "66");
    halo.addColorStop(1, "transparent");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = theme.accentCss;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = theme.isLight ? "#0F172A" : "#FFFFFF";
    ctx.font = "900 44px Archivo, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const initials = productName
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0] || "")
      .join("")
      .toUpperCase();
    ctx.fillText(initials || "AP", cx, cy);
  }

  // Bottom HUD plate inside the 3D hologram billboard
  ctx.fillStyle = theme.isLight ? "rgba(15,23,42,0.92)" : "rgba(7,11,18,0.88)";
  ctx.fillRect(16, h - 72, w - 32, 54);
  ctx.strokeStyle = theme.primaryCss;
  ctx.lineWidth = 2;
  ctx.strokeRect(16, h - 72, w - 32, 54);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "700 22px Archivo, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(productName.toUpperCase().slice(0, 22), w / 2, h - 45);
  return true;
}

/**
 * Manages the Three.js WebGL scene graph for the product stage and exposes
 * clean compositing onto any Studio Canvas2D surface.
 */
export class ThreeWorldStage {
  private canvas: HTMLCanvasElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;

  private gridPrimary: THREE.GridHelper | null = null;
  private stageGroup = new THREE.Group();
  private productGroup = new THREE.Group();
  private productScreenMesh: THREE.Mesh | null = null;
  private productFrameWire: THREE.LineSegments | null = null;
  private ringOuter: THREE.Mesh | null = null;
  private ringInner: THREE.Mesh | null = null;
  private pillars: THREE.Mesh[] = [];
  private satellites: THREE.Mesh[] = [];
  private particles: THREE.Points | null = null;
  private namasteCharacter: THREE.Group | null = null;
  private namasteCharacterLoading = false;
  private namasteOverlayDataUrl: string | null = null;
  private keyLight: THREE.DirectionalLight | null = null;
  private accentPointLight: THREE.PointLight | null = null;
  private secondaryPointLight: THREE.PointLight | null = null;

  private holoCanvas: HTMLCanvasElement | null = null;
  private holoTexture: THREE.CanvasTexture | null = null;
  private lastTextureKey = "";
  private lastStyleKey = "";
  private webglFailed = false;

  public isWebGLActive(): boolean {
    return this.renderer !== null && !this.webglFailed;
  }

  public hasNamasteCharacter(): boolean {
    return this.namasteCharacter !== null;
  }

  public getNamasteCharacterOverlay(): string | null {
    if (this.namasteOverlayDataUrl) return this.namasteOverlayDataUrl;
    if (!this.namasteCharacter || typeof document === "undefined") return null;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      const model = this.namasteCharacter.children[0]?.clone(true);
      if (!model) return null;
      model.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(model);
      const center = bounds.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -bounds.min.y, 0);
      model.updateMatrixWorld(true);

      const overlayScene = new THREE.Scene();
      overlayScene.add(new THREE.AmbientLight(0xffffff, 1.8));
      const keyLight = new THREE.DirectionalLight(0xfff5df, 2.6);
      keyLight.position.set(3, 5, 6);
      overlayScene.add(keyLight);
      overlayScene.add(model);

      const canvas = document.createElement("canvas");
      const width = 480;
      const height = 640;
      canvas.width = width;
      canvas.height = height;
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: "low-power",
      });
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor(0x000000, 0);

      const viewHeight = 2.42;
      const camera = new THREE.OrthographicCamera(
        -(viewHeight * width / height) / 2,
        (viewHeight * width / height) / 2,
        viewHeight / 2,
        -viewHeight / 2,
        0.1,
        40
      );
      camera.position.set(0, 1.08, 6);
      camera.lookAt(0, 1.08, 0);
      renderer.render(overlayScene, camera);
      this.namasteOverlayDataUrl = canvas.toDataURL("image/png");
      return this.namasteOverlayDataUrl;
    } catch {
      return null;
    } finally {
      renderer?.dispose();
    }
  }

  private loadNamasteCharacter(): void {
    if (this.namasteCharacterLoading || this.namasteCharacter || !this.scene) return;
    this.namasteCharacterLoading = true;

    new GLTFLoader().load(
      "/models/yellow-coat-girl-namaste.gltf",
      (gltf) => {
        const model = gltf.scene;
        const nonRenderableNodes: THREE.Object3D[] = [];
        model.traverse((object) => {
          if (object instanceof THREE.Light || object instanceof THREE.Camera) {
            nonRenderableNodes.push(object);
          }
        });
        nonRenderableNodes.forEach((object) => object.removeFromParent());

        const initialBounds = new THREE.Box3().setFromObject(model);
        const initialSize = initialBounds.getSize(new THREE.Vector3());
        if (initialSize.y <= 0) {
          this.namasteCharacterLoading = false;
          return;
        }

        model.scale.setScalar(2.15 / initialSize.y);
        const scaledBounds = new THREE.Box3().setFromObject(model);
        const scaledCenter = scaledBounds.getCenter(new THREE.Vector3());
        model.position.set(-scaledCenter.x, -1.45 - scaledBounds.min.y, -0.15);

        const character = new THREE.Group();
        character.add(model);
        character.visible = false;
        this.scene?.add(character);
        this.namasteCharacter = character;
        this.namasteCharacterLoading = false;
      },
      undefined,
      () => {
        this.namasteCharacterLoading = false;
      }
    );
  }

  private ensureInitialized(width: number, height: number): boolean {
    if (this.webglFailed) return false;
    if (this.renderer && this.scene && this.camera) return true;
    if (typeof document === "undefined") return false;

    try {
      const glCanvas = document.createElement("canvas");
      glCanvas.width = width;
      glCanvas.height = height;

      const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      });
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x070b12);
      scene.fog = new THREE.FogExp2(0x070b12, 0.055);

      const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);
      camera.position.set(0.3, 2.2, 7.6);

      // Studio 3-Point Lighting Rig
      const ambient = new THREE.AmbientLight(0xffffff, 0.85);
      scene.add(ambient);

      const keyLight = new THREE.DirectionalLight(0xfff8ed, 2.2);
      keyLight.position.set(4, 7, 5);
      scene.add(keyLight);

      const accentPoint = new THREE.PointLight(0x10b981, 4.5, 22);
      accentPoint.position.set(2.4, 2.6, 3.2);
      scene.add(accentPoint);

      const secondaryPoint = new THREE.PointLight(0x06b6d4, 3.8, 22);
      secondaryPoint.position.set(-3.2, 2.0, 2.2);
      scene.add(secondaryPoint);

      // Ground architectural perspective grid
      const grid = new THREE.GridHelper(28, 34, 0x10b981, 0x162235);
      grid.position.y = -1.45;
      scene.add(grid);

      // Product Pedestal & Kinetic Rings
      const stageGroup = new THREE.Group();
      scene.add(stageGroup);

      const plinthGeo = new THREE.CylinderGeometry(1.18, 1.38, 0.24, 48);
      const plinthMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        metalness: 0.72,
        roughness: 0.26,
      });
      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.position.y = -1.32;
      stageGroup.add(plinth);

      const ringGeoOuter = new THREE.TorusGeometry(1.52, 0.028, 16, 72);
      const ringMatOuter = new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.85,
      });
      const ringOuter = new THREE.Mesh(ringGeoOuter, ringMatOuter);
      ringOuter.rotation.x = Math.PI / 2;
      ringOuter.position.y = -1.16;
      stageGroup.add(ringOuter);

      const ringGeoInner = new THREE.TorusGeometry(1.12, 0.02, 12, 64);
      const ringMatInner = new THREE.MeshBasicMaterial({
        color: 0x06b6d4,
        transparent: true,
        opacity: 0.75,
      });
      const ringInner = new THREE.Mesh(ringGeoInner, ringMatInner);
      ringInner.rotation.x = Math.PI / 2;
      ringInner.position.y = -1.1;
      stageGroup.add(ringInner);

      // Floating Architectural Pillars in Depth Background
      const pillars: THREE.Mesh[] = [];
      const pillarPositions = [
        [-4.2, 0.2, -3.5],
        [4.5, 0.5, -3.2],
        [-2.8, 0.8, -5.2],
        [3.1, 0.1, -5.0],
        [0.4, 1.1, -6.2],
      ];
      pillarPositions.forEach(([px, py, pz], idx) => {
        const pGeo = new THREE.BoxGeometry(0.32, 3.6 + (idx % 2) * 1.1, 0.32);
        const pMat = new THREE.MeshStandardMaterial({
          color: 0x111827,
          emissive: idx % 2 === 0 ? 0x0f3b32 : 0x0c2d48,
          emissiveIntensity: 0.6,
          metalness: 0.6,
          roughness: 0.35,
          transparent: true,
          opacity: 0.82,
        });
        const pMesh = new THREE.Mesh(pGeo, pMat);
        pMesh.position.set(px, py, pz);
        scene.add(pMesh);
        pillars.push(pMesh);
      });

      // Holographic Product Card Group (Right-stage in 16:9, Top-center in 9:16)
      const productGroup = new THREE.Group();
      scene.add(productGroup);

      const holoCanvas = document.createElement("canvas");
      holoCanvas.width = 512;
      holoCanvas.height = 640;
      const holoTexture = new THREE.CanvasTexture(holoCanvas);
      holoTexture.colorSpace = THREE.SRGBColorSpace;

      const cardGeo = new THREE.PlaneGeometry(2.05, 2.55);
      const cardMat = new THREE.MeshBasicMaterial({
        map: holoTexture,
        side: THREE.DoubleSide,
      });
      const productScreenMesh = new THREE.Mesh(cardGeo, cardMat);
      productGroup.add(productScreenMesh);

      const frameGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(2.14, 2.64, 0.08));
      const frameMat = new THREE.LineBasicMaterial({ color: 0x10b981 });
      const frameWire = new THREE.LineSegments(frameGeo, frameMat);
      productGroup.add(frameWire);

      // Orbiting 3D Swatch Crystals
      const satellites: THREE.Mesh[] = [];
      for (let i = 0; i < 4; i++) {
        const satGeo =
          i % 2 === 0
            ? new THREE.OctahedronGeometry(0.16, 0)
            : new THREE.IcosahedronGeometry(0.15, 0);
        const satMat = new THREE.MeshStandardMaterial({
          color: 0x06b6d4,
          emissive: 0x10b981,
          emissiveIntensity: 0.5,
          metalness: 0.5,
          roughness: 0.25,
        });
        const sat = new THREE.Mesh(satGeo, satMat);
        scene.add(sat);
        satellites.push(sat);
      }

      // Volumetric Particle Field (inspired by three.quarks)
      const count = 160;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 14;
        positions[i * 3 + 1] = -1.2 + Math.random() * 6.5;
        positions[i * 3 + 2] = -6 + Math.random() * 9;
      }
      const pGeom = new THREE.BufferGeometry();
      pGeom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      const spriteCanvas = buildParticleSpriteCanvas();
      const spriteTex = spriteCanvas ? new THREE.CanvasTexture(spriteCanvas) : null;
      const pMat = new THREE.PointsMaterial({
        color: 0x38bdf8,
        size: 0.16,
        map: spriteTex ?? undefined,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const particles = new THREE.Points(pGeom, pMat);
      scene.add(particles);

      this.canvas = glCanvas;
      this.renderer = renderer;
      this.scene = scene;
      this.camera = camera;
      this.gridPrimary = grid;
      this.stageGroup = stageGroup;
      this.productGroup = productGroup;
      this.productScreenMesh = productScreenMesh;
      this.productFrameWire = frameWire;
      this.ringOuter = ringOuter;
      this.ringInner = ringInner;
      this.pillars = pillars;
      this.satellites = satellites;
      this.particles = particles;
      this.keyLight = keyLight;
      this.accentPointLight = accentPoint;
      this.secondaryPointLight = secondaryPoint;
      this.holoCanvas = holoCanvas;
      this.holoTexture = holoTexture;
      return true;
    } catch {
      this.webglFailed = true;
      return false;
    }
  }

  public renderAndComposite(
    targetCtx: CanvasRenderingContext2D,
    input: ThreeWorldRenderInput
  ): void {
    const { width, height, shotStyle, paletteHexes, productName, heroImage } = input;
    const theme = resolveThemeColors(shotStyle, paletteHexes);

    if (!this.ensureInitialized(width, height)) {
      this.renderFallback2DPerspective(targetCtx, input, theme);
      return;
    }

    const renderer = this.renderer!;
    const scene = this.scene!;
    const camera = this.camera!;
    if (input.showNamasteCharacter) this.loadNamasteCharacter();
    if (this.namasteCharacter) {
      this.namasteCharacter.visible = Boolean(input.showNamasteCharacter);
    }

    if (this.canvas && (this.canvas.width !== width || this.canvas.height !== height)) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }

    // Refresh palette / shot style colors when switched
    const styleKey = `${shotStyle}|${paletteHexes.join(",")}`;
    if (styleKey !== this.lastStyleKey) {
      this.lastStyleKey = styleKey;
      scene.background = new THREE.Color(theme.bgHex);
      scene.fog = new THREE.FogExp2(theme.fogHex, theme.isLight ? 0.042 : 0.056);

      const primaryNum = parseHexNum(theme.primaryCss, 0x10b981);
      const accentNum = parseHexNum(theme.accentCss, 0x06b6d4);

      if (this.accentPointLight) this.accentPointLight.color.setHex(primaryNum);
      if (this.secondaryPointLight) this.secondaryPointLight.color.setHex(accentNum);
      if (this.ringOuter) (this.ringOuter.material as THREE.MeshBasicMaterial).color.setHex(primaryNum);
      if (this.ringInner) (this.ringInner.material as THREE.MeshBasicMaterial).color.setHex(accentNum);
      if (this.productFrameWire) (this.productFrameWire.material as THREE.LineBasicMaterial).color.setHex(accentNum);
      if (this.particles) {
        (this.particles.material as THREE.PointsMaterial).color.setHex(accentNum);
        (this.particles.material as THREE.PointsMaterial).blending = theme.isLight
          ? THREE.NormalBlending
          : THREE.AdditiveBlending;
      }

      if (this.gridPrimary) {
        scene.remove(this.gridPrimary);
        this.gridPrimary.dispose();
        const nextGrid = new THREE.GridHelper(
          28,
          34,
          theme.gridPrimaryHex,
          theme.gridSecondaryHex
        );
        nextGrid.position.y = -1.45;
        scene.add(nextGrid);
        this.gridPrimary = nextGrid;
      }

      this.satellites.forEach((sat, idx) => {
        const hex = parseHexNum(paletteHexes[idx % Math.max(1, paletteHexes.length)], accentNum);
        const mat = sat.material as THREE.MeshStandardMaterial;
        mat.color.setHex(hex);
        mat.emissive.setHex(hex);
      });
    }

    // Update hero holographic card texture only when brief or image changes
    const imgKey = `${productName}|${styleKey}|${heroImage?.src || ""}|${heroImage?.naturalWidth || 0}`;
    if (imgKey !== this.lastTextureKey && this.holoCanvas && this.holoTexture) {
      paintHoloBillboardCanvas(this.holoCanvas, productName, heroImage, theme);
      this.holoTexture.needsUpdate = true;
      this.lastTextureKey = imgKey;
    }

    // Beat-Choreographed 3D Motion
    const isVertical = height > width;
    const t = input.timeSec;
    const energy = input.audioEnergy;

    if (this.namasteCharacter) {
      this.namasteCharacter.position.x = isVertical ? -0.82 : -2.2;
    }

    // Position pedestal + holographic product billboard cleanly away from Stickman & Board
    const targetX = isVertical
      ? 0
      : input.beatIndex === 3
        ? 0.95
        : 2.05;
    const targetY = isVertical ? 1.15 : 0.12;
    this.stageGroup.position.x = targetX;
    this.stageGroup.position.y = isVertical ? 0.95 : 0;

    this.productGroup.position.x = targetX;
    this.productGroup.position.y = targetY + Math.sin(t * 2.1) * 0.1 + energy * 0.08;
    const targetRotY =
      isVertical
        ? Math.sin(t * 0.9) * 0.28
        : -0.24 + Math.sin(t * 0.85) * 0.18 + (input.beatIndex === 3 ? 0.16 : 0);
    this.productGroup.rotation.y = targetRotY;
    this.productGroup.rotation.x = Math.cos(t * 1.3) * 0.04;
    const beatScale = 1.0 + (input.beatIndex === 3 ? 0.08 * easeSoftLand(input.beatProgress) : 0) + energy * 0.04;
    this.productGroup.scale.setScalar(isVertical ? beatScale * 0.78 : beatScale * 0.92);

    // Rings pulse with audio & spin continuously
    if (this.ringOuter) {
      this.ringOuter.rotation.z = t * 0.75;
      this.ringOuter.scale.setScalar(1 + energy * 0.08);
    }
    if (this.ringInner) {
      this.ringInner.rotation.z = -t * 1.15;
    }

    // Architectural depth pillars sway slightly
    this.pillars.forEach((pillar, idx) => {
      pillar.position.y = 0.25 + Math.sin(t * 0.8 + idx * 1.1) * 0.22;
      pillar.rotation.y = t * 0.15 * (idx % 2 === 0 ? 1 : -1);
    });

    // Orbiting swatch crystals expand prominently in Beat 3 (Brand World)
    const orbitRadius = input.beatIndex === 2 ? 1.95 : 1.55;
    this.satellites.forEach((sat, idx) => {
      const ang = t * (0.9 + idx * 0.12) + (idx * Math.PI) / 2;
      sat.position.set(
        targetX + Math.cos(ang) * orbitRadius,
        targetY + Math.sin(ang * 1.4 + idx) * 0.65,
        Math.sin(ang) * 1.1
      );
      sat.rotation.x = t * 1.4 + idx;
      sat.rotation.y = t * 1.1;
    });

    // Volumetric particle drift
    if (this.particles) {
      this.particles.rotation.y = t * 0.08;
      this.particles.position.y = ((t * 0.35) % 1.4) - 0.7;
    }

    // Continuous 4-Beat Cinematic Camera Choreography
    if (isVertical) {
      camera.position.x = Math.sin(input.progress * Math.PI * 2) * 0.75;
      camera.position.y = 1.35 + Math.cos(t * 0.7) * 0.15;
      camera.position.z = 8.4 - easeSoftLand(input.progress) * 0.6;
      camera.lookAt(0, 0.2, 0);
    } else {
      const zoomShift = input.beatIndex === 3 ? -0.9 * easeSoftLand(input.beatProgress) : 0;
      camera.position.x = 0.25 + Math.sin(input.progress * Math.PI * 2) * 0.85;
      camera.position.y = 1.45 + Math.sin(t * 0.6) * 0.18;
      camera.position.z = 7.4 - input.beatIndex * 0.25 + zoomShift;
      camera.lookAt(0.25, 0.05, 0);
    }

    if (this.keyLight) {
      this.keyLight.position.x = Math.sin(t * 0.5) * 4.5;
    }

    renderer.render(scene, camera);
    if (this.canvas) {
      targetCtx.drawImage(this.canvas, 0, 0, width, height);
    }
  }

  /**
   * 3D-projected Canvas2D perspective stage fallback when WebGL is unavailable (e.g. jsdom).
   */
  private renderFallback2DPerspective(
    ctx: CanvasRenderingContext2D,
    input: ThreeWorldRenderInput,
    theme: StageThemeColors
  ): void {
    const { width, height, timeSec, heroImage, productName } = input;
    const isVertical = height > width;

    ctx.save();
    ctx.fillStyle = `#${theme.bgHex.toString(16).padStart(6, "0")}`;
    ctx.fillRect(0, 0, width, height);

    // Perspective horizon floor grid lines
    const horizonY = height * (isVertical ? 0.52 : 0.58);
    const vanishX = width * (isVertical ? 0.5 : 0.62);
    ctx.strokeStyle = theme.isLight ? "rgba(15,23,42,0.12)" : "rgba(16,185,129,0.22)";
    ctx.lineWidth = 1;

    for (let i = -10; i <= 10; i++) {
      ctx.beginPath();
      ctx.moveTo(vanishX + i * (width * 0.015), horizonY);
      ctx.lineTo(vanishX + i * (width * 0.14), height);
      ctx.stroke();
    }
    for (let r = 1; r <= 7; r++) {
      const frac = Math.pow(r / 7, 1.8);
      const y = horizonY + frac * (height - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // 3D Stage Product Monolith Showcase
    const cardW = width * (isVertical ? 0.48 : 0.26);
    const cardH = cardW * 1.24;
    const cx = width * (isVertical ? 0.5 : 0.78);
    const cy = height * (isVertical ? 0.28 : 0.45) + Math.sin(timeSec * 2.0) * 8;

    ctx.strokeStyle = theme.accentCss;
    ctx.lineWidth = 2;
    ctx.fillStyle = theme.isLight ? "#FFFFFF" : "#0F172A";
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 14);
    } else {
      ctx.rect(cx - cardW / 2, cy - cardH / 2, cardW, cardH);
    }
    ctx.fill();
    ctx.stroke();

    if (heroImage && heroImage.complete && heroImage.naturalWidth > 0) {
      try {
        ctx.drawImage(heroImage, cx - cardW / 2 + 8, cy - cardH / 2 + 8, cardW - 16, cardH - 44);
      } catch {
        // Ignore cross-origin draw failure in fallback mode
      }
    }

    ctx.fillStyle = theme.isLight ? "#0F172A" : "#FFFFFF";
    ctx.font = `700 ${Math.round(height * 0.024)}px Archivo, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(productName.toUpperCase().slice(0, 20), cx, cy + cardH / 2 - 14);
    ctx.restore();
  }

  public dispose(): void {
    if (this.holoTexture) this.holoTexture.dispose();
    if (this.gridPrimary) this.gridPrimary.dispose();
    if (this.particles) {
      this.particles.geometry.dispose();
      (this.particles.material as THREE.Material).dispose();
    }
    if (this.namasteCharacter) {
      this.namasteCharacter.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const material = object.material;
          (Array.isArray(material) ? material : [material]).forEach((entry) => entry.dispose());
        }
      });
    }
    if (this.renderer) this.renderer.dispose();
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.canvas = null;
  }
}
