"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileText,
  Layers,
  Loader2,
  Mic,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Smartphone,
  Sparkles,
  Square,
  Tv,
  User,
  Volume2,
  VolumeX,
  Workflow,
} from "lucide-react";
import {
  CampaignBrief,
  CampaignVideoAsset,
  CharacterAvatarId,
  CharacterPosition,
  ColorSwatch,
  StoryboardFrame,
  VideoAspectRatio,
  VideoPipelineOptions,
  VideoPipelinePreset,
  VideoPipelineRun,
  VideoShotStyle,
  VisualCreative,
} from "@/types/campaign";
import { cn, slugify } from "@/lib/utils";
import { synthesizeVoiceoverAudio } from "@/lib/campaignClient";
import { getPosterMetadataForBrief } from "@/lib/productImagery";
import { ThreeWorldStage } from "@/lib/threeWorldStage";
import { drawStickmanExplainerScene } from "@/lib/stickmanExplainer";
import {
  CHARACTER_AVATARS,
  CharacterRenderState,
  drawCharacterAvatar,
} from "@/lib/characterAnimation";

const SHOT_RECIPES: {
  id: VideoShotStyle;
  label: string;
  curve: string;
  tag: string;
}[] = [
    {
      id: "obsidian_cinema",
      label: "Obsidian Cinema",
      curve: "softLand · 720p · 24fps",
      tag: "bang-motion",
    },
    {
      id: "kinetic_type",
      label: "Kinetic Type",
      curve: "snapSettle · -0.045em",
      tag: "motionmaxxing",
    },
    {
      id: "luxury_editorial",
      label: "Luxury Editorial",
      curve: "velvetDrift · Gold",
      tag: "lemo-opuscar",
    },
    {
      id: "pulse_drop",
      label: "Pulse Drop",
      curve: "whipPush · 124 BPM",
      tag: "video-shotcraft",
    },
    {
      id: "vox_collage",
      label: "Vox Collage",
      curve: "halftone · Cutout",
      tag: "vox-director",
    },
    {
      id: "ink_press",
      label: "Ink Press",
      curve: "pressStamp · Swiss",
      tag: "video-shotcraft",
    },
    {
      id: "cyberpunk_neon",
      label: "Cyberpunk Neon",
      curve: "anamorphic · 2.39:1",
      tag: "video-shotcraft",
    },
    {
      id: "golden_hour_film",
      label: "Golden Hour 35mm",
      curve: "halation · 3200K",
      tag: "lemo-opuscar",
    },
    {
      id: "titanium_minimal",
      label: "Titanium Keynote",
      curve: "specular · 720p · 24fps",
      tag: "bang-motion",
    },
  ];

const DIRECTOR_BEATS = [
  { beat: "01", window: "0.0–3.0s", label: "Hook Walk-In", move: "Stickman entry & 3D orbit" },
  { beat: "02", window: "3.0–6.0s", label: "Product Explainer", move: "IK pointer & whiteboard proof" },
  { beat: "03", window: "6.0–9.0s", label: "Brand World", move: "Three.js palette & audience" },
  { beat: "04", window: "9.0–12.0s", label: "CTA Launch", move: "Hero push & celebration" },
];

type VoiceoverPresetId =
  | "auto"
  | "zira"
  | "michelle"
  | "emma"
  | "jenny"
  | "aria"
  | "sonia"
  | "clara";

const VOICEOVER_PRESETS: {
  id: VoiceoverPresetId;
  label: string;
  tag: string;
  desc: string;
}[] = [
    {
      id: "auto",
      label: "Adaptive Auto",
      tag: "Tone Matched",
      desc: "Auto-selects soft human female voice tailored to your story",
    },
    {
      id: "zira",
      label: "Ava // Soft Human",
      tag: "Warm & Natural",
      desc: "Warm, breathy human-like studio narrator for flagship spots",
    },
    {
      id: "michelle",
      label: "Michelle // Velvet Soft",
      tag: "Calm & Gentle",
      desc: "Soft-spoken, soothing luxury & lifestyle commercial cadence",
    },
    {
      id: "emma",
      label: "Emma // Conversational",
      tag: "Social UGC",
      desc: "Natural, expressive female creator voice for Reels & Shorts",
    },
    {
      id: "jenny",
      label: "Jenny // Friendly Warm",
      tag: "Comfort & Warm",
      desc: "Smooth, reassuring everyday brand storytelling voice",
    },
    {
      id: "aria",
      label: "Aria // Storyteller",
      tag: "Narrative",
      desc: "Poised, clear 4-act commercial narration",
    },
    {
      id: "sonia",
      label: "Sonia // Soft British",
      tag: "Editorial",
      desc: "Calm, refined UK studio voice for minimalist & luxury brands",
    },
    {
      id: "clara",
      label: "Clara // Studio Silk",
      tag: "Clean Studio",
      desc: "Clear, gentle product walkthrough & SaaS explainer voice",
    },
  ];

interface VideoStudioPlayerProps {
  campaignId: string | null;
  brief: CampaignBrief;
  palette?: ColorSwatch[];
  videos: CampaignVideoAsset[];
  creatives?: VisualCreative[];
  storyboard?: StoryboardFrame[];
  isLiveBackend: boolean;
  isRenderingCut: boolean;
  renderError: string | null;
  onRenderCustomCut: (
    aspectRatio: VideoAspectRatio,
    shotStyle: VideoShotStyle,
    voiceoverOptions?: {
      enableVoiceover?: boolean;
      voice?: string;
      voiceoverScript?: string;
      enableCharacter?: boolean;
      characterAvatar?: CharacterAvatarId;
      characterPosition?: CharacterPosition;
    }
  ) => void;
  videoPipelineRun?: VideoPipelineRun | null;
  isRunningVideoPipeline?: boolean;
  onRunVideoPipeline?: (options?: VideoPipelineOptions) => void;
}

function easeSoftLand(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 4);
}

function extractExplainerFeatures(brief: CampaignBrief, fallbackFeatures: string[]): string[] {
  const rawClauses = brief.productDescription
    .split(/[.;,\n]+/)
    .map((s) => s.replace(/^(with|featuring|for|and|plus)\s+/i, "").trim())
    .filter((s) => s.length >= 10 && s.length <= 44);
  const picked: string[] = [];
  for (const clause of rawClauses) {
    if (picked.length >= 3) break;
    picked.push(clause);
  }
  for (const fb of fallbackFeatures) {
    if (picked.length >= 3) break;
    if (!picked.some((p) => p.toLowerCase() === fb.toLowerCase())) {
      picked.push(fb);
    }
  }
  return picked.slice(0, 3);
}

