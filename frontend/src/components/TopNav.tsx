"use client";

import React from "react";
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

        {/* Center: Minimal Status Badge */}
        <div className="hidden items-center gap-2 font-mono text-xs md:flex">
          {status === "running" ? (
            <div className="flex items-center gap-2 border-2 border-black bg-[#FEF3C7] px-3 py-1 font-bold text-black shadow-[2px_2px_0px_#000000]">
              <span className="h-2 w-2 animate-ping rounded-full bg-[#F59E0B]" />
              <span>AGENTS GENERATING CAMPAIGN...</span>
            </div>
          ) : status === "completed" ? (
            <div className="flex items-center gap-2 border-2 border-black bg-[#D1FAE5] px-3 py-1 font-bold text-black shadow-[2px_2px_0px_#000000]">
              <span className="h-2 w-2 rounded-full bg-[#10B981]" />
              <span>CAMPAIGN READY</span>
            </div>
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
