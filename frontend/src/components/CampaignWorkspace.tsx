"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Download,
  Plus,
  RotateCcw,
  Sparkles,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  AgentEvent,
  BandDelegationEdge,
  BandRoomState,
  BandSharedMemory,
  CampaignBrief,
  CampaignVideoAsset,
  CharacterAvatarId,
  CharacterPosition,
  ConnectionMode,
  PublishCampaignRequest,
  VideoAspectRatio,
  VideoPipelineOptions,
  VideoShotStyle,
} from "@/types/campaign";
import {
  BLANK_CUSTOM_BRIEF,
  CUSTOM_STARTER_TEMPLATES,
  DEMO_PRESETS,
} from "@/data/presets";
import {
  approveBandHandoff,
  buildDefaultBandRoomState,
  buildSimulatedSponsorTelemetry,
  buildSimulatedVideoPipelineRun,
  CampaignSessionController,
  downloadBandAuditLedger,
  fetchAdalTraces,
  fetchAgent37Status,
  fetchBandGovernanceReport,
  fetchBandRoomSnapshot,
  fetchFinchSkillsCatalog,
  fetchLyzrMarketIntel,
  launchCampaignSession,
  patchBandGovernance,
  pinBandRoomMemory,
  pingOrchestratorHealth,
  promoteBandMemoryToBrand,
  requestCustomVideoCut,
  runAutomatedVideoPipeline,
  runBandCriticAudit,
  runLyzrAnalyze,
  sendBandRoomMessage,
  publishCompletedCampaign,
} from "@/lib/campaignClient";
import { exportCampaignJson, exportCampaignZip } from "@/lib/exportKit";
import { useCampaignStore } from "@/store/useCampaignStore";
import { useOnboardingPreferences } from "@/hooks/useOnboardingPreferences";
import { TopNav } from "@/components/TopNav";
import { CampaignBriefStudio } from "@/components/CampaignBriefStudio";
import { AgentPipelineGraph } from "@/components/AgentPipelineGraph";
import { BandCollaborationRoom } from "@/components/BandCollaborationRoom";
import { VisualShowcaseCard } from "@/components/VisualShowcaseCard";
import { CopyDeckCard } from "@/components/CopyDeckCard";
import { SponsorStackIntelPanel } from "@/components/SponsorStackIntelPanel";
import { PublishPanel } from "@/components/PublishPanel";
import { CampaignLaunchSummary } from "@/components/CampaignLaunchSummary";

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class WorkspaceErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("WorkspaceErrorBoundary caught an error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="border-2 border-black bg-white p-8 text-center shadow-[4px_4px_0px_#000000]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center border-2 border-black bg-[#EF4444] text-white shadow-[2px_2px_0px_#000000]">
            <XCircle className="h-6 w-6" />
          </div>
          <h3 className="mt-4 font-display text-lg font-black uppercase text-black">
            Interface Rendering Notice
          </h3>
          <p className="mx-auto mt-2 max-w-lg font-mono text-xs text-black/70">
            {this.state.error?.message || "An unexpected render event occurred."}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, error: null });
                this.props.onReset?.();
              }}
              className="border-2 border-black bg-[#10B981] px-5 py-2 font-mono text-xs font-bold uppercase text-black shadow-[2px_2px_0px_#000000]"
            >
              Reset to Idle
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function CampaignWorkspace() {
  const {
    brief,
    setBrief,
    status,
    setStatus,
    campaignId,
    setCampaignId,
    modeNotice,
    setMode,
    events,
    addEvent,
    setEvents,
    currentStage,
    setCurrentStage,
    partialAssets,
    setPartialAssets,
    finalAssets,
    setFinalAssets,
    lyzrIntel,
    setLyzrIntel,
    bandGovernanceReport,
    setBandGovernanceReport,
    finchSkills,
    finchTelemetry,
    setFinchCatalog,
    agent37Status,
    setAgent37Status,
    adalTraces,
    setAdalTraces,
    videoPipelineRun,
    setVideoPipelineRun,
    isRunningVideoPipeline,
    setIsRunningVideoPipeline,
    autoPublishAfterApprove,
  } = useCampaignStore();

  const { hasOnboarded, preferences, applyPreferencesToBrief, clearPreferences } =
    useOnboardingPreferences();

  const [preferMockMode, setPreferMockMode] = useState<boolean>(false);
  const [resolvedMode, setResolvedMode] = useState<ConnectionMode>("mock");
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [modalBrief, setModalBrief] = useState<CampaignBrief>(BLANK_CUSTOM_BRIEF);

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [extraVideos, setExtraVideos] = useState<CampaignVideoAsset[]>([]);
  const [isRenderingCut, setIsRenderingCut] = useState(false);
  const [videoRenderError, setVideoRenderError] = useState<string | null>(null);
  const onboardingAppliedRef = useRef(false);

  useEffect(() => {
    if (hasOnboarded && preferences && !onboardingAppliedRef.current) {
      onboardingAppliedRef.current = true;
      setBrief((prev) => applyPreferencesToBrief(prev));
    }
  }, [hasOnboarded, preferences, applyPreferencesToBrief, setBrief]);

  // Approva Action Rail State
  const [docketApprovalStatus, setDocketApprovalStatus] = useState<
    "pending" | "approved" | "needs_detail" | "rejected"
  >("pending");
  const [approvalStampTime, setApprovalStampTime] = useState<string | null>(null);
  const [needsDetailDialogOpen, setNeedsDetailDialogOpen] = useState(false);
  const [needsDetailFeedback, setNeedsDetailFeedback] = useState("");
  const [showAgentRoom, setShowAgentRoom] = useState(false);

  // BAND Shared Room live state
  const [liveBandRoom, setLiveBandRoom] = useState<BandRoomState | null>(null);
  const [localPinnedMemories, setLocalPinnedMemories] = useState<BandSharedMemory[]>([]);
  const [localBrandMemories, setLocalBrandMemories] = useState<BandSharedMemory[]>([]);
  const [localDelegations, setLocalDelegations] = useState<BandDelegationEdge[]>([]);
  const [localMutedHandles, setLocalMutedHandles] = useState<Record<string, boolean>>({});
  const [localAutoCritic, setLocalAutoCritic] = useState<boolean>(true);
  const [isSendingBandMsg, setIsSendingBandMsg] = useState(false);
  const [isPinningMemory, setIsPinningMemory] = useState(false);
  const [isApprovingHandoff, setIsApprovingHandoff] = useState(false);
  const [isRunningCritic, setIsRunningCritic] = useState(false);
  const [isAnalyzingLyzr, setIsAnalyzingLyzr] = useState(false);

  const controllerRef = useRef<CampaignSessionController | null>(null);
  const autoPublishedCampaignRef = useRef<string | null>(null);

  useEffect(() => {
    if (!preferMockMode) {
      let active = true;
      void pingOrchestratorHealth().then((reachable) => {
        if (active && reachable) {
          setResolvedMode("live");
          setMode("live", null);
        }
      });
      return () => {
        active = false;
      };
    }
    return undefined;
  }, [preferMockMode, setMode]);

  useEffect(() => {
    return () => {
      controllerRef.current?.cancel();
    };
  }, []);

  const isLiveBackend = resolvedMode === "live" && !preferMockMode;

  const refreshLiveBandRoom = useCallback(
    async (cid: string | null) => {
      if (!cid || !isLiveBackend) return;
      const snapshot = await fetchBandRoomSnapshot(cid);
      if (snapshot) {
        setLiveBandRoom(snapshot);
      }
    },
    [isLiveBackend]
  );

  // Sync live or demo 5-sponsor stack telemetry into centralized Zustand store
  useEffect(() => {
    if (!campaignId) return;
    if (!isLiveBackend) {
      const sim = buildSimulatedSponsorTelemetry(brief, campaignId);
      setLyzrIntel(sim.lyzrIntel);
      setBandGovernanceReport(sim.bandGovernance);
      setFinchCatalog(sim.finchSkills, sim.finchTelemetry);
      setAgent37Status(sim.agent37Status);
      setAdalTraces(sim.adalTraces);
      return;
    }

    let cancelled = false;
    void (async () => {
      const [lyzr, gov, finch, a37, adal] = await Promise.all([
        fetchLyzrMarketIntel(campaignId),
        fetchBandGovernanceReport(),
        fetchFinchSkillsCatalog(),
        fetchAgent37Status(),
        fetchAdalTraces(campaignId),
      ]);
      if (cancelled) return;
      if (lyzr) setLyzrIntel(lyzr);
      if (gov) setBandGovernanceReport(gov);
      if (finch) setFinchCatalog(finch.skills, finch.telemetry);
      if (a37) setAgent37Status(a37);
      if (adal) setAdalTraces(adal);
    })();
    return () => {
      cancelled = true;
    };
  }, [
    campaignId,
    isLiveBackend,
    status,
    brief,
    setLyzrIntel,
    setBandGovernanceReport,
    setFinchCatalog,
    setAgent37Status,
    setAdalTraces,
  ]);

  const handleRefreshLyzr = useCallback(async () => {
    if (!campaignId) return;
    setIsAnalyzingLyzr(true);
    try {
      if (isLiveBackend) {
        const refreshed = await runLyzrAnalyze(campaignId);
        if (refreshed) setLyzrIntel(refreshed);
      } else {
        setLyzrIntel(buildSimulatedSponsorTelemetry(brief, campaignId).lyzrIntel);
      }
    } finally {
      setIsAnalyzingLyzr(false);
    }
  }, [campaignId, isLiveBackend, brief, setLyzrIntel]);

  // Refresh live BAND room snapshot when events arrive or campaign status transitions
  useEffect(() => {
    if (!campaignId || !isLiveBackend) return;
    void refreshLiveBandRoom(campaignId);
  }, [campaignId, isLiveBackend, events.length, status, refreshLiveBandRoom]);

  const handleLaunch = useCallback(
    (overrideBrief?: CampaignBrief) => {
      const targetBrief = overrideBrief ?? brief;
      if (overrideBrief) {
        setBrief(overrideBrief);
      }

      controllerRef.current?.cancel();
      setStatus("running");
      setDocketApprovalStatus("pending");
      setApprovalStampTime(null);
      setEvents([]);
      setCurrentStage("user_brief");
      setPartialAssets({});
      setFinalAssets(null);
      setExtraVideos([]);
      setVideoRenderError(null);
      setVideoPipelineRun(null);
      setIsRunningVideoPipeline(false);
      setLiveBandRoom(null);
      setLocalPinnedMemories([]);
      setLocalDelegations([]);
      setMode(preferMockMode ? "mock" : "live", null);

      controllerRef.current = launchCampaignSession(
        targetBrief,
        preferMockMode,
        {
          onCampaignId: (id) => setCampaignId(id),
          onModeResolved: (mode, notice) => {
            setResolvedMode(mode);
            setMode(mode, notice ?? null);
          },
          onEvent: (evt) => {
            addEvent(evt);
          },
          onPartialAssets: (partial) => {
            setPartialAssets((prev) => ({ ...prev, ...partial }));
            const currFinal = useCampaignStore.getState().finalAssets;
            if (currFinal) {
              setFinalAssets({ ...currFinal, ...partial });
            }
          },
          onApprovalRequired: () => {
            setStatus("awaiting_approval");
            setCurrentStage("context_handoff");
          },
          onVideoPipelineUpdate: (run) => {
            setVideoPipelineRun(run);
            if (run.status === "completed") {
              const generated = run.cuts
                .map((c) => c.video)
                .filter((v) => Boolean(v.videoUrl));
              if (generated.length > 0) {
                setExtraVideos((prev) => [
                  ...prev,
                  ...generated.filter((nv) => !prev.some((pv) => pv.id === nv.id)),
                ]);
              }
            }
          },
          onComplete: (completeAssets) => {
            setFinalAssets(completeAssets);
            setPartialAssets(completeAssets);
            setCurrentStage("final_campaign");
            setStatus("completed");
          },
          onError: (msg) => {
            setMode(preferMockMode ? "mock" : "live", msg);
            setStatus("error");
          },
        }
      );
    },
    [
      brief,
      preferMockMode,
      setBrief,
      setStatus,
      setEvents,
      setCurrentStage,
      setPartialAssets,
      setFinalAssets,
      setMode,
      setCampaignId,
      setVideoPipelineRun,
      setIsRunningVideoPipeline,
      addEvent,
    ]
  );

  const handleCancel = useCallback(() => {
    controllerRef.current?.cancel();
    controllerRef.current = null;
    setStatus(finalAssets ? "completed" : "idle");
  }, [finalAssets, setStatus]);

  const handleExportJson = useCallback(() => {
    if (!finalAssets) return;
    exportCampaignJson(finalAssets);
  }, [finalAssets]);

  const handleExportZip = useCallback(async () => {
    if (!finalAssets) return;
    setIsExportingZip(true);
    try {
      const mergedVideos = [
        ...(finalAssets.videos ?? []),
        ...extraVideos.filter(
          (ev) => !(finalAssets.videos ?? []).some((v) => v.id === ev.id)
        ),
      ];
      await exportCampaignZip({ ...finalAssets, videos: mergedVideos });
    } finally {
      setIsExportingZip(false);
    }
  }, [finalAssets, extraVideos]);

  const handleRenderCustomCut = useCallback(
    async (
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
    ) => {
      if (!campaignId) return;
      setIsRenderingCut(true);
      setVideoRenderError(null);
      try {
        const newVideo = await requestCustomVideoCut(
          campaignId,
          aspectRatio,
          shotStyle,
          voiceoverOptions
        );
        setExtraVideos((prev) => [...prev, newVideo]);
      } catch (err) {
        setVideoRenderError(
          err instanceof Error ? err.message : "Failed to render MP4 cut."
        );
      } finally {
        setIsRenderingCut(false);
      }
    },
    [campaignId]
  );

  const handleRunVideoPipeline = useCallback(
    async (options?: VideoPipelineOptions) => {
      const targetCid = campaignId || `camp_vpipe_${Date.now().toString(36)}`;
      setIsRunningVideoPipeline(true);
      setVideoRenderError(null);
      try {
        const run = isLiveBackend && campaignId
          ? await runAutomatedVideoPipeline(campaignId, options)
          : buildSimulatedVideoPipelineRun(targetCid, brief, options);
        setVideoPipelineRun(run);
        const generatedVideos = run.cuts
          .map((c) => c.video)
          .filter((v) => Boolean(v.videoUrl));
        if (generatedVideos.length > 0) {
          setExtraVideos((prev) => [
            ...prev,
            ...generatedVideos.filter((nv) => !prev.some((pv) => pv.id === nv.id)),
          ]);
        }
        if (isLiveBackend && campaignId) {
          void fetchAgent37Status().then((a37) => {
            if (a37) setAgent37Status(a37);
          });
          void fetchAdalTraces(campaignId).then((adal) => {
            if (adal) setAdalTraces(adal);
          });
        }
      } catch (err) {
        setVideoRenderError(
          err instanceof Error ? err.message : "Automated video pipeline failed."
        );
      } finally {
        setIsRunningVideoPipeline(false);
      }
    },
    [
      campaignId,
      isLiveBackend,
      brief,
      setIsRunningVideoPipeline,
      setVideoPipelineRun,
      setAgent37Status,
      setAdalTraces,
    ]
  );

  const handleSendBandMessage = useCallback(
    async (message: string) => {
      const cid = campaignId || `camp_room_${Date.now().toString(36)}`;
      setIsSendingBandMsg(true);
      const now = new Date().toISOString();

      try {
        if (isLiveBackend && campaignId) {
          await sendBandRoomMessage(campaignId, message);
          await refreshLiveBandRoom(campaignId);
          return;
        }

        const humanEvt: AgentEvent = {
          id: `evt_human_${Date.now().toString(36)}`,
          campaignId: cid,
          timestamp: now,
          stage: "band_room",
          sender: "You",
          type: "thought",
          title: "Human Director Directive",
          message,
        };
        addEvent(humanEvt);

        const lower = message.toLowerCase();
        const mentionsVisual =
          lower.includes("@visual") || lower.includes("@all");
        const mentionsCopy = lower.includes("@copy") || lower.includes("@all");

        if (mentionsVisual) {
          const memId = `mem_dir_${Math.random().toString(36).slice(2, 7)}`;
          setLocalPinnedMemories((prev) => [
            ...prev,
            {
              memoryId: memId,
              roomId: `room_${cid}`,
              author: "@human_director",
              key: "human_visual_directive",
              content: message,
              pinned: true,
              bandSynced: true,
              createdAt: now,
            },
          ]);
        }

        if (mentionsCopy) {
          const memId = `mem_dir_${Math.random().toString(36).slice(2, 7)}`;
          setLocalPinnedMemories((prev) => [
            ...prev,
            {
              memoryId: memId,
              roomId: `room_${cid}`,
              author: "@human_director",
              key: "human_copy_directive",
              content: message,
              pinned: true,
              bandSynced: true,
              createdAt: now,
            },
          ]);
        }
      } finally {
        setIsSendingBandMsg(false);
      }
    },
    [campaignId, isLiveBackend, refreshLiveBandRoom, addEvent]
  );

  const handlePinBandMemory = useCallback(
    async (key: string, content: string) => {
      if (!campaignId) return;
      setIsPinningMemory(true);
      try {
        if (isLiveBackend) {
          await pinBandRoomMemory(campaignId, key, content);
          await refreshLiveBandRoom(campaignId);
          return;
        }
        const memId = `mem_pin_${Math.random().toString(36).slice(2, 7)}`;
        setLocalPinnedMemories((prev) => [
          ...prev,
          {
            memoryId: memId,
            roomId: `room_${campaignId}`,
            author: "@human_director",
            key,
            content,
            pinned: true,
            bandSynced: true,
            createdAt: new Date().toISOString(),
          },
        ]);
      } finally {
        setIsPinningMemory(false);
      }
    },
    [campaignId, isLiveBackend, refreshLiveBandRoom]
  );

  const handlePromoteMemory = useCallback(
    async (memoryId: string) => {
      if (!campaignId) return;
      if (isLiveBackend) {
        await promoteBandMemoryToBrand(campaignId, memoryId);
        await refreshLiveBandRoom(campaignId);
        return;
      }
      const mem = localPinnedMemories.find((m) => m.memoryId === memoryId);
      if (mem) {
        setLocalBrandMemories((prev) => [
          ...prev,
          { ...mem, pinned: true, bandSynced: true },
        ]);
      }
    },
    [campaignId, isLiveBackend, localPinnedMemories, refreshLiveBandRoom]
  );

  const handleApproveHandoff = useCallback(
    async (approved: boolean, note?: string) => {
      if (!campaignId) return;
      setIsApprovingHandoff(true);
      try {
        if (isLiveBackend) {
          await approveBandHandoff(campaignId, approved, note);
          await refreshLiveBandRoom(campaignId);
          setStatus("running");
          setCurrentStage("copy_agent");
          return;
        }
        setLocalDelegations((prev) => [
          ...prev,
          {
            edgeId: `edge_${Date.now()}`,
            fromHandle: "@visual_pixelate",
            toHandle: "@copy_pixelate",
            reason: note || "Human approval gate cleared",
            status: approved ? "completed" : "dispatched",
            timestamp: new Date().toISOString(),
          },
        ]);
        setStatus("running");
        setCurrentStage("copy_agent");
        setTimeout(() => {
          setStatus("completed");
          setCurrentStage("final_campaign");
        }, 800);
      } finally {
        setIsApprovingHandoff(false);
      }
    },
    [campaignId, isLiveBackend, refreshLiveBandRoom, setStatus, setCurrentStage]
  );

  const handlePatchGovernance = useCallback(
    async (patch: {
      auto_critic_qa?: boolean;
      strict_loop_guard?: boolean;
      max_agent_hops?: number;
      mute_handle?: string;
      muted?: boolean;
    }) => {
      if (isLiveBackend && campaignId) {
        await patchBandGovernance(campaignId, patch);
        await refreshLiveBandRoom(campaignId);
        return;
      }
      if (patch.auto_critic_qa !== undefined) {
        setLocalAutoCritic(patch.auto_critic_qa);
      }
      if (patch.mute_handle) {
        setLocalMutedHandles((prev) => ({
          ...prev,
          [patch.mute_handle!]: Boolean(patch.muted),
        }));
      }
    },
    [isLiveBackend, campaignId, refreshLiveBandRoom]
  );

  const handleRunCritic = useCallback(async () => {
    setIsRunningCritic(true);
    try {
      if (isLiveBackend && campaignId) {
        await runBandCriticAudit(campaignId);
        await refreshLiveBandRoom(campaignId);
        return;
      }
      addEvent({
        id: `evt_qa_${Date.now().toString(36)}`,
        campaignId: campaignId || "room_preview",
        timestamp: new Date().toISOString(),
        stage: "final_campaign",
        sender: "@CriticAgent",
        type: "status",
        title: "Brand QA & WCAG Audit Complete",
        message:
          "Brand QA passed (98/100, Grade A+) — WCAG 2.1 contrast (14.2:1), zero copy clichés, and pinned BAND guardrails verified.",
      });
    } finally {
      setIsRunningCritic(false);
    }
  }, [isLiveBackend, campaignId, refreshLiveBandRoom, addEvent]);

  const handleExportAudit = useCallback(async () => {
    await downloadBandAuditLedger(campaignId, isLiveBackend, {
      campaign_id: campaignId,
      room_id: `room_${campaignId || "default"}`,
      audit_chain_head: "merkle_9f82c1b48d",
      events,
    });
  }, [campaignId, isLiveBackend, events]);

  const handlePublishNow = useCallback(async (approvalConfirmed = false) => {
    if (!campaignId || !finalAssets) return;
    const store = useCampaignStore.getState();
    const metaAd = finalAssets.metaAds[store.metaCopyVariantIndex] ?? finalAssets.metaAds[0];
    store.setPublishing(true);
    try {
      const request: PublishCampaignRequest = {
        targets: store.publishTargets,
        approval_confirmed: approvalConfirmed || store.publishApprovalConfirmed,
        creative_index: store.metaCopyVariantIndex,
        ad_account_id: store.metaAdAccountId || undefined,
        page_id: store.metaPageId || undefined,
        daily_budget: store.metaDailyBudget,
        objective: store.metaObjective,
        cta: store.metaCta,
        destination_url: store.metaDestinationUrl || undefined,
        pixel_id: store.metaPixelId || undefined,
        country_code: store.metaCountryCode || undefined,
        youtube_channel_id: store.youtubeChannelId || undefined,
        meta_ad: metaAd ? {
          headline: metaAd.headline,
          primary_text: metaAd.primaryText,
          description: metaAd.description,
          asset_id: finalAssets.creatives[metaAd.creativeIndex]?.id,
        } : undefined,
      };
      const result = await publishCompletedCampaign(campaignId, request);
      store.setPublishReceipts(result.receipts);
      store.setPublishing(false);
    } catch (error) {
      store.setPublishing(false, error instanceof Error ? error.message : "Publishing failed.");
    }
  }, [campaignId, finalAssets]);

  useEffect(() => {
    autoPublishedCampaignRef.current = null;
    setDocketApprovalStatus("pending");
    setApprovalStampTime(null);
  }, [campaignId, setDocketApprovalStatus, setApprovalStampTime]);

  useEffect(() => {
    if (
      !autoPublishAfterApprove ||
      docketApprovalStatus !== "approved" ||
      status !== "completed" ||
      !campaignId ||
      !finalAssets ||
      autoPublishedCampaignRef.current === campaignId
    ) return;
    autoPublishedCampaignRef.current = campaignId;
    void handlePublishNow(true);
  }, [autoPublishAfterApprove, docketApprovalStatus, status, campaignId, finalAssets, handlePublishNow]);

  // Approva Action Rail Decision Handlers
  const handleApproveAndShip = () => {
    const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    setDocketApprovalStatus("approved");
    setApprovalStampTime(timeStr);
  };

  const handleDispatchRevisionDirective = () => {
    if (!needsDetailFeedback.trim()) return;
    handleSendBandMessage(needsDetailFeedback.trim());
    setDocketApprovalStatus("needs_detail");
    setNeedsDetailDialogOpen(false);
    setNeedsDetailFeedback("");
  };

  const currentAssets = finalAssets ?? partialAssets;
  const creatives = currentAssets.creatives ?? [];
  const videos = [
    ...(currentAssets.videos ?? []),
    ...extraVideos.filter(
      (ev) => !(currentAssets.videos ?? []).some((v) => v.id === ev.id)
    ),
  ];
  const palette = currentAssets.palette ?? [];
  const artDirectionSummary =
    currentAssets.artDirectionSummary ?? "Awaiting generation…";
  const storyboard = currentAssets.storyboard ?? [];
  const handoff = currentAssets.handoff ?? null;
  const socialPosts = currentAssets.socialPosts ?? [];
  const metaAds = currentAssets.metaAds ?? [];
  const hashtags = currentAssets.hashtags ?? [];

  const bandRoomState: BandRoomState = useMemo(() => {
    if (liveBandRoom) {
      return {
        ...liveBandRoom,
        memories: [...(liveBandRoom.memories || []), ...localPinnedMemories],
        brandMemories: [...(liveBandRoom.brandMemories || []), ...localBrandMemories],
        delegations: [...(liveBandRoom.delegations || []), ...localDelegations],
        autoCriticQa: localAutoCritic,
        policies: (liveBandRoom.policies || []).map((p) =>
          localMutedHandles[p.handle] !== undefined
            ? { ...p, muted: localMutedHandles[p.handle] }
            : p
        ),
      };
    }
    const defaultState = buildDefaultBandRoomState(campaignId, brief, status, handoff);
    return {
      ...defaultState,
      memories: [...(defaultState.memories || []), ...localPinnedMemories],
      brandMemories: [...(defaultState.brandMemories || []), ...localBrandMemories],
      delegations: [...(defaultState.delegations || []), ...localDelegations],
      autoCriticQa: localAutoCritic,
      policies: (defaultState.policies || []).map((p) =>
        localMutedHandles[p.handle] !== undefined
          ? { ...p, muted: localMutedHandles[p.handle] }
          : p
      ),
    };
  }, [
    liveBandRoom,
    localPinnedMemories,
    localBrandMemories,
    localDelegations,
    localAutoCritic,
    localMutedHandles,
    campaignId,
    brief,
    status,
    handoff,
  ]);

  const showWorkspaceBento = status !== "idle" || creatives.length > 0;

  return (
    <div className="min-h-screen bg-[#E6F7EB] font-sans text-black">
      {/* Approva Top Navigation Bar */}
      <TopNav
        campaignId={campaignId}
        status={status}
        preferMockMode={preferMockMode}
        resolvedMode={resolvedMode}
        modeNotice={modeNotice}
        assets={finalAssets}
        onToggleMockMode={() => setPreferMockMode((v) => !v)}
        onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
        onNewCustomRun={() => {
          setModalBrief(brief.productName ? { ...brief } : { ...BLANK_CUSTOM_BRIEF });
          setCustomModalOpen(true);
        }}
        onExportJson={handleExportJson}
        onExportZip={handleExportZip}
        isExportingZip={isExportingZip}
      />

      <div className="mx-auto flex max-w-[1720px]">
        {/* Left: Campaign Brief Studio Panel (Desktop Sidebar) */}
        <aside className="hidden w-[360px] shrink-0 py-6 pl-6 lg:block xl:w-[400px]">
          <CampaignBriefStudio
            brief={brief}
            status={status}
            onChangeBrief={setBrief}
            onLaunch={() => handleLaunch()}
            onCancel={handleCancel}
          />
        </aside>

        {/* Mobile Slide-Over Drawer for Campaign Brief */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-sm"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <div className="relative z-10 flex h-full w-full max-w-sm flex-col overflow-y-auto bg-[#F4FBF7] p-4 shadow-2xl">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-mono text-xs font-bold uppercase text-black">
                  Campaign Brief Studio
                </span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="border border-black bg-white p-1.5 text-black"
                  aria-label="Close brief panel"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <CampaignBriefStudio
                brief={brief}
                status={status}
                onChangeBrief={setBrief}
                onLaunch={() => {
                  setMobileDrawerOpen(false);
                  handleLaunch();
                }}
                onCancel={handleCancel}
              />
            </div>
          </div>
        )}

        {/* Main Canvas Area */}
        <main className="min-w-0 flex-1 space-y-6 p-4 sm:p-6 lg:p-8">
          {/* Personalized Onboarding Banner if present */}
          {hasOnboarded && preferences && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-white px-4 py-2.5 text-xs shadow-sm">
              <div className="flex items-center gap-2 text-emerald-900">
                <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                <span>
                  Tailored to your{" "}
                  <strong className="capitalize">{preferences.brand_tone}</strong>{" "}
                  tone &amp;{" "}
                  <strong className="capitalize">
                    {(preferences.visual_style || "").replace("_", " ")}
                  </strong>{" "}
                  preferences
                </span>
              </div>
              <button
                type="button"
                onClick={clearPreferences}
                className="font-mono text-[10px] font-bold uppercase text-neutral-500 hover:text-neutral-900"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Mode / Error Notice Banner */}
          {modeNotice && (
            <div
              className={cn(
                "flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs",
                status === "error"
                  ? "border-red-200 bg-red-50 text-red-900"
                  : "border-amber-200 bg-amber-50 text-amber-900"
              )}
            >
              <span>{modeNotice}</span>
              <button
                type="button"
                onClick={() => setMode(resolvedMode, null)}
                className="text-[11px] font-semibold underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Live Multi-Agent Collaboration Pipeline Stepper */}
          <AgentPipelineGraph
            events={events}
            currentStage={currentStage}
            status={status}
            handoff={handoff}
          />

          {/* Main Content Area: Idle Hero OR Live Workspace */}
          {!showWorkspaceBento ? (
            <motion.section
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
              className="rounded-3xl border border-black/[0.08] bg-white p-8 shadow-sm sm:p-14"
            >
              <div className="mx-auto max-w-2xl text-center">
                <div className="inline-flex items-center gap-2 rounded-full border border-black/[0.06] bg-neutral-50 px-3.5 py-1 text-xs font-medium text-neutral-600 shadow-sm">
                  <Sparkles className="h-3.5 w-3.5 text-[#0071E3]" />
                  <span>Creative Intelligence · BAND Multi-Agent</span>
                </div>

                <h2 className="mt-4 text-4xl font-semibold tracking-tight text-[#1D1D1F] sm:text-5xl">
                  Campaigns, orchestrated.
                </h2>

                <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-neutral-500">
                  Autonomous visual direction, conversion copy, and cinematic video. All crafted in harmony by specialized AI agents.
                </p>

                <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setModalBrief(brief.productName ? { ...brief } : { ...BLANK_CUSTOM_BRIEF });
                      setCustomModalOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0071E3] px-6 py-2.5 text-xs font-medium text-white shadow-sm transition hover:bg-[#0077ED] active:scale-[0.99]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Create Campaign</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleLaunch(DEMO_PRESETS[0].brief)}
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-black/[0.08] bg-white px-5 py-2.5 text-xs font-medium text-neutral-700 shadow-sm transition hover:bg-neutral-50"
                  >
                    <Sparkles className="h-4 w-4 text-[#0071E3]" />
                    <span>Quick Demo (Aether Pods Pro)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMobileDrawerOpen(true)}
                    className="inline-flex items-center justify-center rounded-full border border-black/[0.08] bg-white px-5 py-2.5 text-xs font-medium text-neutral-700 shadow-sm transition hover:bg-neutral-50 lg:hidden"
                  >
                    Edit Brief
                  </button>
                </div>
              </div>

              {/* Presets in Apple Card Style */}
              <div className="mx-auto mt-12 grid max-w-3xl grid-cols-1 gap-4 md:grid-cols-3">
                {DEMO_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleLaunch(preset.brief)}
                    className="group flex flex-col justify-between rounded-2xl border border-black/[0.06] bg-[#FBFBFD] p-5 text-left transition-all hover:border-black/[0.12] hover:bg-white hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-center justify-between pb-3">
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: preset.accentHex }}
                        />
                        <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-600">
                          {preset.brief.brandTone}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-[#1D1D1F]">
                        {preset.label}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-neutral-500">
                        {preset.tagline}
                      </p>
                    </div>
                    <div className="mt-5 flex items-center justify-between text-xs font-medium text-neutral-600 group-hover:text-neutral-900">
                      <span>Explore</span>
                      <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </button>
                ))}
              </div>
            </motion.section>
          ) : (
            <WorkspaceErrorBoundary onReset={handleCancel}>
              <div className="space-y-6">
                {/* Sleek Campaign Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/[0.08] bg-white px-5 py-3.5 shadow-sm">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-neutral-900 text-white shadow-sm">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <CampaignLaunchSummary brief={brief} />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {docketApprovalStatus === "approved" ? (
                      <div className="flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3.5 py-1.5 text-xs font-medium text-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Approved ({approvalStampTime || "Now"})</span>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={handleApproveAndShip}
                          className="inline-flex items-center gap-1.5 rounded-full bg-neutral-900 px-3.5 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-black transition"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setNeedsDetailDialogOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 transition"
                        >
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                          <span>Revise</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setModalBrief(brief.productName ? { ...brief } : { ...BLANK_CUSTOM_BRIEF });
                        setCustomModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 shadow-sm transition"
                    >
                      <Plus className="h-3.5 w-3.5 text-neutral-500" />
                      <span>New Run</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowAgentRoom((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 shadow-sm transition"
                    >
                      <Users className="h-3.5 w-3.5 text-neutral-500" />
                      <span>
                        {showAgentRoom
                          ? `Hide Agents (${events.length})`
                          : `Agents (${events.length})`}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleExportZip}
                      disabled={isExportingZip}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] px-3.5 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-[#0077ED] transition disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{isExportingZip ? "Exporting..." : "Export"}</span>
                    </button>
                  </div>
                </div>

                {/* Collapsible BAND Shared Collaboration Room */}
                <AnimatePresence>
                  {showAgentRoom && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.25 }}
                      className="relative"
                    >
                      <button
                        type="button"
                        onClick={() => setShowAgentRoom(false)}
                        className="absolute right-3 top-3 z-10 inline-flex items-center gap-1 rounded-lg border border-black/15 bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-neutral-700 shadow-sm hover:bg-neutral-100"
                        aria-label="Close Agent Collaboration Room"
                      >
                        <X className="h-3 w-3" />
                        <span>Close</span>
                      </button>
                      <BandCollaborationRoom
                        roomState={bandRoomState}
                        events={events}
                        status={status}
                        governanceReport={bandGovernanceReport}
                        isLiveBackend={isLiveBackend}
                        isSendingMessage={isSendingBandMsg}
                        isPinningMemory={isPinningMemory}
                        isApproving={isApprovingHandoff}
                        isRunningCritic={isRunningCritic}
                        onSendMessage={handleSendBandMessage}
                        onPinMemory={handlePinBandMemory}
                        onPromoteMemory={handlePromoteMemory}
                        onApproveHandoff={handleApproveHandoff}
                        onPatchGovernance={handlePatchGovernance}
                        onRunCritic={handleRunCritic}
                        onExportAudit={handleExportAudit}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Side-by-Side Bento Grid for Visual Showcase & Copy Deck */}
                <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                  <div className="xl:col-span-7">
                    <VisualShowcaseCard
                      campaignId={campaignId}
                      brief={brief}
                      creatives={creatives}
                      videos={videos}
                      palette={palette}
                      artDirectionSummary={artDirectionSummary}
                      storyboard={storyboard}
                      isLoading={status === "running"}
                      isLiveBackend={isLiveBackend}
                      isRenderingCut={isRenderingCut}
                      renderError={videoRenderError}
                      onRenderCustomCut={handleRenderCustomCut}
                      videoPipelineRun={videoPipelineRun}
                      isRunningVideoPipeline={
                        isRunningVideoPipeline || videoPipelineRun?.status === "running"
                      }
                      onRunVideoPipeline={handleRunVideoPipeline}
                    />
                  </div>
                  <div className="xl:col-span-5">
                    <CopyDeckCard
                      assets={finalAssets}
                      socialPosts={socialPosts}
                      metaAds={metaAds}
                      hashtags={hashtags}
                      creatives={creatives}
                      selectedPlatforms={brief?.platforms || []}
                      isLoading={status === "running"}
                      onExportJson={handleExportJson}
                      onExportZip={handleExportZip}
                      isExportingZip={isExportingZip}
                    />
                  </div>
                </section>

                <PublishPanel
                  campaignId={campaignId}
                  assets={finalAssets}
                  approved={docketApprovalStatus === "approved"}
                  onPublish={handlePublishNow}
                />

                {/* Unified 5-Sponsor Platform Intelligence Showcase */}
                <SponsorStackIntelPanel
                  lyzrIntel={lyzrIntel}
                  bandGovernance={bandGovernanceReport}
                  finchSkills={finchSkills}
                  finchTelemetry={finchTelemetry}
                  agent37Status={agent37Status}
                  adalTraces={adalTraces}
                  isLiveBackend={isLiveBackend}
                  isAnalyzingLyzr={isAnalyzingLyzr}
                  onRefreshLyzr={handleRefreshLyzr}
                />
              </div>
            </WorkspaceErrorBoundary>
          )}
        </main>
      </div>

      {/* Needs Detail Directive Modal */}
      {needsDetailDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-black/[0.08] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-black/[0.06] pb-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                <h3 className="text-sm font-semibold text-[#1D1D1F]">
                  Request Revisions
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setNeedsDetailDialogOpen(false)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2 text-xs">
              <p className="text-neutral-500">
                Provide directive guidance for the agents to refine visuals or copy.
              </p>
              <textarea
                rows={4}
                value={needsDetailFeedback}
                onChange={(e) => setNeedsDetailFeedback(e.target.value)}
                placeholder="e.g. @copy_pixelate make the headline punchier, highlighting sustainable materials."
                className="w-full rounded-xl border border-black/[0.08] bg-neutral-50/50 p-3 text-xs text-neutral-800 placeholder-neutral-400 outline-none focus:border-neutral-400 focus:bg-white focus:ring-1 focus:ring-neutral-400"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNeedsDetailDialogOpen(false)}
                className="rounded-full border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDispatchRevisionDirective}
                className="rounded-full bg-neutral-900 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-black"
              >
                Send Guidance
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Campaign Modal - Clean Apple Style */}
      {customModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4 backdrop-blur-sm">
          <div className="my-8 w-full max-w-xl rounded-2xl border border-black/[0.08] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-black/[0.06] pb-4">
              <div>
                <h3 className="text-base font-semibold text-[#1D1D1F]">
                  Create Custom Campaign
                </h3>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Direct AI agents with custom parameters for visual and copy synthesis.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomModalOpen(false)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Starter chips */}
            <div className="mt-4 rounded-xl border border-black/[0.06] bg-[#FBFBFD] p-3">
              <div className="flex items-center justify-between pb-2">
                <span className="text-[11px] font-medium text-neutral-500">
                  Quick Starters
                </span>
                <button
                  type="button"
                  onClick={() => setModalBrief(BLANK_CUSTOM_BRIEF)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-400 hover:text-neutral-600"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Clear</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CUSTOM_STARTER_TEMPLATES.map((tmpl) => {
                  const active = modalBrief.productName === tmpl.brief.productName;
                  return (
                    <button
                      key={tmpl.id}
                      type="button"
                      onClick={() => setModalBrief({ ...tmpl.brief, platforms: [...tmpl.brief.platforms] })}
                      className={cn(
                        "rounded-full px-3 py-1 text-xs font-medium transition",
                        active
                          ? "bg-neutral-900 text-white shadow-sm"
                          : "border border-black/[0.08] bg-white text-neutral-700 hover:bg-neutral-100/70"
                      )}
                    >
                      {tmpl.category}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom brief form */}
            <div className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-neutral-600">
                  Product / Brand Name
                </label>
                <input
                  type="text"
                  required
                  value={modalBrief.productName}
                  onChange={(e) => setModalBrief({ ...modalBrief, productName: e.target.value })}
                  placeholder="e.g. OrbitPulse DB or Veloce Carbon Commuter"
                  className="mt-1 w-full rounded-xl border border-black/[0.08] bg-neutral-50/50 px-3 py-2 text-xs text-neutral-900 placeholder-neutral-400 outline-none focus:border-neutral-400 focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-600">
                  Creative Story &amp; Value Proposition
                </label>
                <textarea
                  rows={3}
                  required
                  value={modalBrief.productDescription}
                  onChange={(e) => setModalBrief({ ...modalBrief, productDescription: e.target.value })}
                  placeholder="Key features, materials, customer transformation, and visual identity..."
                  className="mt-1 w-full resize-none rounded-xl border border-black/[0.08] bg-neutral-50/50 p-2.5 text-xs leading-relaxed text-neutral-900 placeholder-neutral-400 outline-none focus:border-neutral-400 focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-neutral-600">
                    Target Audience
                  </label>
                  <input
                    type="text"
                    value={modalBrief.targetAudience}
                    onChange={(e) => setModalBrief({ ...modalBrief, targetAudience: e.target.value })}
                    placeholder="e.g. Founders, designers, cyclists"
                    className="mt-1 w-full rounded-xl border border-black/[0.08] bg-neutral-50/50 px-3 py-2 text-xs text-neutral-900 placeholder-neutral-400 outline-none focus:border-neutral-400 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-600">
                    Brand Tone
                  </label>
                  <div className="mt-1 grid grid-cols-4 gap-1">
                    {(["Bold", "Minimalist", "Luxury", "Playful"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setModalBrief({ ...modalBrief, brandTone: t })}
                        className={cn(
                          "rounded-lg py-1.5 text-xs font-medium transition",
                          modalBrief.brandTone === t
                            ? "bg-neutral-900 text-white shadow-sm"
                            : "border border-black/[0.06] bg-neutral-50/50 text-neutral-600 hover:bg-neutral-100"
                        )}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-600">
                  Channels
                </label>
                <div className="mt-1 grid grid-cols-3 gap-2">
                  {(["Instagram", "LinkedIn", "Meta Ads"] as const).map((platform) => {
                    const active = modalBrief.platforms.includes(platform);
                    return (
                      <button
                        key={platform}
                        type="button"
                        onClick={() => {
                          const next = active
                            ? modalBrief.platforms.filter((p) => p !== platform)
                            : [...modalBrief.platforms, platform];
                          setModalBrief({ ...modalBrief, platforms: next });
                        }}
                        className={cn(
                          "flex items-center justify-between rounded-xl border p-2 text-xs font-medium transition",
                          active
                            ? "border-neutral-900 bg-neutral-900 text-white shadow-sm"
                            : "border-black/[0.06] bg-neutral-50/50 text-neutral-700 hover:bg-neutral-100"
                        )}
                      >
                        <span>{platform}</span>
                        <span>{active ? "✓" : "+"}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-black/[0.06] bg-neutral-50/50 p-2.5">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-neutral-700">
                  <input
                    type="checkbox"
                    checked={Boolean(modalBrief.requireHandoffApproval)}
                    onChange={(e) => setModalBrief({ ...modalBrief, requireHandoffApproval: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-neutral-300 text-neutral-900 focus:ring-0"
                  />
                  <span>Require Approval Gate (pause before copy handoff)</span>
                </label>
              </div>
            </div>

            {/* Modal actions */}
            <div className="mt-6 flex items-center justify-end gap-2 border-t border-black/[0.06] pt-4">
              <button
                type="button"
                onClick={() => setCustomModalOpen(false)}
                className="rounded-full border border-black/[0.08] bg-white px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  !modalBrief.productName.trim() ||
                  !modalBrief.productDescription.trim() ||
                  modalBrief.platforms.length === 0
                }
                onClick={() => {
                  setBrief(modalBrief);
                  setCustomModalOpen(false);
                  handleLaunch(modalBrief);
                }}
                className="inline-flex items-center gap-2 rounded-full bg-[#0071E3] px-5 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-[#0077ED] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                <span>Launch Campaign</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