export function VideoStudioPlayer({
  campaignId,
  brief,
  palette = [],
  videos,
  creatives = [],
  storyboard = [],
  isLiveBackend,
  isRenderingCut,
  renderError,
  onRenderCustomCut,
  videoPipelineRun = null,
  isRunningVideoPipeline = false,
  onRunVideoPipeline,
}: VideoStudioPlayerProps) {
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>("16:9");
  const [shotStyle, setShotStyle] = useState<VideoShotStyle>("obsidian_cinema");
  const [pipelinePreset, setPipelinePreset] = useState<VideoPipelinePreset>("social_duo");
  const [activeVideoIndex, setActiveVideoIndex] = useState(0);
  const [playerMode, setPlayerMode] = useState<"studio" | "mp4">(() =>
    videos.length > 0 ? "mp4" : "studio"
  );
  const [isPlayingCanvas, setIsPlayingCanvas] = useState(true);
  const [isRecordingWebm, setIsRecordingWebm] = useState(false);

  // Studio Player State
  const [showCaptions, setShowCaptions] = useState(true);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isSynthesizingAudio, setIsSynthesizingAudio] = useState(false);
  const [voiceSourceLabel, setVoiceSourceLabel] = useState<
    "idle" | "neural" | "speech"
  >("idle");
  const [isWebGLStage, setIsWebGLStage] = useState(false);

  // Character Animation, Stickman 3D World & Viseme Presenter State
  const [enableCharacter, setEnableCharacter] = useState(true);
  const [showPipOverlay, setShowPipOverlay] = useState(false);
  const [selectedAvatar, setSelectedAvatar] = useState<CharacterAvatarId>("maya");
  const [characterPosition, setCharacterPosition] = useState<CharacterPosition>("pip_bottom_right");

  // Voiceover & Soundstage State
  const [enableVoiceover, setEnableVoiceover] = useState(true);
  const [selectedVoice, setSelectedVoice] = useState<VoiceoverPresetId>("zira");
  const [showScriptDrawer, setShowScriptDrawer] = useState(false);
  const [isAuditioning, setIsAuditioning] = useState(false);

  const durationSec = aspectRatio === "9:16" ? 14 : 12;
  const durationMs = durationSec * 1000;

  const posterMeta = useMemo(() => getPosterMetadataForBrief(brief), [brief]);
  const explainerFeatures = useMemo(
    () => extractExplainerFeatures(brief, posterMeta.features),
    [brief, posterMeta.features]
  );
  const paletteHexes = useMemo(
    () => palette.map((s) => s.hex).filter(Boolean),
    [palette]
  );

  const defaultVoiceoverScript = useMemo(() => {
    const brand = brief.productName.trim() || "Agent Pixelate";
    const sentences = brief.productDescription
      .split(/[.!?]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const lead = sentences[0] || `${brand} redefines the everyday`;
    const audienceSegments = brief.targetAudience
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const aud = audienceSegments[0] || "modern creators";
    const cleanCta = posterMeta.ctaText.replace(/[→]+$/, "").trim();
    const fallbackCta = brief.brandTone.toLowerCase().includes("lux")
      ? "discover the collection"
      : "explore today";
    const ctaWords = (cleanCta ? cleanCta.toLowerCase() : fallbackCta)
      .split(/\s+/)
      .slice(0, 5);
    const ctaLine = `${ctaWords.join(" ")}.`;
    let remainingWords = Math.max(4, 20 - ctaWords.length);
    const narration: string[] = [];
    for (const sentence of [`Introducing ${brand}.`, lead, `Built for ${aud}.`]) {
      if (remainingWords <= 0) break;
      const words = sentence.split(/\s+/);
      if (words.length <= remainingWords) {
        narration.push(sentence);
        remainingWords -= words.length;
      } else {
        narration.push(`${words.slice(0, remainingWords).join(" ").replace(/[.!?]+$/, "")}.`);
        remainingWords = 0;
      }
    }
    return [...narration, ctaLine].join(" ");
  }, [brief, posterMeta.ctaText]);

  const [voiceoverScript, setVoiceoverScript] = useState("");
  useEffect(() => {
    setVoiceoverScript("");
    setActiveVideoIndex(0);
  }, [campaignId, brief.productName]);
  const effectiveScript = voiceoverScript.trim() || defaultVoiceoverScript;

  // Audio Engine Refs (Neural edge-tts + Web Audio AnalyserNode + MediaStreamDestination + SpeechSynthesis fallback)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const freqBinsRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const audioEnergyRef = useRef<number>(0);
  const lastCutIndexRef = useRef<number>(-1);
  const worldStageRef = useRef<ThreeWorldStage | null>(null);

  const playSceneFoleyCue = useCallback(() => {
    const ctx = audioCtxRef.current;
    if (!ctx || ctx.state !== "running" || isMuted) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.09);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.032 * volume, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    } catch {
      // Ignore procedural Foley failures cleanly
    }
  }, [isMuted, volume]);

  const stopSpeechNarration = useCallback(() => {
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        // Ignore teardown issues
      }
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    analyserRef.current = null;
    freqBinsRef.current = null;
    audioEnergyRef.current = 0;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsAuditioning(false);
    setIsSynthesizingAudio(false);
    setVoiceSourceLabel("idle");
  }, []);

  const speakViaWebSpeech = useCallback(
    async (scriptText: string, forceEnable: boolean): Promise<boolean> => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        return false;
      }
      if ((!enableVoiceover && !forceEnable) || (isMuted && !forceEnable)) {
        return false;
      }

      try {
        const synth = window.speechSynthesis;
        synth.cancel();

        let voices = synth.getVoices();
        if (voices.length === 0) {
          voices = await new Promise<SpeechSynthesisVoice[]>((resolve) => {
            let done = false;
            const finish = () => {
              if (done) return;
              done = true;
              resolve(synth.getVoices());
            };
            synth.addEventListener("voiceschanged", finish, { once: true });
            setTimeout(finish, 350);
          });
        }

        const utter = new SpeechSynthesisUtterance(scriptText);
        const female =
          voices.find((v) =>
            /ava|michelle|sonia|emma|zira|aria|jenny|samantha|hazel|susan|eva|libby|natasha|clara|victoria|karen|moira|tessa|fiona|veena|raveena|heera|kalpana|female|woman/i.test(
              v.name
            )
          ) ||
          voices.find(
            (v) =>
              !/david|mark|george|ryan|andrew|brian|steffan|guy|male|daniel|alex|fred/i.test(
                v.name
              )
          );
        if (female) utter.voice = female;
        utter.pitch = selectedVoice === "sonia" || selectedVoice === "michelle" ? 1.01 : 1.04;

        const speedOffset = selectedVoice === "emma" ? 0.98 : 0.95;
        utter.rate = Math.min(1.04, Math.max(0.88, playbackSpeed * speedOffset));
        utter.volume = volume;
        utter.onend = () => {
          setIsAuditioning(false);
          setVoiceSourceLabel("idle");
        };
        utter.onerror = () => {
          setIsAuditioning(false);
          setVoiceSourceLabel("idle");
        };

        setIsAuditioning(true);
        setVoiceSourceLabel("speech");
        synth.speak(utter);
        return true;
      } catch {
        return false;
      }
    },
    [enableVoiceover, isMuted, playbackSpeed, selectedVoice, volume]
  );

  // Real Cross-Platform Narration Engine: Neural Backend TTS -> AnalyserNode + Web Speech fallback
  const startSpeechNarration = useCallback(
    async (forceEnable = false) => {
      stopSpeechNarration();
      if ((!enableVoiceover && !forceEnable) || (isMuted && !forceEnable)) {
        return;
      }
      if (forceEnable) {
        setIsMuted(false);
      }

      setIsSynthesizingAudio(true);
      try {
        const audioBlob = await synthesizeVoiceoverAudio({
          text: effectiveScript,
          voice: selectedVoice,
          brandTone: brief.brandTone,
          speed: playbackSpeed,
        });

        if (audioBlob && typeof window !== "undefined") {
          const url = URL.createObjectURL(audioBlob);
          audioUrlRef.current = url;
          const audio = new Audio(url);
          audio.volume = volume;
          audio.playbackRate = playbackSpeed;
          audioRef.current = audio;

          // Attach Web Audio AnalyserNode for real frequency-driven lip-sync & waveform bars
          try {
            const AudioCtx =
              window.AudioContext ||
              (window as unknown as { webkitAudioContext?: typeof AudioContext })
                .webkitAudioContext;
            if (AudioCtx) {
              const ctx = audioCtxRef.current ?? new AudioCtx();
              audioCtxRef.current = ctx;
              if (ctx.state === "suspended") {
                await ctx.resume();
              }
              const source = ctx.createMediaElementSource(audio);
              const analyser = ctx.createAnalyser();
              analyser.fftSize = 64;
              source.connect(analyser);
              analyser.connect(ctx.destination);
              if (typeof ctx.createMediaStreamDestination === "function") {
                const dest = mediaDestRef.current ?? ctx.createMediaStreamDestination();
                mediaDestRef.current = dest;
                analyser.connect(dest);
              }
              analyserRef.current = analyser;
              freqBinsRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
            }
          } catch {
            // Even if Web Audio Analyser cannot attach, direct audio.play() still outputs sound
          }

          audio.onended = () => {
            stopSpeechNarration();
          };
          audio.onerror = () => {
            stopSpeechNarration();
          };

          setIsAuditioning(true);
          setVoiceSourceLabel("neural");
          await audio.play();
          return;
        }

        const spoke = await speakViaWebSpeech(effectiveScript, forceEnable);
        if (!spoke) {
          setIsAuditioning(false);
          setVoiceSourceLabel("idle");
        }
      } catch {
        const spoke = await speakViaWebSpeech(effectiveScript, forceEnable);
        if (!spoke) {
          setIsAuditioning(false);
          setVoiceSourceLabel("idle");
        }
      } finally {
        setIsSynthesizingAudio(false);
      }
    },
    [
      brief.brandTone,
      effectiveScript,
      enableVoiceover,
      isMuted,
      playbackSpeed,
      selectedVoice,
      speakViaWebSpeech,
      stopSpeechNarration,
      volume,
    ]
  );

  const handleAuditionVoiceover = useCallback(() => {
    if (isAuditioning || isSynthesizingAudio) {
      stopSpeechNarration();
    } else {
      // Unlock AudioContext synchronously within the user gesture for mobile Safari/Chrome
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = audioCtxRef.current ?? new AudioCtx();
          audioCtxRef.current = ctx;
          if (ctx.state === "suspended") void ctx.resume();
        }
      } catch {
        // Ignore AudioContext unlock issues
      }
      setEnableVoiceover(true);
      setIsMuted(false);
      setPlayerMode("studio");
      setIsPlayingCanvas(true);
      if (typeof performance !== "undefined") {
        seekOffsetMsRef.current = -performance.now() * playbackSpeed;
      }
      void startSpeechNarration(true);
    }
  }, [isAuditioning, isSynthesizingAudio, playbackSpeed, startSpeechNarration, stopSpeechNarration]);

  useEffect(() => {
    return () => {
      stopSpeechNarration();
      worldStageRef.current?.dispose();
      worldStageRef.current = null;
    };
  }, [stopSpeechNarration]);

  // Canvas & Video Refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const heroImageRef = useRef<HTMLImageElement | null>(null);
  const lastUiTimeRef = useRef<number>(-1);
  const seekOffsetMsRef = useRef<number>(0);

  useEffect(() => {
    const heroCreative = creatives[0];
    if (!heroCreative?.imageUrl) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (!cancelled) heroImageRef.current = img;
    };
    img.onerror = () => {
      // Skip setting tainted image if CORS fails
    };
    img.src = heroCreative.imageUrl;
    return () => {
      cancelled = true;
    };
  }, [creatives]);

  // 60fps Three.js 3D Stage + Articulated Stickman Explainer Engine
  const drawFrame = useCallback(
    (timestamp: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const rawTs = timestamp * playbackSpeed + seekOffsetMsRef.current;
      const effectiveTs = ((rawTs % durationMs) + durationMs) % durationMs;
      const progress = effectiveTs / durationMs;
      const roundedSec = Math.round(progress * durationSec * 4) / 4;
      if (roundedSec !== lastUiTimeRef.current) {
        lastUiTimeRef.current = roundedSec;
        setCurrentTimeSec(roundedSec);
      }

      const width = canvas.width;
      const height = canvas.height;
      const beatCount = DIRECTOR_BEATS.length;
      const scaledBeat = progress * beatCount;
      const beatIndex = Math.min(beatCount - 1, Math.floor(scaledBeat));
      const beatProgress = Math.max(0, Math.min(1, scaledBeat - beatIndex));
      const activeBeat = DIRECTOR_BEATS[beatIndex];
      const isLightGround = shotStyle === "vox_collage" || shotStyle === "ink_press";
      const pad = Math.round(width * 0.032);

      // Compute Audio / Speech Energy from Web Audio AnalyserNode (or smooth carrier cadence)
      const activeAnalyser = analyserRef.current;
      const freqBins = freqBinsRef.current;
      let currentAudioEnergy = 0;

      if (activeAnalyser && freqBins && isAuditioning) {
        activeAnalyser.getByteFrequencyData(freqBins);
        let energySum = 0;
        const binSampleCount = Math.min(24, freqBins.length);
        for (let i = 0; i < binSampleCount; i++) {
          energySum += freqBins[i] / 255;
        }
        currentAudioEnergy = Math.min(1, (energySum / Math.max(1, binSampleCount)) * 1.85);
        audioEnergyRef.current = currentAudioEnergy;
      } else {
        currentAudioEnergy = isPlayingCanvas || isAuditioning
          ? Math.max(0.18, Math.min(0.88, 0.45 + Math.sin(timestamp * 0.011) * 0.34))
          : 0.14;
        audioEnergyRef.current = currentAudioEnergy;
      }

      // 1. Render Continuous Three.js 3D Stage World (with seamless 2.5D perspective fallback)
      if (!worldStageRef.current) {
        worldStageRef.current = new ThreeWorldStage();
      }
      const worldStage = worldStageRef.current;
      worldStage.renderAndComposite(ctx, {
        timeSec: effectiveTs / 1000,
        progress,
        beatIndex,
        beatProgress,
        width,
        height,
        shotStyle,
        productName: brief.productName,
        paletteHexes,
        audioEnergy: currentAudioEnergy,
        heroImage: heroImageRef.current,
      });
      if (worldStage.isWebGLActive() !== isWebGLStage) {
        setIsWebGLStage(worldStage.isWebGLActive());
      }

      // 2. Subtle Edge Vignette for Text & Character Readability
      if (!isLightGround) {
        const edgeVignette = ctx.createRadialGradient(
          width / 2,
          height / 2,
          width * 0.24,
          width / 2,
          height / 2,
          width * 0.78
        );
        edgeVignette.addColorStop(0, "rgba(0,0,0,0.0)");
        edgeVignette.addColorStop(1, "rgba(0,0,0,0.54)");
        ctx.fillStyle = edgeVignette;
        ctx.fillRect(0, 0, width, height);
      }

      // 3. Top Broadcast Header Pill + Beat Indicator
      const accentColor =
        paletteHexes[2] ||
        CHARACTER_AVATARS[selectedAvatar]?.themeColor ||
        "#10B981";
      const primaryColor = paletteHexes[1] || "#10B981";

      ctx.save();
      ctx.fillStyle = isLightGround ? "rgba(255,255,255,0.86)" : "rgba(9,13,22,0.78)";
      ctx.strokeStyle = isLightGround ? "rgba(15,23,42,0.22)" : "rgba(255,255,255,0.16)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(pad, pad * 0.72, Math.min(width * 0.45, 360), 28, 14);
      } else {
        ctx.rect(pad, pad * 0.72, Math.min(width * 0.45, 360), 28);
      }
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isLightGround ? "#0F172A" : accentColor;
      ctx.font = `700 ${Math.round(height * 0.019)}px 'JetBrains Mono', monospace`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(
        `BEAT ${activeBeat.beat} // ${activeBeat.label.toUpperCase()}`,
        pad + 14,
        pad * 0.72 + 14
      );
      ctx.restore();

      // Film Gate Corner Brackets
      const bLen = 14;
      ctx.strokeStyle = isLightGround ? "rgba(15,23,42,0.28)" : "rgba(16,185,129,0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(pad, pad + bLen); ctx.lineTo(pad, pad); ctx.lineTo(pad + bLen, pad);
      ctx.moveTo(width - pad - bLen, pad); ctx.lineTo(width - pad, pad); ctx.lineTo(width - pad, pad + bLen);
      ctx.moveTo(pad, height - pad - bLen); ctx.lineTo(pad, height - pad); ctx.lineTo(pad + bLen, height - pad);
      ctx.moveTo(width - pad - bLen, height - pad); ctx.lineTo(width - pad, height - pad); ctx.lineTo(width - pad, height - pad - bLen);
      ctx.stroke();

      // 4. Articulated 2-Bone IK Stickman Explainer & Progressive Whiteboard Stage
      const sentences = effectiveScript.split(/[.!?]/).filter((s) => s.trim());
      const activeSentence =
        sentences[beatIndex % Math.max(1, sentences.length)]?.trim() ||
        effectiveScript.slice(0, 68);

      // Never replace the stickman video presenter with the interactive sidebar model.
      const showLegacyCharacter = enableCharacter;
      if (showLegacyCharacter) {
        drawStickmanExplainerScene(ctx, {
          timeMs: effectiveTs,
          progress,
          beatIndex,
          beatProgress,
          width,
          height,
          isLightGround,
          isSpeaking: isPlayingCanvas || isAuditioning,
          audioEnergy: currentAudioEnergy,
          avatarId: selectedAvatar,
          position: characterPosition,
          productName: brief.productName,
          tagline: storyboard[beatIndex]?.captionOverlay || posterMeta.tagline,
          features: explainerFeatures,
          targetAudience: brief.targetAudience,
          platforms: brief.platforms,
          paletteHexes: paletteHexes.length ? paletteHexes : [primaryColor, accentColor, "#F8FAFC"],
          ctaText: posterMeta.ctaText,
          activeSentence,
          primaryColor,
          accentColor,
        });
      }

      // Optional Classic Corner PiP Presenter Card Overlay
      if (showLegacyCharacter && showPipOverlay) {
        const charW = Math.round(width * 0.25);
        const charH = Math.round(height * 0.19);
        const charX =
          characterPosition === "pip_bottom_left"
            ? pad + 12
            : width - pad - charW - 12;
        const charY = height - pad - charH - 22;
        const charState: CharacterRenderState = {
          timeMs: effectiveTs,
          isSpeaking: isPlayingCanvas || isAuditioning,
          audioEnergy: Math.max(0.2, currentAudioEnergy),
          currentPhrase: activeSentence,
          avatarId: selectedAvatar,
          position: characterPosition,
        };
        drawCharacterAvatar(ctx, { x: charX, y: charY, width: charW, height: charH }, charState);
      }

      // 5. Synchronized Top Broadcast Subtitles (clear of Stickman & Whiteboard)
      if (showCaptions && enableVoiceover) {
        ctx.save();
        const trimmedCaption =
          activeSentence.length > 70 ? `${activeSentence.slice(0, 67).trim()}…` : activeSentence;

        const subY = Math.round(height * 0.088);
        ctx.font = `600 ${Math.round(height * 0.025)}px 'Hanken Grotesk', sans-serif`;
        const metrics = ctx.measureText(trimmedCaption);
        const subW = Math.min(width - pad * 2, metrics.width + 36);
        const subH = Math.round(height * 0.044);

        ctx.fillStyle = "rgba(0, 0, 0, 0.80)";
        ctx.strokeStyle = "rgba(255, 255, 255, 0.20)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (typeof ctx.roundRect === "function") {
          ctx.roundRect((width - subW) / 2, subY, subW, subH, 8);
        } else {
          ctx.rect((width - subW) / 2, subY, subW, subH);
        }
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#FFDD00";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(trimmedCaption, width / 2, subY + subH / 2);
        ctx.restore();
      }

      // 6. Live Audio Waveform Visualizer Bars + Scene Cut Foley
      if (beatIndex !== lastCutIndexRef.current) {
        if (lastCutIndexRef.current !== -1 && isPlayingCanvas) {
          playSceneFoleyCue();
        }
        lastCutIndexRef.current = beatIndex;
      }

      ctx.save();
      const numBars = 24;
      const barTotalW = width * 0.28;
      const barW = barTotalW / numBars - 2;
      const startX = width / 2 - barTotalW / 2;
      const barBaseY = height - pad * 0.45 - 8;

      if (activeAnalyser && freqBins && isAuditioning) {
        for (let i = 0; i < numBars; i++) {
          const binVal = freqBins[Math.min(freqBins.length - 1, i)] / 255;
          const barH = 4 + binVal * (height * 0.042);
          ctx.fillStyle = `rgba(16, 185, 129, ${(0.45 + binVal * 0.55).toFixed(2)})`;
          ctx.fillRect(startX + i * (barW + 2), barBaseY - barH, barW, barH);
        }
      } else {
        for (let i = 0; i < numBars; i++) {
          const energy = Math.abs(
            Math.sin(timestamp * 0.008 + i * 0.4) * Math.cos(timestamp * 0.004 + i * 0.2)
          );
          const amplitude = isAuditioning || isPlayingCanvas ? energy : energy * 0.22;
          const barH = 3 + amplitude * (height * 0.036);
          ctx.fillStyle = `rgba(16, 185, 129, ${(0.4 + amplitude * 0.55).toFixed(2)})`;
          ctx.fillRect(startX + i * (barW + 2), barBaseY - barH, barW, barH);
        }
      }
      ctx.restore();

      // 7. Broadcast Progress Bar
      ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
      ctx.fillRect(0, height - 5, width, 5);
      ctx.fillStyle = "#FF0000";
      ctx.fillRect(0, height - 5, width * progress, 5);

      ctx.fillStyle = "#FF0000";
      ctx.beginPath();
      ctx.arc(width * progress, height - 2.5, 4, 0, Math.PI * 2);
      ctx.fill();

      if (isPlayingCanvas) {
        animFrameRef.current = requestAnimationFrame(drawFrame);
      }
    },
    [
      brief,
      characterPosition,
      durationMs,
      durationSec,
      effectiveScript,
      enableCharacter,
      enableVoiceover,
      explainerFeatures,
      isAuditioning,
      isPlayingCanvas,
      isWebGLStage,
      paletteHexes,
      playSceneFoleyCue,
      playbackSpeed,
      posterMeta.ctaText,
      posterMeta.tagline,
      selectedAvatar,
      shotStyle,
      showCaptions,
      showPipOverlay,
      storyboard,
    ]
  );

  const activeVideo = videos[activeVideoIndex] ?? videos[0];
  const prevVideoCountRef = useRef(videos.length);

  useEffect(() => {
    if (videos.length > prevVideoCountRef.current) {
      setActiveVideoIndex(videos.length - 1);
      setPlayerMode("mp4");
    } else if (videos.length === 0) {
      setActiveVideoIndex(0);
      setPlayerMode("studio");
    }
    prevVideoCountRef.current = videos.length;
  }, [videos.length]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
      audioRef.current.playbackRate = playbackSpeed;
    }
    if (playerMode === "mp4" && activeVideo) {
      stopSpeechNarration();
      const vid = videoRef.current;
      if (vid) {
        vid.playbackRate = playbackSpeed;
        vid.volume = volume;
        vid.muted = isMuted;
      }
      return;
    }
    if (isPlayingCanvas) {
      animFrameRef.current = requestAnimationFrame(drawFrame);
    } else {
      // Draw a static frame when paused so avatar / subtitle toggles update visibly
      animFrameRef.current = requestAnimationFrame(drawFrame);
    }
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [drawFrame, isPlayingCanvas, playerMode, activeVideo, playbackSpeed, volume, isMuted, stopSpeechNarration]);

  const togglePlayback = () => {
    if (playerMode === "mp4" && videoRef.current) {
      stopSpeechNarration();
      if (videoRef.current.paused) {
        videoRef.current.muted = isMuted;
        void videoRef.current.play().catch(() => {
          // If unmuted autoplay is blocked, play cleanly muted and allow user to unmute
          if (videoRef.current) {
            videoRef.current.muted = true;
            void videoRef.current.play();
          }
        });
        setIsPlayingCanvas(true);
      } else {
        videoRef.current.pause();
        setIsPlayingCanvas(false);
      }
      return;
    }
    if (isPlayingCanvas) {
      stopSpeechNarration();
      setIsPlayingCanvas(false);
    } else {
      setIsPlayingCanvas(true);
      if (enableVoiceover && !isMuted) {
        void startSpeechNarration(true);
      }
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const pct = Math.max(0, Math.min(1, clickX / rect.width));
    if (playerMode === "mp4" && videoRef.current && videoRef.current.duration) {
      videoRef.current.currentTime = pct * videoRef.current.duration;
    } else {
      seekOffsetMsRef.current = pct * durationMs - performance.now() * playbackSpeed;
    }
    setCurrentTimeSec(Math.round(pct * durationSec * 10) / 10);
  };

  const handleRecordClientWebm = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setIsRecordingWebm(true);
    try {
      setPlayerMode("studio");
      setIsPlayingCanvas(true);
      if (typeof performance !== "undefined") {
        seekOffsetMsRef.current = -performance.now() * playbackSpeed;
      }
      if (enableVoiceover && !isMuted && !isAuditioning) {
        void startSpeechNarration(true);
      }

      const canvasStream = canvas.captureStream(30);
      const audioTracks = mediaDestRef.current?.stream.getAudioTracks() ?? [];
      const combinedStream =
        audioTracks.length > 0
          ? new MediaStream([...canvasStream.getVideoTracks(), ...audioTracks])
          : canvasStream;

      const mimeType =
        typeof MediaRecorder.isTypeSupported === "function" &&
          MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
          ? "video/webm;codecs=vp9,opus"
          : "video/webm";

      const recorder = new MediaRecorder(combinedStream, { mimeType });
      const chunks: Blob[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: "video/webm" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${slugify(brief.productName)}-3d-stickman-explainer.webm`;
        a.click();
        URL.revokeObjectURL(url);
        setIsRecordingWebm(false);
      };

      recorder.start();
      setTimeout(() => {
        if (recorder.state !== "inactive") recorder.stop();
      }, 8000);
    } catch {
      setIsRecordingWebm(false);
    }
  };

  const selectedRecipe = SHOT_RECIPES.find((r) => r.id === shotStyle) ?? SHOT_RECIPES[0];
  const pipelineStages = videoPipelineRun?.stages ?? [
    { stageId: "director_plan", label: "Director Plan", ownerAgent: "@visual_pixelate", sponsorTag: "Lyzr + Finch", status: isRunningVideoPipeline ? "running" : "pending", durationMs: 0, detail: "AI brand choreography" },
    { stageId: "audio_mastering", label: "Voice & Foley", ownerAgent: "@visual_pixelate", sponsorTag: "AdaL Cache", status: "pending", durationMs: 0, detail: "Shared TTS + SFX stem" },
    { stageId: "parallel_render", label: "Multi-Format Encode", ownerAgent: "@orchestrator_pixelate", sponsorTag: "BAND Mesh", status: "pending", durationMs: 0, detail: "Parallel 16:9 / 9:16" },
    { stageId: "agent37_qa", label: "Sandbox QA", ownerAgent: "@critic_pixelate", sponsorTag: "Agent37", status: "pending", durationMs: 0, detail: "Container & stream audit" },
    { stageId: "publish_assets", label: "Publish Cuts", ownerAgent: "@orchestrator_pixelate", sponsorTag: "BAND Room", status: "pending", durationMs: 0, detail: "Storefront ready" },
  ];

  const handleTriggerPipeline = () => {
    onRunVideoPipeline?.({
      preset: pipelinePreset,
      shotStyle: "auto",
      enableVoiceover,
      voice: selectedVoice,
      voiceoverScript: effectiveScript,
      enableCharacter,
      characterAvatar: "auto",
      characterPosition,
    });
  };

  return (
    <div className="space-y-4 font-sans">
      {/* Top On-Demand Render Video Bar (shown only inside Video Studio) */}
      <div
        data-testid="video-studio-render-bar"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/[0.08] bg-[#FBFBFD] px-4 py-2.5 shadow-sm"
      >
        <div className="flex flex-col">
          <span className="text-xs font-semibold text-[#1D1D1F]">
            Render Video ({aspectRatio})
          </span>
          <span className="font-mono text-[11px] text-neutral-500">
            {isLiveBackend && campaignId
              ? `${selectedRecipe.label} · 720p HD · 24fps · 3D Three.js World · ${enableCharacter ? `Stickman Host ${selectedAvatar.toUpperCase()}` : "No Host"} · ${enableVoiceover ? "Voiceover ON" : "Muted"}`
              : "60fps Three.js 3D Stage + Stickman Explainer with WebM audio capture"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {playerMode === "studio" && (
            <button
              type="button"
              disabled={isRecordingWebm}
              onClick={handleRecordClientWebm}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.1] bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 transition disabled:opacity-50"
            >
              {isRecordingWebm ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>RECORDING 8S 3D WEBM...</span>
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" />
                  <span>Capture 3D .WEBM</span>
                </>
              )}
            </button>
          )}
          {isLiveBackend && campaignId ? (
            <button
              type="button"
              disabled={isRenderingCut || isRunningVideoPipeline}
              title={isRunningVideoPipeline ? "The active video pipeline is already rendering this campaign." : undefined}
              onClick={() =>
                onRenderCustomCut(aspectRatio, shotStyle, {
                  enableVoiceover,
                  voice: selectedVoice,
                  voiceoverScript: effectiveScript,
                  enableCharacter,
                  characterAvatar: selectedAvatar,
                  characterPosition,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-full bg-neutral-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 shadow-sm transition disabled:opacity-50"
            >
              {isRenderingCut ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>RENDERING MP4...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5 text-[#10B981]" />
                  <span>
                    Render Video ({aspectRatio} MP4){enableCharacter ? ` + Host ${selectedAvatar.toUpperCase()}` : ""}
                  </span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={isRecordingWebm}
              onClick={handleRecordClientWebm}
              className="inline-flex items-center gap-1.5 rounded-full bg-neutral-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 shadow-sm transition disabled:opacity-50"
            >
              {isRecordingWebm ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>RECORDING 5S WEBM...</span>
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" />
                  <span>SAVE 3D .WEBM</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Automated 5-Stage Multi-Format Video Pipeline */}
      {onRunVideoPipeline && (
        <div
          data-testid="video-automation-pipeline"
          className="space-y-2.5 rounded-xl border border-emerald-200/90 bg-gradient-to-r from-[#ECFDF5]/80 via-white to-[#F0FDFA]/80 px-4 py-3 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#059669] text-white">
                <Workflow className="h-3.5 w-3.5" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-[#1D1D1F]">
                    Automated Video Pipeline
                  </span>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                    {videoPipelineRun?.status === "completed"
                      ? `QA ${videoPipelineRun.qaScore}/100 · ${videoPipelineRun.totalDurationMs}ms`
                      : isRunningVideoPipeline
                        ? "EXECUTING 5 STAGES"
                        : "5-Stage Batch"}
                  </span>
                </div>
                <p className="text-[11px] text-neutral-500">
                  {videoPipelineRun?.directorRationale ||
                    "Auto-picks style, voiceover & host, shares 1x TTS cache, renders 16:9 + 9:16 in parallel & verifies MP4 containers."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Automated Video Pipeline Preset"
                value={pipelinePreset}
                onChange={(e) => setPipelinePreset(e.target.value as VideoPipelinePreset)}
                className="rounded-full border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-800 outline-none hover:border-emerald-400"
              >
                <option value="social_duo">YouTube + Shorts Duo (16:9 + 9:16)</option>
                <option value="ab_suite">A/B 3-Cut Suite (+ Variant)</option>
                <option value="youtube_master">YouTube Cinema Master (16:9)</option>
                <option value="shorts_vertical">Reels / Shorts Vertical (9:16)</option>
              </select>

              <button
                type="button"
                data-testid="run-video-pipeline-btn"
                disabled={isRunningVideoPipeline || isRenderingCut}
                onClick={handleTriggerPipeline}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#059669] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#047857] disabled:opacity-50"
              >
                {isRunningVideoPipeline ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>RUNNING PIPELINE...</span>
                  </>
                ) : (
                  <>
                    <Layers className="h-3.5 w-3.5" />
                    <span>Run Auto Pipeline</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 5-Stage Execution Strip */}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
            {pipelineStages.map((stage, idx) => {
              const isDone = stage.status === "completed";
              const isActive = stage.status === "running";
              const isErr = stage.status === "failed";
              return (
                <div
                  key={stage.stageId}
                  className={cn(
                    "rounded-lg border px-2.5 py-1.5 text-[10px] transition",
                    isDone
                      ? "border-emerald-200 bg-white text-emerald-950"
                      : isActive
                        ? "border-[#0071E3] bg-sky-50 text-sky-950"
                        : isErr
                          ? "border-red-200 bg-red-50 text-red-900"
                          : "border-black/[0.06] bg-white/70 text-neutral-500"
                  )}
                >
                  <div className="flex items-center justify-between gap-1 font-semibold">
                    <span className="truncate">
                      {idx + 1}. {stage.label}
                    </span>
                    {isDone ? (
                      <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" />
                    ) : isActive ? (
                      <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[#0071E3]" />
                    ) : null}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between font-mono text-[9px] text-neutral-500">
                    <span className="truncate">{stage.sponsorTag}</span>
                    {stage.durationMs > 0 && <span>{stage.durationMs}ms</span>}
                  </div>
                </div>
              );
            })}
          </div>

          {/* QA-Audited Output Cut Chips */}
          {videoPipelineRun && videoPipelineRun.cuts.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {videoPipelineRun.cuts.map((cut, idx) => {
                const kb = cut.fileSizeBytes > 0 ? `${Math.round(cut.fileSizeBytes / 1024)} KB` : "3D Stage";
                return (
                  <button
                    key={cut.video.id || `${cut.aspectRatio}_${idx}`}
                    type="button"
                    onClick={() => {
                      setAspectRatio(cut.aspectRatio);
                      setShotStyle(cut.shotStyle);
                      const matchIdx = videos.findIndex((v) => v.id === cut.video.id);
                      if (matchIdx >= 0 && cut.video.videoUrl) {
                        setActiveVideoIndex(matchIdx);
                        setPlayerMode("mp4");
                      } else {
                        setPlayerMode("studio");
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 font-mono text-[10px] font-medium text-emerald-900 hover:bg-emerald-50 transition"
                  >
                    <CheckCircle2 className="h-2.5 w-2.5 text-emerald-600" />
                    <span>
                      {cut.cutRole === "ab_variant" ? "A/B" : cut.aspectRatio} · {cut.shotStyle} ({kb}) · QA {cut.qaScore}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {renderError && (
        <p className="font-mono text-xs font-bold text-red-500">{renderError}</p>
      )}

      {/* 0. Studio Mode / Format / Shot Recipe Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-[#FBFBFD] px-3.5 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {videos.length > 0 && (
            <div className="mr-2 flex rounded-full bg-neutral-200/80 p-0.5">
              <button
                type="button"
                onClick={() => setPlayerMode("studio")}
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[11px] font-medium transition",
                  playerMode === "studio"
                    ? "bg-neutral-900 text-white shadow-sm"
                    : "text-neutral-600 hover:text-neutral-900"
                )}
              >
                Avatar Director Stage
              </button>
              <button
                type="button"
                onClick={() => setPlayerMode("mp4")}
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[11px] font-medium transition",
                  playerMode === "mp4"
                    ? "bg-neutral-900 text-white shadow-sm"
                    : "text-neutral-600 hover:text-neutral-900"
                )}
              >
                MP4 Render ({videos.length})
              </button>
            </div>
          )}

          {/* Aspect Ratio Switch */}
          <button
            type="button"
            onClick={() => setAspectRatio("16:9")}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition",
              aspectRatio === "16:9"
                ? "border-neutral-900 bg-neutral-900 text-white"
                : "border-black/[0.08] bg-white text-neutral-600 hover:bg-neutral-50"
            )}
          >
            <Monitor className="h-3 w-3" />
            <span>16:9 YouTube</span>
          </button>
          <button
            type="button"
            onClick={() => setAspectRatio("9:16")}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition",
              aspectRatio === "9:16"
                ? "border-neutral-900 bg-neutral-900 text-white"
                : "border-black/[0.08] bg-white text-neutral-600 hover:bg-neutral-50"
            )}
          >
            <Smartphone className="h-3 w-3" />
            <span>9:16 Shorts</span>
          </button>
        </div>

        {/* Shot Recipe Picker */}
        <div className="flex items-center gap-1.5">
          <Tv className="h-3.5 w-3.5 text-neutral-400" />
          <select
            aria-label="Motion Shot Style"
            value={shotStyle}
            onChange={(e) => setShotStyle(e.target.value as VideoShotStyle)}
            className="rounded-full border border-black/[0.08] bg-white px-2.5 py-0.5 text-[11px] font-medium text-neutral-700 outline-none hover:border-neutral-400"
          >
            {SHOT_RECIPES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label} ({r.curve})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Multiple Rendered MP4 Selector */}
      {playerMode === "mp4" && videos.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {videos.map((v, idx) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setActiveVideoIndex(idx)}
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[11px] font-medium transition",
                  idx === activeVideoIndex
                    ? "bg-emerald-700 text-white"
                    : "bg-white text-emerald-900 border border-emerald-200 hover:bg-emerald-100"
                )}
              >
                Cut #{idx + 1} · {v.aspectRatio}
              </button>
            ))}
          </div>
          {activeVideo?.videoUrl && (
            <a
              href={activeVideo.videoUrl}
              download={`${slugify(brief.productName)}-${activeVideo.aspectRatio}.mp4`}
              className="inline-flex items-center gap-1 rounded-full bg-neutral-900 px-3 py-1 text-[11px] font-medium text-white hover:bg-black"
            >
              <Download className="h-3 w-3" />
              <span>Download MP4</span>
            </a>
          )}
        </div>
      )}

      {/* 1. Studio Monitor Player Shell */}
      <div className="overflow-hidden rounded-xl border border-black/10 bg-[#0F0F12] text-white shadow-xl">
        {/* Clean Commercial Broadcast Top Header (no fake social counters/chrome) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#16161C] px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#10B981] text-black shadow-md">
              <Play className="h-4 w-4 fill-black" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-sm text-white">
                  {brief.productName.trim() || "Agent Pixelate"} — Video Studio
                </span>
                <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#10B981] text-[9px] font-black text-black">
                  ✓
                </span>
                <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/75">
                  {aspectRatio} · 0:{durationSec}
                </span>
              </div>
              <p className="font-mono text-[11px] text-white/55">
                {selectedRecipe.label} ·{" "}
                {playerMode === "mp4"
                  ? activeVideo
                    ? "Rendered MP4 Track"
                    : "Stickman Studio Preview · MP4 Rendering"
                  : isWebGLStage
                    ? "Three.js Product Stage + Stickman Presenter"
                    : "3D Product Stage + Stickman Presenter"}
              </p>
            </div>
          </div>

          {/* Functional Voiceover & Audio Controls */}
          <div className="flex items-center gap-2">
            {playerMode === "studio" && (
              <>
            <button
              type="button"
              onClick={handleAuditionVoiceover}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold transition",
                isAuditioning || isSynthesizingAudio
                  ? "bg-[#10B981] text-black shadow-sm"
                  : "border border-white/20 bg-white/10 text-white hover:bg-white/20"
              )}
            >
              {isSynthesizingAudio ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : isAuditioning ? (
                <Square className="h-3 w-3 fill-current" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
              <span>
                {isSynthesizingAudio
                  ? "Synthesizing Voice..."
                  : isAuditioning
                    ? voiceSourceLabel === "neural"
                      ? "Stop Neural Voice"
                      : "Stop Speech"
                    : "Play Voiceover"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition",
                isMuted
                  ? "border-amber-400/50 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25"
                  : "border-white/15 bg-white/5 text-white/80 hover:bg-white/15"
              )}
              title={isMuted ? "Unmute Audio" : "Mute Audio"}
            >
              {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              <span>{isMuted ? "Unmute" : "Audio On"}</span>
            </button>
              </>
            )}

            {activeVideo ? (
              <a
                href={activeVideo.videoUrl}
                download={`${(brief.productName || "pixelate").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${activeVideo.aspectRatio.replace(":", "x")}.mp4`}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#10B981] px-3 py-1 text-xs font-semibold text-black shadow-sm transition hover:bg-[#34D399]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download MP4</span>
              </a>
            ) : playerMode === "mp4" ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-white/60">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>Rendering video...</span>
              </span>
            ) : null}
          </div>
        </div>

        {/* Video Canvas Stage with YouTube Red Scrubber */}
        <div className="relative flex justify-center bg-black">
          {playerMode === "mp4" && activeVideo ? (
            <video
              ref={videoRef}
              key={activeVideo.videoUrl}
              src={activeVideo.videoUrl}
              controls
              playsInline
              preload="metadata"
              muted={isMuted}
              onTimeUpdate={(e) => {
                setCurrentTimeSec(e.currentTarget.currentTime);
              }}
              className={cn(
                "border border-white/10 bg-black",
                activeVideo.aspectRatio === "9:16" ? "max-h-[460px] w-auto" : "aspect-video w-full"
              )}
            />
          ) : (
            <div className="relative w-full">
              <canvas
                ref={canvasRef}
                width={aspectRatio === "9:16" ? 720 : 1280}
                height={aspectRatio === "9:16" ? 1280 : 720}
                className={cn(
                  "cursor-pointer border border-white/10 bg-black",
                  aspectRatio === "9:16" ? "mx-auto max-h-[460px] w-auto" : "aspect-video w-full"
                )}
                onClick={togglePlayback}
              />

              {/* Top-Right Studio Engine Watermark */}
              <div className="pointer-events-none absolute top-3 right-4 flex items-center gap-1.5 rounded bg-black/60 px-2 py-0.5 font-mono text-[10px] text-white/80 backdrop-blur-sm">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>{`${selectedRecipe.label.toUpperCase()} // ${isWebGLStage ? "THREE.JS 3D" : "3D STAGE"}`}</span>
              </div>
              {playerMode === "mp4" && (
                <div
                  role="status"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35 px-6 text-center"
                >
                  <div className="max-w-md space-y-2 rounded-xl border border-white/15 bg-black/65 px-5 py-4 backdrop-blur-sm">
                    <Loader2 className="mx-auto h-6 w-6 animate-spin text-emerald-400" />
                    <p className="text-sm font-medium text-white">Rendering MP4 · Live preview is ready</p>
                    <p className="text-xs leading-relaxed text-white/70">
                      The stickman campaign preview stays visible here while the seekable video is being encoded.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* MP4 playback uses the browser's native seek and control bar. */}
        {playerMode === "studio" && (
          <div
          role="slider"
          aria-valuenow={currentTimeSec}
          aria-valuemin={0}
          aria-valuemax={durationSec}
          tabIndex={0}
          onClick={handleSeek}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") setCurrentTimeSec((prev) => Math.min(durationSec, prev + 1));
            if (e.key === "ArrowLeft") setCurrentTimeSec((prev) => Math.max(0, prev - 1));
          }}
          className="group relative h-1.5 w-full cursor-pointer bg-white/20 transition-all hover:h-2.5"
        >
          {/* Loaded Buffer Line */}
          <div className="absolute top-0 left-0 h-full w-[85%] bg-white/40" />
          {/* Active Red Progress Line */}
          <div
            className="absolute top-0 left-0 h-full bg-[#FF0000] transition-all"
            style={{ width: `${(currentTimeSec / durationSec) * 100}%` }}
          />
          {/* Seeker Knob */}
          <div
            className="absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full bg-[#FF0000] shadow-md opacity-0 group-hover:opacity-100 transition"
            style={{ left: `calc(${(currentTimeSec / durationSec) * 100}% - 7px)` }}
          />
          </div>
        )}

        {playerMode === "studio" && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#16161C] px-4 py-2 text-white">
          <div className="flex items-center gap-3">
            {/* Play / Pause */}
            <button
              type="button"
              onClick={togglePlayback}
              className="text-white hover:text-red-500 transition"
              title={isPlayingCanvas ? "Pause (Space)" : "Play (Space)"}
            >
              {isPlayingCanvas ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current" />}
            </button>

            {/* Replay from start */}
            <button
              type="button"
              onClick={() => {
                seekOffsetMsRef.current = -performance.now() * playbackSpeed;
                setCurrentTimeSec(0);
              }}
              className="text-white/70 hover:text-white transition"
              title="Replay from start"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            {/* Volume + Mute */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                className="text-white/80 hover:text-white transition"
              >
                {isMuted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  setVolume(parseFloat(e.target.value));
                  setIsMuted(false);
                }}
                className="h-1 w-16 cursor-pointer accent-[#FF0000]"
              />
            </div>

            {/* Time Stamp */}
            <span className="font-mono text-xs text-white/70">
              0:{String(Math.min(durationSec, Math.floor(currentTimeSec))).padStart(2, "0")} / 0:{durationSec}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* [CC] Closed Captions Toggle */}
            <button
              type="button"
              onClick={() => setShowCaptions((c) => !c)}
              className={cn(
                "rounded px-1.5 py-0.5 font-mono text-xs font-bold transition",
                showCaptions ? "border-b-2 border-red-500 text-white" : "text-white/40 hover:text-white"
              )}
              title="Toggle YouTube Subtitles [CC]"
            >
              [CC]
            </button>

            {/* Character Presenter Toggle */}
            <button
              type="button"
              onClick={() => setEnableCharacter((c) => !c)}
              className={cn(
                "flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-xs transition",
                enableCharacter
                  ? "border border-[#10B981] bg-[#10B981]/20 text-[#10B981]"
                  : "border border-white/20 text-white/50 hover:text-white"
              )}
            >
              <User className="h-3 w-3" />
              <span>Host: {enableCharacter ? selectedAvatar.toUpperCase() : "OFF"}</span>
            </button>

            {/* Settings Gear Pop-up */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowSettingsMenu((s) => !s)}
                className="text-white/70 hover:text-white transition"
              >
                <Settings className="h-4 w-4" />
              </button>

              {showSettingsMenu && (
                <div className="absolute bottom-8 right-0 z-50 w-56 space-y-2 rounded-xl border border-white/20 bg-[#1F1F28] p-3 text-xs shadow-2xl">
                  <div className="border-b border-white/10 pb-1.5 font-bold uppercase text-white/70">
                    Player Settings
                  </div>

                  {/* Playback Speed */}
                  <div className="space-y-1">
                    <span className="text-[11px] text-white/50">Playback Speed</span>
                    <div className="grid grid-cols-4 gap-1 font-mono text-[10px]">
                      {[0.75, 1.0, 1.25, 1.5].map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => {
                            setPlaybackSpeed(s);
                            setShowSettingsMenu(false);
                          }}
                          className={cn(
                            "rounded py-0.5 transition",
                            playbackSpeed === s ? "bg-[#FF0000] text-white font-bold" : "bg-white/10 text-white/70"
                          )}
                        >
                          {s}x
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Character Avatar Picker */}
                  <div className="space-y-1 pt-1">
                    <span className="text-[11px] text-white/50">Character Presenter</span>
                    <div className="grid grid-cols-2 gap-1 font-mono text-[10px]">
                      {(["maya", "leo", "aria", "pixel"] as CharacterAvatarId[]).map((av) => (
                        <button
                          key={av}
                          type="button"
                          onClick={() => {
                            setSelectedAvatar(av);
                            setEnableCharacter(true);
                          }}
                          className={cn(
                            "rounded py-0.5 uppercase transition",
                            selectedAvatar === av
                              ? "bg-[#10B981] text-black font-bold"
                              : "bg-white/10 text-white/70"
                          )}
                        >
                          {av}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
          </div>
        )}
      </div>

      {/* 2. Character Animation & AI Voiceover Studio Deck */}
      <div className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-2.5">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-[#10B981]" />
            <span className="text-xs font-semibold text-[#1D1D1F]">
              Yellow Coat Girl &amp; Namaste Host
            </span>
            <span className="rounded bg-[#E6F7EB] px-2 py-0.5 text-[10px] font-medium text-[#10B981]">
              3D Namaste Pose
            </span>
          </div>

          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setShowPipOverlay((p) => !p)}
              className={cn(
                "rounded-md border px-2.5 py-1 text-[11px] font-medium transition",
                showPipOverlay
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
              )}
            >
              {showPipOverlay ? "PiP Badge: ON" : "PiP Badge: OFF"}
            </button>
            <button
              type="button"
              onClick={() => setCharacterPosition("pip_bottom_right")}
              className={cn(
                "rounded-md border px-2.5 py-1 text-[11px] font-medium transition",
                characterPosition === "pip_bottom_right"
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
              )}
            >
              PiP Bottom-Right
            </button>
            <button
              type="button"
              onClick={() => setCharacterPosition("pip_bottom_left")}
              className={cn(
                "rounded-md border px-2.5 py-1 text-[11px] font-medium transition",
                characterPosition === "pip_bottom_left"
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
              )}
            >
              PiP Bottom-Left
            </button>
          </div>
        </div>

        {/* 4 Avatar Archetypes Grid */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(Object.values(CHARACTER_AVATARS)).map((avatar) => {
            const active = selectedAvatar === avatar.id && enableCharacter;
            return (
              <button
                key={avatar.id}
                type="button"
                onClick={() => {
                  setSelectedAvatar(avatar.id);
                  setEnableCharacter(true);
                }}
                className={cn(
                  "rounded-lg border p-2.5 text-left transition",
                  active
                    ? "border-neutral-900 bg-[#F5F5F7] ring-1 ring-neutral-900 shadow-sm"
                    : "border-neutral-200 bg-white hover:bg-neutral-50"
                )}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-semibold leading-tight text-[#1D1D1F]">{avatar.name}</span>
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: avatar.themeColor }}
                  />
                </div>
                <div className="mt-0.5 line-clamp-1 text-[10px] text-neutral-500">{avatar.role}</div>
                <div className="mt-1 font-mono text-[9px] text-neutral-400">{avatar.accentBadge}</div>
              </button>
            );
          })}
        </div>

        {/* AI Voiceover & Narration Soundstage */}
        <div className="rounded-lg border border-neutral-100 bg-[#FBFBFD] p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mic className="h-4 w-4 text-neutral-700" />
              <span className="text-xs font-semibold text-[#1D1D1F]">
                AI Narration Voiceover
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = !enableVoiceover;
                  setEnableVoiceover(next);
                  if (!next) stopSpeechNarration();
                }}
                className={cn(
                  "rounded px-1.5 py-0.5 font-mono text-[9px] font-bold transition",
                  enableVoiceover
                    ? "bg-[#E6F7EB] text-[#059669]"
                    : "bg-neutral-200 text-neutral-500"
                )}
              >
                {enableVoiceover ? "VO: ON" : "VO: OFF"}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAuditionVoiceover}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition shadow-sm",
                  isAuditioning
                    ? "bg-[#D70015] text-white"
                    : "border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50"
                )}
              >
                {isAuditioning ? (
                  <>
                    <Square className="h-3 w-3 fill-current" />
                    <span>Stop Speech</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3 w-3" />
                    <span>Audition Voice</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowScriptDrawer((s) => !s)}
                className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 shadow-sm transition"
              >
                <FileText className="h-3 w-3" />
                <span>{showScriptDrawer ? "Hide Script" : "Edit Script"}</span>
              </button>
            </div>
          </div>

          {/* Voice Presets */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {VOICEOVER_PRESETS.map((vp) => {
              const active = selectedVoice === vp.id;
              return (
                <button
                  key={vp.id}
                  type="button"
                  onClick={() => setSelectedVoice(vp.id)}
                  aria-pressed={active}
                  className={cn(
                    "rounded-md border p-2 text-left transition",
                    active
                      ? "border-neutral-900 bg-white shadow-sm ring-1 ring-neutral-900"
                      : "border-neutral-200 bg-white hover:bg-neutral-50"
                  )}
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-[#1D1D1F]">
                    <span>{vp.label}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-[10px] text-neutral-500">{vp.desc}</p>
                </button>
              );
            })}
          </div>

          {/* Script Drawer */}
          {showScriptDrawer && (
            <div className="space-y-2 border-t border-neutral-200 pt-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-neutral-700">Voiceover Script</span>
                <button
                  type="button"
                  onClick={() => setVoiceoverScript("")}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 hover:text-neutral-900"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  <span>Reset to AI default</span>
                </button>
              </div>
              <textarea
                rows={3}
                value={voiceoverScript || defaultVoiceoverScript}
                onChange={(e) => setVoiceoverScript(e.target.value)}
                className="w-full rounded-md border border-neutral-200 p-2 font-mono text-xs text-neutral-800 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                placeholder="Enter narration script..."
              />
              <div className="rounded-md border border-neutral-200 bg-white p-2.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[11px] text-neutral-700">
                    3D Director Scene Prompt ({selectedRecipe.label})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const promptText = `4-Beat 3D Commercial Ad for ${brief.productName}: [Scene 1 - Three.js 3D Hook] Slow volumetric push-in over 3D perspective floor grid with rim-lit ${brief.productName} showcase. [Scene 2 - Stickman Explainer] Articulated IK presenter highlights key differentiator: ${brief.productDescription.slice(0, 110)}. [Scene 3 - Brand Palette] Staggered kinetic cards & bokeh sweep for ${brief.targetAudience}. [Scene 4 - Conversion Lockup] Anamorphic light sweep into ${posterMeta.ctaText}. Audio: ${selectedVoice} voice ducked over -14 LUFS soundtrack.`;
                      void navigator.clipboard?.writeText(promptText);
                    }}
                    className="rounded bg-neutral-900 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-neutral-700"
                  >
                    Copy 3D Prompt
                  </button>
                </div>
                <p className="font-mono text-[10px] leading-relaxed text-neutral-500">
                  Scene 1 (Three.js 3D Reveal) → Scene 2 (IK Stickman Explainer) → Scene 3 (Volumetric Bokeh + Swatches) → Scene 4 (Anamorphic CTA Lockup)
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
