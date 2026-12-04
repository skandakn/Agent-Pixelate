"use client";

import React, { useState } from "react";
import {
  Activity,
  BookOpen,
  Boxes,
  CheckCircle2,
  Cpu,
  HardDrive,
  RefreshCw,
  Shield,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  AdalTraceSummary,
  Agent37HealthReport,
  Agent37JobResult,
  BandGovernanceReport,
  FinchSkillCard,
  FinchTelemetrySummary,
  LyzrMarketIntel,
} from "@/types/campaign";
import { cn } from "@/lib/utils";

interface SponsorStackIntelPanelProps {
  lyzrIntel: LyzrMarketIntel | null;
  bandGovernance: BandGovernanceReport | null;
  finchSkills: FinchSkillCard[];
  finchTelemetry: FinchTelemetrySummary | null;
  agent37Status: { health: Agent37HealthReport; recentJobs: Agent37JobResult[] } | null;
  adalTraces: AdalTraceSummary | null;
  isLiveBackend: boolean;
  isAnalyzingLyzr?: boolean;
  onRefreshLyzr?: () => void;
}

type SponsorTab = "lyzr" | "band" | "adal" | "finch" | "agent37";

export function SponsorStackIntelPanel({
  lyzrIntel,
  bandGovernance,
  finchSkills,
  finchTelemetry,
  agent37Status,
  adalTraces,
  isLiveBackend,
  isAnalyzingLyzr = false,
  onRefreshLyzr,
}: SponsorStackIntelPanelProps) {
  const [activeTab, setActiveTab] = useState<SponsorTab>("lyzr");

  const tabs: Array<{ id: SponsorTab; label: string; badge: string; icon: React.ComponentType<{ className?: string }> }> = [
    {
      id: "lyzr",
      label: "Lyzr Intel",
      badge: lyzrIntel ? `${Math.round(lyzrIntel.performancePrediction.creativeIqScore)} IQ` : "v3",
      icon: TrendingUp,
    },
    {
      id: "band",
      label: "BAND Mesh",
      badge: bandGovernance ? `${bandGovernance.avgFocusSavingsPct}% saved` : "Ctrl",
      icon: Shield,
    },
    {
      id: "adal",
      label: "AdaL RAG",
      badge: adalTraces ? `${adalTraces.spanCount} spans` : "Trace",
      icon: Cpu,
    },
    {
      id: "finch",
      label: "Finch Skills",
      badge: `${finchTelemetry?.totalSkills ?? (finchSkills.length || 9)}`,
      icon: BookOpen,
    },
    {
      id: "agent37",
      label: "Agent37",
      badge: agent37Status?.health.runtimeMode ?? "gvisor",
      icon: HardDrive,
    },
  ];

  return (
    <section
      aria-label="5-Sponsor Stack Intelligence"
      className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] bg-[#FBFBFD] px-5 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0071E3] text-white">
            <Boxes className="h-3.5 w-3.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold text-[#1D1D1F]">
                Sponsor Stack Intelligence
              </h3>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                {isLiveBackend ? "Live Telemetry" : "Demo Telemetry"}
              </span>
            </div>
            <p className="text-[11px] text-neutral-400">
              BAND · AdaL · Finch · Lyzr · Agent37 runtime telemetry
            </p>
          </div>
        </div>

        <div className="flex flex-wrap rounded-full bg-neutral-100 p-0.5 text-xs font-medium">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition-all",
                  active
                    ? "bg-white text-neutral-900 shadow-sm font-semibold"
                    : "text-neutral-500 hover:text-neutral-800"
                )}
              >
                <Icon className="h-3 w-3" />
                <span>{tab.label}</span>
                <span className="rounded-full bg-black/[0.05] px-1.5 py-0.5 font-mono text-[10px]">
                  {tab.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-5">
        {activeTab === "lyzr" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-[#1D1D1F]">
                  Lyzr Studio v3 Pre-Launch Market Intelligence
                </h4>
                <p className="text-xs text-neutral-500">
                  {lyzrIntel?.overallRecommendation ||
                    "Evaluating Creative IQ, competitor whitespace, and copy engagement lift."}
                </p>
              </div>
              {onRefreshLyzr && (
                <button
                  type="button"
                  disabled={isAnalyzingLyzr}
                  onClick={onRefreshLyzr}
                  className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1D1D1F] transition hover:bg-neutral-50 disabled:opacity-50"
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", isAnalyzingLyzr && "animate-spin")} />
                  <span>{isAnalyzingLyzr ? "Analyzing…" : "Re-run Lyzr Analysis"}</span>
                </button>
              )}
            </div>

            {lyzrIntel ? (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="rounded-2xl border border-black/[0.06] bg-[#FBFBFD] p-4 lg:col-span-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium uppercase tracking-wide text-neutral-500">
                      Creative IQ
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-700">
                      {lyzrIntel.performancePrediction.ctrLikelihood} CTR
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="text-3xl font-semibold text-[#1D1D1F]">
                      {Math.round(lyzrIntel.performancePrediction.creativeIqScore)}
                    </span>
                    <span className="text-xs text-neutral-400">/100</span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {lyzrIntel.performancePrediction.brandSafetyPass && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-medium text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="h-3 w-3" /> Brand-Safe
                      </span>
                    )}
                    <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[10px] text-neutral-600 border border-black/[0.06]">
                      {lyzrIntel.lyzrSdkInstalled ? "lyzr-python-sdk" : "HTTP v3"}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 lg:col-span-8">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {lyzrIntel.enhancedCopyVariants.slice(0, 2).map((variant) => {
                      const isBest = variant.variantId === lyzrIntel.bestVariantId;
                      return (
                        <div
                          key={variant.variantId}
                          className={cn(
                            "rounded-2xl border p-3.5",
                            isBest
                              ? "border-[#0071E3]/30 bg-[#0071E3]/[0.04]"
                              : "border-black/[0.06] bg-[#FBFBFD]"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1D1D1F] border border-black/[0.06]">
                              {variant.tone}
                            </span>
                            <span className="text-[11px] font-semibold text-emerald-700">
                              +{variant.estimatedEngagementLiftPct.toFixed(1)}% lift
                            </span>
                          </div>
                          <p className="mt-2 text-xs font-semibold text-[#1D1D1F]">
                            {variant.headline}
                          </p>
                          <p className="mt-1 text-[11px] text-neutral-600">{variant.hook}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-neutral-500">Launch a campaign to compute Lyzr Creative IQ and ranked variants.</p>
            )}
          </div>
        )}

        {activeTab === "band" && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Active BAND Rooms", value: String(bandGovernance?.activeRooms ?? 1) },
              { label: "Avg Focus Savings", value: `${bandGovernance?.avgFocusSavingsPct ?? 0}%` },
              { label: "Executions Tracked", value: String(bandGovernance?.totalExecutions ?? 0) },
              { label: "Cross-Session Vault", value: `${bandGovernance?.crossSessionBrandMemories ?? 0} rules` },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl border border-black/[0.06] bg-[#FBFBFD] p-3.5"
              >
                <div className="text-[11px] text-neutral-500">{stat.label}</div>
                <div className="mt-1 text-lg font-semibold text-[#1D1D1F]">{stat.value}</div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "adal" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#1D1D1F]">
                {adalTraces?.framework || "AdaL / AdalFlow 1.1"} — BM25 RAG &amp; Optimizer Tracing
              </span>
              <span className="rounded-full bg-[#F5F5F7] px-2.5 py-0.5 font-mono text-[10px] text-neutral-700">
                Optimizer Iterations: {adalTraces?.optimizerIterations ?? 0}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(adalTraces?.spans || []).slice(0, 4).map((span) => (
                <div
                  key={span.spanId}
                  className="flex items-center justify-between rounded-xl border border-black/[0.06] bg-[#FBFBFD] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono font-semibold text-[#1D1D1F]">
                      {span.name}
                    </div>
                    <div className="truncate text-[11px] text-neutral-500">
                      {span.component} · {span.agentHandle}
                    </div>
                  </div>
                  <span className="font-mono text-[10px] text-neutral-500">
                    {span.durationMs}ms
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "finch" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#1D1D1F]">
                Finch (`finchtech.ai`) Progressive-Disclosure SKILL.md Registry
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                <Sparkles className="h-3 w-3" />
                {finchTelemetry?.totalInvocations ?? 0} runtime invocations
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {finchSkills.slice(0, 6).map((skill) => (
                <div
                  key={skill.skillId}
                  className="rounded-xl border border-black/[0.06] bg-[#FBFBFD] p-3"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-mono text-[11px] font-semibold text-[#1D1D1F]">
                      {skill.skillId}
                    </span>
                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[9px] text-neutral-500 border border-black/[0.05]">
                      v{skill.version}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-neutral-500">
                    {skill.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "agent37" && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rounded-2xl border border-black/[0.06] bg-[#FBFBFD] p-4 lg:col-span-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1D1D1F]">
                  Agent37 Persistent Sandbox Volume
                </span>
                <span className="rounded-full bg-[#0071E3]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#0066CC]">
                  {agent37Status?.health.runtimeMode ?? "gvisor"}
                </span>
              </div>
              <dl className="mt-3 space-y-1.5 text-[11px]">
                <div className="flex justify-between">
                  <dt className="text-neutral-500">Template</dt>
                  <dd className="font-mono text-[#1D1D1F]">{agent37Status?.health.templateName ?? "agent37-base"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-neutral-500">Volume</dt>
                  <dd className="font-mono text-[#1D1D1F]">{agent37Status?.health.volumeName ?? "pixelate-campaign-assets"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-neutral-500">Mount Path</dt>
                  <dd className="font-mono text-[#1D1D1F]">{agent37Status?.health.persistentMountPath ?? "/data/campaigns"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-neutral-500">Control Plane</dt>
                  <dd className="font-mono text-[#1D1D1F]">
                    {agent37Status?.health.controlPlaneConnected
                      ? `Connected ($${(agent37Status.health.walletBalanceUsd ?? 0).toFixed(2)} · Zero-Spend Guard)`
                      : "Local Persistent Volume ($0.00)"}
                  </dd>
                </div>
              </dl>
            </div>
            <div className="space-y-2 lg:col-span-7">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1D1D1F]">
                <Activity className="h-3.5 w-3.5 text-[#0071E3]" />
                <span>Sandbox Execution Log ({agent37Status?.recentJobs.length ?? 0})</span>
              </div>
              {(agent37Status?.recentJobs || []).slice(0, 3).map((job) => (
                <div
                  key={job.jobId}
                  className="flex items-center justify-between rounded-xl border border-black/[0.06] bg-[#FBFBFD] px-3 py-2 text-[11px]"
                >
                  <span className="truncate font-mono text-[#1D1D1F]">{job.command}</span>
                  <span className="ml-2 shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] text-emerald-700">
                    exit {job.exitCode}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
