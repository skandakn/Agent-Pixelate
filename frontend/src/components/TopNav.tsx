"use client";

import React from "react";
import { motion } from "framer-motion";
import { Download, LogOut, Plus, SlidersHorizontal, Sparkles, Wifi, WifiOff } from "lucide-react";
import { CampaignAssets, CampaignStatus, ConnectionMode } from "@/types/campaign";
import { cn } from "@/lib/utils";
import { useClerkEnabled } from "@/components/ClerkAuthProvider";
import { SignedIn, SignedOut, UserButton } from "@clerk/clerk-react";

interface TopNavProps {
  campaignId: string | null;
  status: CampaignStatus;
  preferMockMode: boolean;
  resolvedMode: ConnectionMode;
  modeNotice: string | null;
  assets: CampaignAssets | null;
  onToggleMockMode: () => void;
  onOpenMobileDrawer?: () => void;
  onNewCustomRun?: () => void;
  onExportJson?: () => void;
  onExportZip: () => void;
  isExportingZip: boolean;
}

export function TopNav({
  status,
  preferMockMode,
  resolvedMode,
  assets,
  onToggleMockMode,
  onOpenMobileDrawer,
  onNewCustomRun,
  onExportZip,
  isExportingZip,
}: TopNavProps) {
  const isLive = resolvedMode === "live" && !preferMockMode;
  const clerkEnabled = useClerkEnabled();

  // Guest sign-out returns cleanly to the landing gate
  const GuestSignOut = () => (
    <button
      type="button"
      onClick={() => {
        window.location.href = "/";
      }}
      title="Exit Studio"
      className="inline-flex items-center gap-1.5 border-2 border-black bg-white px-2.5 py-1.5 font-mono text-xs font-bold uppercase text-black/70 shadow-[2px_2px_0px_#000000] transition-all hover:translate-x-[1px] hover:translate-y-[1px] hover:bg-red-50 hover:text-red-600 hover:shadow-none"
    >
      <LogOut className="h-3 w-3" />
      <span className="hidden sm:inline">EXIT</span>
    </button>
  );

  return (
    <header className="sticky top-0 z-30 border-b-2 border-black bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-2 px-2.5 sm:gap-4 sm:px-6">
        {/* Left: Brand */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center border-2 border-black bg-[#10B981] text-black shadow-[2px_2px_0px_#000000]">
            <Sparkles className="h-3.5 w-3.5 sm:h-4 sm:w-4 stroke-[2.5]" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-display text-sm font-black tracking-tight text-black sm:text-lg">
              PIXELATE
            </span>
            <span className="hidden font-mono text-[10px] font-bold uppercase tracking-widest text-black/50 sm:inline">
              STUDIO
            </span>
          </div>
        </div>

        {/* Center: Animated Agent Status Badge */}
        <div className="hidden items-center gap-2 font-mono text-xs md:flex">
          {status === "running" ? (
            <motion.div
              data-testid="topnav-running-badge"
              initial={{ opacity: 0.9, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.25 }}
              className="relative flex items-center gap-2.5 overflow-hidden border-2 border-black bg-[#0B0F17] px-3.5 py-1.5 font-bold text-white shadow-[3px_3px_0px_#10B981]"
            >
              {/* Sweeping emerald/cyan light sheen */}
              <motion.div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-[#10B981]/25 to-transparent skew-x-[-18deg]"
                animate={{ x: ["-60%", "340%"] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
              />

              {/* Dual-ring radar beacon */}
              <span className="relative flex h-2.5 w-2.5 items-center justify-center">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#10B981] opacity-80" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#34D399]" />
              </span>

              {/* Rotating Sparkles crest + kinetic label */}
              <motion.span
                aria-hidden="true"
                animate={{ rotate: 360 }}
                transition={{ duration: 3.5, repeat: Infinity, ease: "linear" }}
                className="inline-flex text-[#22D3EE]"
              >
                <Sparkles className="h-3.5 w-3.5" />
              </motion.span>

              <span className="relative z-10 tracking-wide text-white">
                AGENTS GENERATING CAMPAIGN
              </span>

              {/* Micro live neural equalizer bars */}
              <span aria-hidden="true" className="relative z-10 flex h-3 items-end gap-0.5">
                {[0.4, 1.0, 0.65, 0.9].map((peak, idx) => (
                  <motion.span
                    key={idx}
                    className="w-0.5 rounded-full bg-[#10B981]"
                    animate={{ height: ["4px", `${Math.round(peak * 12)}px`, "4px"] }}
                    transition={{
                      duration: 0.75,
                      repeat: Infinity,
                      delay: idx * 0.14,
                      ease: "easeInOut",
                    }}
                  />
                ))}
              </span>

              {/* Sliding laser bottom track */}
              <motion.div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 left-0 h-[2px] w-1/2 bg-gradient-to-r from-[#10B981] via-[#22D3EE] to-[#8B5CF6]"
                animate={{ x: ["-100%", "220%"] }}
                transition={{ duration: 1.35, repeat: Infinity, ease: "linear" }}
              />
            </motion.div>
          ) : status === "awaiting_approval" ? (
            <div className="flex items-center gap-2 border-2 border-black bg-[#FEF3C7] px-3 py-1 font-bold text-black shadow-[2px_2px_0px_#000000]">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#D97706] opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#F59E0B]" />
              </span>
              <span>AWAITING APPROVAL GATE</span>
            </div>
          ) : status === "completed" ? (
            <motion.div
              initial={{ scale: 0.96, opacity: 0.85 }}
              animate={{ scale: 1, opacity: 1 }}
              className="flex items-center gap-2 border-2 border-black bg-[#D1FAE5] px-3 py-1 font-bold text-black shadow-[2px_2px_0px_#000000]"
            >
              <span className="h-2 w-2 rounded-full bg-[#10B981]" />
              <span>CAMPAIGN READY</span>
            </motion.div>
          ) : (
            <div className="flex items-center gap-2 border-2 border-black bg-black/5 px-3 py-1 font-semibold text-black/70">
              <span className="h-2 w-2 rounded-full bg-black/40" />
              <span>STUDIO IDLE</span>
            </div>
          )}
        </div>

        {/* Right: Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {onOpenMobileDrawer && (
            <button
              type="button"
              onClick={onOpenMobileDrawer}
              className="inline-flex items-center gap-1 border-2 border-black bg-white px-2 py-1.5 font-mono text-[11px] font-bold uppercase text-black shadow-[2px_2px_0px_#000000] sm:px-2.5 sm:text-xs lg:hidden"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>BRIEF</span>
            </button>
          )}

          {onNewCustomRun && (
            <button
              type="button"
              onClick={onNewCustomRun}
              title="New Custom Campaign Run"
              className="inline-flex items-center gap-1.5 border-2 border-black bg-white px-2 py-1.5 font-mono text-xs font-bold uppercase text-black shadow-[2px_2px_0px_#000000] transition-all hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none hover:bg-gray-50 sm:px-3"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              <span className="hidden sm:inline">NEW RUN</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMockMode}
            title="Toggle between Live Engine and Simulated Engine"
            className={cn(
              "hidden items-center gap-1.5 border-2 border-black px-2.5 py-1.5 font-mono text-xs font-bold uppercase transition-all sm:inline-flex",
              isLive
                ? "bg-[#D1FAE5] text-black shadow-[2px_2px_0px_#000000]"
                : "bg-white text-black/70 shadow-[2px_2px_0px_#000000]"
            )}
          >
            {preferMockMode ? (
              <WifiOff className="h-3 w-3" />
            ) : (
              <Wifi className="h-3 w-3 text-[#10B981]" />
            )}
            <span>
              {preferMockMode
                ? "SIMULATED"
                : isLive
                  ? "LIVE ENGINE"
                  : status === "idle"
                    ? "READY · LIVE"
                    : "SIMULATED"}
            </span>
          </button>

          {assets && (
            <button
              type="button"
              onClick={onExportZip}
              disabled={isExportingZip}
              className="inline-flex items-center gap-1.5 border-2 border-black bg-[#10B981] px-3.5 py-1.5 font-mono text-xs font-black uppercase tracking-wider text-black shadow-[2px_2px_0px_#000000] transition-all hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>{isExportingZip ? "EXPORTING..." : "EXPORT KIT"}</span>
            </button>
          )}

          {/* Sign-out / user account */}
          {clerkEnabled ? (
            <>
              <SignedIn>
                <UserButton
                  afterSignOutUrl="/"
                  appearance={{
                    elements: {
                      avatarBox:
                        "h-8 w-8 border-2 border-black shadow-[2px_2px_0px_#000000]",
                    },
                  }}
                />
              </SignedIn>
              <SignedOut>
                <GuestSignOut />
              </SignedOut>
            </>
          ) : (
            <GuestSignOut />
          )}
        </div>
      </div>
    </header>
  );
}
