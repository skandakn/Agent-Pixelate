/**
 * Articulated 2-Bone IK Stickman Explainer & Progressive Whiteboard Engine
 *
 * Distilled from starred repositories:
 * - JDhruv14/line-art-animation: Procedural walk cycles, reactive limbs, head gaze
 * - hi-nikola/hand-drawn-explainer-video-nikola: Dual semantic islands, expressive character choreography
 * - geeklee/srt-whiteboard-animation: Progressive ink-to-fill callout reveals
 * - JohnHeibel/ClaudeAnimationBase: Expressive squash-and-stretch, anticipation, acted poses
 * - NVIDIA/Audio2Face-3D: Audio-reactive mouth visemes synced with AnalyserNode
 */

import {
  CHARACTER_AVATARS,
  computeBlinkRatio,
  computeViseme,
  VisemeMouthState,
} from "@/lib/characterAnimation";
import type { CharacterAvatarId, CharacterPosition } from "@/types/campaign";

export interface Point2D {
  x: number;
  y: number;
}

export interface StickmanPoseInput {
  timeMs: number;
  progress: number; // 0..1 across loop
  beatIndex: number; // 0..3
  beatProgress: number; // 0..1 within current beat
  isSpeaking: boolean;
  audioEnergy: number; // 0..1
  avatarId: CharacterAvatarId;
  position: CharacterPosition;
  stageWidth: number;
  stageHeight: number;
  pointTarget: Point2D;
}

export type StickmanMood = "curious" | "explaining" | "presenting" | "celebrating";

export interface StickmanPose {
  rootX: number;
  groundY: number;
  scale: number;
  facing: 1 | -1;
  hip: Point2D;
  shoulder: Point2D;
  headCenter: Point2D;
  headRadius: number;
  headTiltRad: number;
  gazeTarget: Point2D;
  mood: StickmanMood;
  blink: number;
  viseme: VisemeMouthState;
  leftKnee: Point2D;
  leftFoot: Point2D;
  rightKnee: Point2D;
  rightFoot: Point2D;
  backElbow: Point2D;
  backHand: Point2D;
  frontElbow: Point2D;
  frontHand: Point2D;
  batonTip: Point2D | null;
  jumpLiftPx: number;
  scarfWavePhase: number;
}

export interface StickmanExplainerSceneInput {
  timeMs: number;
  progress: number;
  beatIndex: number;
  beatProgress: number;
  width: number;
  height: number;
  isLightGround: boolean;
  isSpeaking: boolean;
  audioEnergy: number;
  avatarId: CharacterAvatarId;
  position: CharacterPosition;
  productName: string;
  tagline: string;
  features: string[];
  targetAudience: string;
  platforms: string[];
  paletteHexes: string[];
  ctaText: string;
  activeSentence: string;
  primaryColor: string;
  accentColor: string;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function easeSoftLand(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 4);
}

/**
 * Analytical 2-Bone Inverse Kinematics Solver using the Law of Cosines.
 * Returns the intermediate hinge joint (elbow/knee) and clamped effector endpoint.
 */
export function solveTwoBoneIK(
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  len1: number,
  len2: number,
  invertBend = false
): { joint: Point2D; end: Point2D } {
  let dx = targetX - originX;
  let dy = targetY - originY;
  let dist = Math.hypot(dx, dy);

  if (dist < 0.0001) {
    dx = 1;
    dy = 0;
    dist = 1;
  }

  const maxReach = Math.max(0.01, len1 + len2 - 0.5);
  const minReach = Math.abs(len1 - len2) + 0.5;
  if (dist > maxReach) {
    dx *= maxReach / dist;
    dy *= maxReach / dist;
    dist = maxReach;
  } else if (dist < minReach) {
    dx *= minReach / dist;
    dy *= minReach / dist;
    dist = minReach;
  }

  const cosAngle = Math.max(
    -1,
    Math.min(1, (dist * dist + len1 * len1 - len2 * len2) / (2 * dist * len1))
  );
  const alpha = Math.acos(cosAngle);
  const baseAngle = Math.atan2(dy, dx);
  const jointAngle = invertBend ? baseAngle + alpha : baseAngle - alpha;

  const jointX = originX + len1 * Math.cos(jointAngle);
  const jointY = originY + len1 * Math.sin(jointAngle);

  return {
    joint: { x: jointX, y: jointY },
    end: { x: originX + dx, y: originY + dy },
  };
}

/**
 * Computes articulated whole-body pose for the current storytelling beat.
 */
export function computeStickmanPose(input: StickmanPoseInput): StickmanPose {
  const {
    timeMs,
    beatIndex,
    beatProgress,
    isSpeaking,
    audioEnergy,
    position,
    stageWidth,
    stageHeight,
    pointTarget,
  } = input;

  const isVertical = stageHeight > stageWidth;
  const scale = isVertical
    ? Math.max(0.65, stageHeight / 1280)
    : Math.max(0.62, stageHeight / 720);

  const groundY = stageHeight * (isVertical ? 0.88 : 0.82);
  const anchorOnRight = !isVertical && position === "pip_bottom_right" && beatIndex === 0 && false;
  void anchorOnRight;

  // Determine Stickman home X coordinate by layout & beat walk-in
  const homeX =
    isVertical
      ? stageWidth * 0.2
      : position === "pip_bottom_left" || position === "pip_bottom_right"
        ? stageWidth * 0.165
        : stageWidth * 0.18;

  const walkDurationFrac = beatIndex === 0 ? clamp01(beatProgress / 0.52) : 1;
  const rootX =
    beatIndex === 0
      ? lerp(-40 * scale, homeX, easeSoftLand(walkDurationFrac))
      : beatIndex === 2
        ? homeX + Math.sin(beatProgress * Math.PI) * (18 * scale)
        : homeX;

  const isWalking = beatIndex === 0 && beatProgress < 0.52;
  const strideCycle = timeMs * 0.011;

  // Skeletal segment proportions (scaled to stage height)
  const torsoLen = 84 * scale;
  const thighLen = 46 * scale;
  const shinLen = 46 * scale;
  const upperArmLen = 38 * scale;
  const lowerArmLen = 38 * scale;
  const headRadius = 24 * scale;

  // Celebration jump in Beat 4 (Beat index 3)
  let jumpLiftPx = 0;
  let mood: StickmanMood = "explaining";
  if (beatIndex === 0) {
    mood = "curious";
  } else if (beatIndex === 2) {
    mood = "presenting";
  } else if (beatIndex === 3) {
    mood = "celebrating";
    const hopPhase = clamp01((beatProgress - 0.12) / 0.52);
    jumpLiftPx = Math.sin(hopPhase * Math.PI) * (34 * scale);
  }

  // Secondary bobbing & vocal bounce
  const walkBob = isWalking ? Math.abs(Math.sin(strideCycle)) * (7 * scale) : 0;
  const idleBreath = Math.sin(timeMs * 0.0045) * (3.5 * scale);
  const speechBounce = isSpeaking ? audioEnergy * (5.5 * scale) : 0;

  const hipY = groundY - (thighLen + shinLen - 8 * scale) - walkBob - jumpLiftPx - speechBounce * 0.3;
  const hipX = rootX;

  // Expressive spine lean
  const torsoLeanX = isWalking
    ? 12 * scale
    : beatIndex === 1
      ? 9 * scale
      : beatIndex === 3
        ? -4 * scale
        : 5 * scale;
  const shoulder: Point2D = {
    x: hipX + torsoLeanX,
    y: hipY - torsoLen + idleBreath,
  };

  const headTiltRad =
    beatIndex === 0
      ? 0.08 * Math.sin(timeMs * 0.005)
      : beatIndex === 1
        ? -0.05 + audioEnergy * 0.06
        : beatIndex === 3
          ? -0.08
          : 0.05 * Math.sin(timeMs * 0.006);

  const headCenter: Point2D = {
    x: shoulder.x + torsoLeanX * 0.35,
    y: shoulder.y - headRadius - 8 * scale + speechBounce * 0.25,
  };

  // --- Lower Body IK (Walk Stride vs Explainer Stance vs Victory Hop) ---
  let leftFootTarget: Point2D;
  let rightFootTarget: Point2D;

  if (isWalking) {
    const strideW = 34 * scale;
    const stepH = 26 * scale;
    leftFootTarget = {
      x: rootX + Math.sin(strideCycle) * strideW,
      y: groundY - Math.max(0, Math.cos(strideCycle) * stepH),
    };
    rightFootTarget = {
      x: rootX + Math.sin(strideCycle + Math.PI) * strideW,
      y: groundY - Math.max(0, Math.cos(strideCycle + Math.PI) * stepH),
    };
  } else if (beatIndex === 3 && jumpLiftPx > 4 * scale) {
    leftFootTarget = { x: rootX - 24 * scale, y: groundY - jumpLiftPx * 0.75 };
    rightFootTarget = { x: rootX + 22 * scale, y: groundY - jumpLiftPx * 0.95 };
  } else {
    leftFootTarget = { x: rootX - 18 * scale, y: groundY };
    rightFootTarget = { x: rootX + 20 * scale, y: groundY };
  }

  const leftLegIK = solveTwoBoneIK(
    hipX - 4 * scale,
    hipY,
    leftFootTarget.x,
    leftFootTarget.y,
    thighLen,
    shinLen,
    false
  );
  const rightLegIK = solveTwoBoneIK(
    hipX + 4 * scale,
    hipY,
    rightFootTarget.x,
    rightFootTarget.y,
    thighLen,
    shinLen,
    false
  );

  // --- Upper Body IK (Wave -> Pointer Wand -> Presenting -> Victory Cheer) ---
  let backHandTarget: Point2D;
  let frontHandTarget: Point2D;
  let batonTip: Point2D | null = null;

  if (beatIndex === 0) {
    if (isWalking) {
      backHandTarget = {
        x: shoulder.x + Math.cos(strideCycle + Math.PI) * 28 * scale,
        y: shoulder.y + 38 * scale,
      };
      frontHandTarget = {
        x: shoulder.x + Math.cos(strideCycle) * 28 * scale,
        y: shoulder.y + 38 * scale,
      };
    } else {
      // Friendly wave at camera + showcase hand
      const waveOsc = Math.sin(timeMs * 0.015) * (16 * scale);
      backHandTarget = {
        x: shoulder.x - 24 * scale,
        y: hipY + 4 * scale,
      };
      frontHandTarget = {
        x: shoulder.x + 42 * scale + waveOsc * 0.5,
        y: headCenter.y - 16 * scale + waveOsc * 0.25,
      };
    }
  } else if (beatIndex === 1) {
    // Beat 2: Left hand resting or emphasizing rhythm; Right hand aims Pointer Baton directly at target
    const emph = Math.sin(timeMs * 0.01) * (10 * scale) * (0.4 + audioEnergy);
    backHandTarget = {
      x: shoulder.x - 28 * scale,
      y: shoulder.y + 36 * scale - emph,
    };

    const aimDx = pointTarget.x - shoulder.x;
    const aimDy = pointTarget.y - shoulder.y;
    const aimAngle = Math.atan2(aimDy, aimDx);
    const handDist = Math.min((upperArmLen + lowerArmLen) * 0.88, Math.max(46 * scale, Math.hypot(aimDx, aimDy) * 0.34));
    frontHandTarget = {
      x: shoulder.x + Math.cos(aimAngle) * handDist,
      y: shoulder.y + Math.sin(aimAngle) * handDist,
    };
  } else if (beatIndex === 2) {
    // Beat 3: Open two-hand explainer showcase
    const gesture = Math.sin(timeMs * 0.008) * (12 * scale);
    backHandTarget = {
      x: shoulder.x - 38 * scale,
      y: shoulder.y + 12 * scale - gesture * 0.6,
    };
    frontHandTarget = {
      x: shoulder.x + 56 * scale,
      y: shoulder.y - 8 * scale + gesture,
    };
  } else {
    // Beat 4: Joyful victory gesture toward CTA lockup
    const cheer = Math.sin(timeMs * 0.014) * (10 * scale);
    backHandTarget = {
      x: shoulder.x - 40 * scale,
      y: shoulder.y - 26 * scale + cheer,
    };
    frontHandTarget = {
      x: shoulder.x + 48 * scale,
      y: headCenter.y - 28 * scale - cheer,
    };
  }

  const backArmIK = solveTwoBoneIK(
    shoulder.x - 3 * scale,
    shoulder.y,
    backHandTarget.x,
    backHandTarget.y,
    upperArmLen,
    lowerArmLen,
    true
  );
  const frontArmIK = solveTwoBoneIK(
    shoulder.x + 3 * scale,
    shoulder.y,
    frontHandTarget.x,
    frontHandTarget.y,
    upperArmLen,
    lowerArmLen,
    false
  );

  if (beatIndex === 1) {
    // Extend glowing pointer wand cleanly from wrist direction toward feature card
    const wandLen = 54 * scale;
    const dirAngle = Math.atan2(
      pointTarget.y - frontArmIK.end.y,
      pointTarget.x - frontArmIK.end.x
    );
    batonTip = {
      x: frontArmIK.end.x + Math.cos(dirAngle) * wandLen,
      y: frontArmIK.end.y + Math.sin(dirAngle) * wandLen,
    };
  } else if (beatIndex === 3) {
    batonTip = {
      x: frontArmIK.end.x + 26 * scale,
      y: frontArmIK.end.y - 34 * scale,
    };
  }

  return {
    rootX,
    groundY,
    scale,
    facing: 1,
    hip: { x: hipX, y: hipY },
    shoulder,
    headCenter,
    headRadius,
    headTiltRad,
    gazeTarget: beatIndex === 1 ? pointTarget : { x: stageWidth * 0.65, y: headCenter.y },
    mood,
    blink: computeBlinkRatio(timeMs),
    viseme: computeViseme(timeMs, isSpeaking, audioEnergy),
    leftKnee: leftLegIK.joint,
    leftFoot: leftLegIK.end,
    rightKnee: rightLegIK.joint,
    rightFoot: rightLegIK.end,
    backElbow: backArmIK.joint,
    backHand: backArmIK.end,
    frontElbow: frontArmIK.joint,
    frontHand: frontArmIK.end,
    batonTip,
    jumpLiftPx,
    scarfWavePhase: timeMs * 0.008,
  };
}

function drawRoundedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

function drawLimbSegment(
  ctx: CanvasRenderingContext2D,
  a: Point2D,
  b: Point2D,
  c: Point2D,
  strokeStyle: string,
  outlineStyle: string,
  widthPx: number
): void {
  // Subtle silhouette rim so limb remains legible over any 3D particle/grid
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.strokeStyle = outlineStyle;
  ctx.lineWidth = widthPx + 4;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.stroke();

  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = widthPx;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.stroke();

  // Joint pivot highlight
  ctx.fillStyle = strokeStyle;
  ctx.beginPath();
  ctx.arc(b.x, b.y, widthPx * 0.58, 0, Math.PI * 2);
  ctx.fill();
}

function drawWhiteboardExplainerPanel(
  ctx: CanvasRenderingContext2D,
  input: StickmanExplainerSceneInput
): { pointTarget: Point2D; activeFeatureIdx: number } {
  const {
    width,
    height,
    beatIndex,
    beatProgress,
    isLightGround,
    productName,
    tagline,
    features,
    targetAudience,
    platforms,
    paletteHexes,
    ctaText,
    primaryColor,
    accentColor,
  } = input;

  const isVertical = height > width;
  const boardX = isVertical ? width * 0.36 : width * 0.29;
  const boardY = isVertical ? height * 0.49 : height * 0.21;
  const boardW = isVertical ? width * 0.58 : width * 0.35;
  const boardH = isVertical ? height * 0.27 : height * 0.53;

  const cardBg = isLightGround ? "rgba(255, 255, 255, 0.92)" : "rgba(10, 15, 28, 0.84)";
  const borderCol = isLightGround ? "rgba(24, 24, 27, 0.24)" : accentColor;
  const titleCol = isLightGround ? "#111827" : "#F8FAFC";
  const subCol = isLightGround ? "#475569" : "#CBD5E1";

  const enterScale = 0.94 + 0.06 * easeSoftLand(Math.min(1, beatProgress * 3.2));
  ctx.save();
  ctx.translate(boardX + boardW / 2, boardY + boardH / 2);
  ctx.scale(enterScale, enterScale);
  ctx.translate(-(boardX + boardW / 2), -(boardY + boardH / 2));

  // Glassmorphic Whiteboard Panel
  ctx.fillStyle = cardBg;
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 1.8;
  drawRoundedBox(ctx, boardX, boardY, boardW, boardH, 16);
  ctx.fill();
  ctx.stroke();

  // Top Header Strip inside Board
  const pad = Math.round(boardW * 0.06);
  ctx.fillStyle = primaryColor;
  ctx.font = `700 ${Math.round(height * 0.021)}px 'JetBrains Mono', monospace`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const beatHeaders = [
    "01 // PRODUCT DISCOVERY",
    "02 // KEY PRODUCT ADVANTAGES",
    "03 // AUDIENCE & BRAND DNA",
    "04 // READY TO LAUNCH",
  ];
  ctx.fillText(beatHeaders[beatIndex] || beatHeaders[0], boardX + pad, boardY + pad * 0.9);

  // Progressive divider ink draw (from srt-whiteboard-animation)
  const lineReveal = clamp01(beatProgress * 3.5);
  ctx.strokeStyle = primaryColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(boardX + pad, boardY + pad * 1.45);
  ctx.lineTo(boardX + pad + (boardW - pad * 2) * lineReveal, boardY + pad * 1.45);
  ctx.stroke();

  let pointTarget: Point2D = {
    x: boardX + boardW * 0.25,
    y: boardY + boardH * 0.45,
  };
  let activeFeatureIdx = 0;

  if (beatIndex === 0) {
    // Beat 1: Hook + Brand Headline + Explainer Summary
    ctx.fillStyle = titleCol;
    ctx.font = `900 ${Math.round(height * (isVertical ? 0.026 : 0.046))}px Archivo, sans-serif`;
    ctx.fillText(productName.toUpperCase().slice(0, 20), boardX + pad, boardY + boardH * 0.42);

    ctx.fillStyle = subCol;
    ctx.font = `500 ${Math.round(height * (isVertical ? 0.017 : 0.025))}px 'Hanken Grotesk', sans-serif`;
    const shortTag = tagline.slice(0, 44) + (tagline.length > 44 ? "…" : "");
    ctx.fillText(shortTag, boardX + pad, boardY + boardH * 0.62);

    // Animated highlight badge
    const pillReveal = easeOutBack(Math.max(0, (beatProgress - 0.35) / 0.45));
    if (pillReveal > 0.05) {
      ctx.fillStyle = accentColor;
      drawRoundedBox(ctx, boardX + pad, boardY + boardH * 0.74, boardW * 0.48 * Math.min(1, pillReveal), 30, 8);
      ctx.fill();
      ctx.fillStyle = "#09090B";
      ctx.font = `800 ${Math.round(height * 0.017)}px 'JetBrains Mono', monospace`;
      ctx.fillText("LIVE 3D WALKTHROUGH ->", boardX + pad + 12, boardY + boardH * 0.74 + 15);
    }

    pointTarget = { x: boardX + pad + 40, y: boardY + boardH * 0.45 };
  } else if (beatIndex === 1) {
    // Beat 2: Stickman sequentially points to top 3 extracted product features!
    const items = (features.length ? features : ["Studio Craft", "Instant Setup", "Built For Speed"]).slice(0, 3);
    activeFeatureIdx = Math.min(items.length - 1, Math.floor(beatProgress * items.length));

    const rowH = (boardH * 0.68) / items.length;
    items.forEach((feat, idx) => {
      const rx = boardX + pad;
      const ry = boardY + pad * 2.0 + idx * rowH;
      const rw = boardW - pad * 2;
      const rh = rowH - 10;
      const isActive = idx === activeFeatureIdx;
      const itemReveal = clamp01((beatProgress * items.length - idx * 0.65) * 1.8);
      if (itemReveal <= 0.02) return;

      ctx.save();
      ctx.globalAlpha = itemReveal;
      ctx.fillStyle = isActive
        ? isLightGround
          ? "rgba(16, 185, 129, 0.16)"
          : "rgba(16, 185, 129, 0.20)"
        : isLightGround
          ? "rgba(15, 23, 42, 0.04)"
          : "rgba(255, 255, 255, 0.05)";
      ctx.strokeStyle = isActive ? primaryColor : "rgba(148,163,184,0.28)";
      ctx.lineWidth = isActive ? 2.2 : 1;
      drawRoundedBox(ctx, rx, ry, rw, rh, 10);
      ctx.fill();
      ctx.stroke();

      // Animated check badge
      ctx.fillStyle = isActive ? primaryColor : subCol;
      drawRoundedBox(ctx, rx + 10, ry + rh / 2 - 11, 22, 22, 6);
      ctx.fill();
      ctx.fillStyle = "#09090B";
      ctx.font = `900 ${Math.round(height * 0.018)}px monospace`;
      ctx.textAlign = "center";
      ctx.fillText(`0${idx + 1}`, rx + 21, ry + rh / 2 + 1);

      ctx.textAlign = "left";
      ctx.fillStyle = isActive ? titleCol : subCol;
      ctx.font = `700 ${Math.round(height * (isVertical ? 0.015 : 0.022))}px 'Hanken Grotesk', sans-serif`;
      const trimmed = feat.slice(0, isVertical ? 22 : 30);
      ctx.fillText(trimmed, rx + 44, ry + rh / 2 + 1);
      ctx.restore();

      if (isActive) {
        pointTarget = { x: rx + 6, y: ry + rh / 2 };
      }
    });
  } else if (beatIndex === 2) {
    // Beat 3: Audience & Brand Swatch Diagram
    ctx.fillStyle = subCol;
    ctx.font = `600 ${Math.round(height * 0.019)}px 'JetBrains Mono', monospace`;
    ctx.fillText("TARGET AUDIENCE", boardX + pad, boardY + boardH * 0.34);

    ctx.fillStyle = titleCol;
    ctx.font = `800 ${Math.round(height * (isVertical ? 0.02 : 0.032))}px Archivo, sans-serif`;
    const audLabel = (targetAudience || "Modern Creators").slice(0, 32);
    ctx.fillText(audLabel, boardX + pad, boardY + boardH * 0.45);

    // Palette Orbs
    const swatches = (paletteHexes.length ? paletteHexes : [primaryColor, accentColor, "#F8FAFC"]).slice(0, 5);
    const orbStartX = boardX + pad + 18;
    const orbY = boardY + boardH * 0.66;
    swatches.forEach((hex, idx) => {
      const pop = easeOutBack(clamp01((beatProgress - idx * 0.08) * 3));
      const ox = orbStartX + idx * 46;
      ctx.fillStyle = hex;
      ctx.strokeStyle = titleCol;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ox, orbY, 16 * Math.min(1, pop), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    ctx.fillStyle = primaryColor;
    ctx.font = `700 ${Math.round(height * 0.018)}px 'JetBrains Mono', monospace`;
    ctx.fillText(
      (platforms.length ? platforms : ["Instagram", "LinkedIn"]).join(" · ").toUpperCase(),
      boardX + pad,
      boardY + boardH * 0.84
    );
    pointTarget = { x: boardX + pad + 80, y: orbY };
  } else {
    // Beat 4: Conversion CTA Monolith Lockup
    ctx.fillStyle = titleCol;
    ctx.font = `900 ${Math.round(height * (isVertical ? 0.024 : 0.044))}px Archivo, sans-serif`;
    ctx.fillText(productName.toUpperCase().slice(0, 18), boardX + pad, boardY + boardH * 0.4);

    ctx.fillStyle = subCol;
    ctx.font = `500 ${Math.round(height * 0.022)}px 'Hanken Grotesk', sans-serif`;
    ctx.fillText("Voice-Guided 3D Campaign Ready", boardX + pad, boardY + boardH * 0.56);

    const pulse = 1 + Math.sin(beatProgress * Math.PI * 4) * 0.03;
    const btnW = Math.min(boardW - pad * 2, 240) * pulse;
    const btnH = 44;
    ctx.fillStyle = primaryColor;
    drawRoundedBox(ctx, boardX + pad, boardY + boardH * 0.68, btnW, btnH, 12);
    ctx.fill();

    ctx.fillStyle = "#09090B";
    ctx.font = `900 ${Math.round(height * 0.02)}px 'JetBrains Mono', monospace`;
    ctx.textAlign = "center";
    ctx.fillText((ctaText || "LAUNCH CAMPAIGN ->").slice(0, 22), boardX + pad + btnW / 2, boardY + boardH * 0.68 + btnH / 2 + 1);
    ctx.textAlign = "left";
    pointTarget = { x: boardX + pad + btnW / 2, y: boardY + boardH * 0.68 };
  }

  ctx.restore();
  return { pointTarget, activeFeatureIdx };
}

function drawStickmanCharacter(
  ctx: CanvasRenderingContext2D,
  pose: StickmanPose,
  avatarId: CharacterAvatarId,
  isLightGround: boolean,
  accentColor: string
): void {
  const avatarCfg = CHARACTER_AVATARS[avatarId] || CHARACTER_AVATARS.maya;
  const charAccent = avatarCfg.themeColor || accentColor;
  const bodyStroke = isLightGround ? "#18181B" : "#F8FAFC";
  const bodyOutline = isLightGround ? "rgba(255,255,255,0.85)" : charAccent;
  const limbW = Math.max(4, Math.round(6.5 * pose.scale));

  ctx.save();

  // 1. Ground Contact Shadow Ellipse (squashes inversely with jump height)
  const shadowScale = clamp01(1 - pose.jumpLiftPx / 90);
  ctx.fillStyle = isLightGround ? "rgba(15,23,42,0.18)" : "rgba(0,0,0,0.48)";
  ctx.beginPath();
  ctx.ellipse(
    pose.rootX,
    pose.groundY + 5 * pose.scale,
    34 * pose.scale * shadowScale,
    8 * pose.scale * shadowScale,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // 2. Back Limbs (Leg + Back Arm)
  drawLimbSegment(ctx, pose.hip, pose.leftKnee, pose.leftFoot, bodyStroke, bodyOutline, limbW);
  drawLimbSegment(ctx, pose.shoulder, pose.backElbow, pose.backHand, bodyStroke, bodyOutline, limbW);

  // Back foot sneaker oval
  ctx.fillStyle = charAccent;
  ctx.beginPath();
  ctx.ellipse(pose.leftFoot.x + 6 * pose.scale, pose.leftFoot.y, 11 * pose.scale, 5.5 * pose.scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3. Secondary Motion Accessory: Trailing Scarf / Coat Ribbon (for Aria / Maya)
  if (avatarId === "aria" || avatarId === "maya") {
    ctx.strokeStyle = charAccent;
    ctx.lineWidth = 4.5 * pose.scale;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(pose.shoulder.x - 4 * pose.scale, pose.shoulder.y + 4 * pose.scale);
    ctx.lineTo(
      pose.shoulder.x - 28 * pose.scale,
      pose.shoulder.y + 18 * pose.scale + Math.sin(pose.scarfWavePhase) * 8 * pose.scale
    );
    ctx.stroke();
  }

  // 4. Spine / Torso
  drawLimbSegment(
    ctx,
    pose.hip,
    { x: (pose.hip.x + pose.shoulder.x) / 2, y: (pose.hip.y + pose.shoulder.y) / 2 },
    pose.shoulder,
    bodyStroke,
    bodyOutline,
    limbW + 1.5
  );

  // 5. Front Leg + Sneaker
  drawLimbSegment(ctx, pose.hip, pose.rightKnee, pose.rightFoot, bodyStroke, bodyOutline, limbW);
  ctx.fillStyle = charAccent;
  ctx.beginPath();
  ctx.ellipse(pose.rightFoot.x + 7 * pose.scale, pose.rightFoot.y, 11.5 * pose.scale, 5.5 * pose.scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // 6. Front Expressive Arm + Illuminated Pointer Baton
  drawLimbSegment(ctx, pose.shoulder, pose.frontElbow, pose.frontHand, bodyStroke, bodyOutline, limbW);
  ctx.fillStyle = charAccent;
  ctx.beginPath();
  ctx.arc(pose.frontHand.x, pose.frontHand.y, 5.5 * pose.scale, 0, Math.PI * 2);
  ctx.fill();

  if (pose.batonTip) {
    ctx.strokeStyle = charAccent;
    ctx.lineWidth = 3.2 * pose.scale;
    ctx.beginPath();
    ctx.moveTo(pose.frontHand.x, pose.frontHand.y);
    ctx.lineTo(pose.batonTip.x, pose.batonTip.y);
    ctx.stroke();

    // Glowing baton tip orb
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(pose.batonTip.x, pose.batonTip.y, 4.5 * pose.scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // 7. Expressive Head + Eyes Tracking Gaze + Lip-Synced Viseme Mouth
  const hx = pose.headCenter.x;
  const hy = pose.headCenter.y;
  const hr = pose.headRadius;

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(pose.headTiltRad);

  // Head silhouette & fill
  ctx.fillStyle = avatarId === "pixel" ? "#1E1E2E" : "#FFFFFF";
  ctx.strokeStyle = charAccent;
  ctx.lineWidth = 3.5 * pose.scale;
  if (avatarId === "pixel") {
    drawRoundedBox(ctx, -hr, -hr, hr * 2, hr * 2, 8 * pose.scale);
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, hr, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();

  // Avatar Signature Gear (Leo Headphones / Maya Visor / Pixel Antenna)
  if (avatarId === "leo") {
    ctx.strokeStyle = charAccent;
    ctx.lineWidth = 4 * pose.scale;
    ctx.beginPath();
    ctx.arc(0, 0, hr + 3 * pose.scale, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = charAccent;
    drawRoundedBox(ctx, -hr - 6 * pose.scale, -7 * pose.scale, 6 * pose.scale, 14 * pose.scale, 3);
    ctx.fill();
    drawRoundedBox(ctx, hr, -7 * pose.scale, 6 * pose.scale, 14 * pose.scale, 3);
    ctx.fill();
  } else if (avatarId === "maya") {
    ctx.fillStyle = "rgba(6, 182, 212, 0.28)";
    ctx.strokeStyle = charAccent;
    ctx.lineWidth = 2 * pose.scale;
    drawRoundedBox(ctx, -hr * 0.85, -hr * 0.45, hr * 1.7, hr * 0.48, 5);
    ctx.fill();
    ctx.stroke();
  }

  // Gaze-tracked Eyes & Blinking
  const gazeDx = Math.max(-2.5, Math.min(3.5, (pose.gazeTarget.x - hx) * 0.015));
  const gazeDy = Math.max(-2.2, Math.min(2.2, (pose.gazeTarget.y - hy) * 0.015));
  const eyeY = -hr * 0.16;
  const eyeSep = hr * 0.36;

  if (pose.blink > 0.65) {
    ctx.strokeStyle = avatarId === "pixel" ? "#EC4899" : "#0F172A";
    ctx.lineWidth = 2.4 * pose.scale;
    ctx.beginPath();
    ctx.moveTo(-eyeSep - 4 * pose.scale, eyeY);
    ctx.lineTo(-eyeSep + 4 * pose.scale, eyeY);
    ctx.moveTo(eyeSep - 4 * pose.scale, eyeY);
    ctx.lineTo(eyeSep + 4 * pose.scale, eyeY);
    ctx.stroke();
  } else {
    ctx.fillStyle = avatarId === "pixel" ? "#EC4899" : "#0F172A";
    ctx.beginPath();
    ctx.arc(-eyeSep + gazeDx, eyeY + gazeDy, 3.2 * pose.scale, 0, Math.PI * 2);
    ctx.arc(eyeSep + gazeDx, eyeY + gazeDy, 3.2 * pose.scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyebrows expressing mood
  ctx.strokeStyle = avatarId === "pixel" ? "#F472B6" : "#334155";
  ctx.lineWidth = 2.2 * pose.scale;
  const browLift = pose.mood === "celebrating" ? -3 * pose.scale : pose.mood === "curious" ? -1.5 * pose.scale : 0;
  ctx.beginPath();
  ctx.moveTo(-eyeSep - 4 * pose.scale, eyeY - 7 * pose.scale + browLift);
  ctx.lineTo(-eyeSep + 4 * pose.scale, eyeY - 8 * pose.scale + browLift);
  ctx.moveTo(eyeSep - 4 * pose.scale, eyeY - 8 * pose.scale + browLift);
  ctx.lineTo(eyeSep + 4 * pose.scale, eyeY - 7 * pose.scale + browLift);
  ctx.stroke();

  // Viseme Synced Mouth
  const mouthY = hr * 0.36;
  ctx.fillStyle = "#B91C1C";
  ctx.strokeStyle = "#991B1B";
  ctx.lineWidth = 2.2 * pose.scale;
  if (pose.viseme === "open_a") {
    ctx.beginPath();
    ctx.ellipse(0, mouthY, 5.5 * pose.scale, 4.2 * pose.scale, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (pose.viseme === "round_o") {
    ctx.beginPath();
    ctx.arc(0, mouthY, 3.8 * pose.scale, 0, Math.PI * 2);
    ctx.fill();
  } else if (pose.viseme === "wide_e") {
    drawRoundedBox(ctx, -6 * pose.scale, mouthY - 2.5 * pose.scale, 12 * pose.scale, 5 * pose.scale, 2);
    ctx.fill();
  } else if (pose.viseme === "smile" || pose.mood === "celebrating") {
    ctx.beginPath();
    ctx.arc(0, mouthY - 3 * pose.scale, 6 * pose.scale, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-4.5 * pose.scale, mouthY);
    ctx.lineTo(4.5 * pose.scale, mouthY);
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}

/**
 * Draws the synchronized Whiteboard Explainer Panel, Progressive Pointer Laser Beam,
 * Speech Callout Pill, and Articulated IK Stickman Presenter onto the composite canvas.
 */
export function drawStickmanExplainerScene(
  ctx: CanvasRenderingContext2D,
  input: StickmanExplainerSceneInput
): void {
  const boardRes = drawWhiteboardExplainerPanel(ctx, input);
  const pose = computeStickmanPose({
    timeMs: input.timeMs,
    progress: input.progress,
    beatIndex: input.beatIndex,
    beatProgress: input.beatProgress,
    isSpeaking: input.isSpeaking,
    audioEnergy: input.audioEnergy,
    avatarId: input.avatarId,
    position: input.position,
    stageWidth: input.width,
    stageHeight: input.height,
    pointTarget: boardRes.pointTarget,
  });

  // Connect Stickman's baton tip directly to pointed explainer item during Beat 2
  if (input.beatIndex === 1 && pose.batonTip) {
    ctx.save();
    ctx.strokeStyle = input.accentColor;
    ctx.lineWidth = 1.6;
    ctx.setLineDash?.([6, 5]);
    ctx.beginPath();
    ctx.moveTo(pose.batonTip.x, pose.batonTip.y);
    ctx.lineTo(boardRes.pointTarget.x, boardRes.pointTarget.y);
    ctx.stroke();
    ctx.setLineDash?.([]);

    ctx.fillStyle = input.accentColor;
    ctx.beginPath();
    ctx.arc(boardRes.pointTarget.x, boardRes.pointTarget.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawStickmanCharacter(
    ctx,
    pose,
    input.avatarId,
    input.isLightGround,
    input.accentColor
  );

  // Subtle Speech Bubble above Stickman when actively narrating Beat 1 or Beat 4
  if (input.isSpeaking && (input.beatIndex === 0 || input.beatIndex === 3)) {
    const label = input.beatIndex === 0 ? "Watch how it works!" : "Ready to launch!";
    const bx = Math.max(12, pose.headCenter.x - 52);
    const by = Math.max(54, pose.headCenter.y - pose.headRadius - 42);
    ctx.save();
    ctx.fillStyle = input.isLightGround ? "#18181B" : "#FFFFFF";
    drawRoundedBox(ctx, bx, by, 134, 24, 12);
    ctx.fill();
    ctx.fillStyle = input.isLightGround ? "#FFFFFF" : "#09090B";
    ctx.font = `700 ${Math.round(input.height * 0.016)}px 'Hanken Grotesk', sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, bx + 67, by + 12);
    ctx.restore();
  }
}
