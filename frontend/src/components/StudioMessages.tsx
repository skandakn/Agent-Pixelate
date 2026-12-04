import { Sparkles } from "lucide-react";

export function StudioWelcomeBanner() {
  return (
    <section
      aria-label="Pixelate Studio welcome"
      className="mx-auto w-full max-w-[1720px] px-4 pt-5 sm:px-6 lg:px-8"
    >
      <div className="relative isolate overflow-hidden rounded-[26px] border border-white/15 bg-gradient-to-br from-[#071A13] via-[#075743] to-[#0F766E] px-5 py-6 text-white shadow-[0_18px_50px_rgba(5,46,34,0.22)] sm:px-8 sm:py-7">
        <div aria-hidden="true" className="absolute -right-8 -top-16 h-48 w-48 rounded-full bg-violet-400/20 blur-3xl" />
        <div aria-hidden="true" className="absolute -bottom-20 right-1/3 h-40 w-40 rounded-full bg-emerald-300/20 blur-3xl" />
        <div className="relative flex items-center justify-between gap-5">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-100">
              <span className="h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_12px_rgba(110,231,183,0.9)]" />
              Creative campaign studio
            </div>
            <h1 className="font-display text-2xl font-black tracking-tight sm:text-3xl lg:text-4xl">
              Welcome to{" "}
              <span className="bg-gradient-to-r from-emerald-200 via-cyan-200 to-violet-200 bg-clip-text text-transparent">
                Pixelate Studio
              </span>
            </h1>
          </div>
          <div aria-hidden="true" className="hidden h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.08] shadow-inner sm:flex">
            <Sparkles className="h-8 w-8 text-emerald-200 drop-shadow-[0_0_12px_rgba(167,243,208,0.75)]" />
          </div>
        </div>
      </div>
    </section>
  );
}

export function CampaignCraftingFooter() {
  return (
    <footer
      aria-label="Campaign creation message"
      className="mx-auto w-full max-w-[1720px] px-4 pb-8 pt-2 sm:px-6 lg:px-8"
    >
      <div className="relative flex items-center justify-between gap-4 overflow-hidden rounded-2xl border border-emerald-200/80 bg-gradient-to-r from-white via-emerald-50 to-violet-50 px-4 py-4 shadow-[0_10px_32px_rgba(16,185,129,0.10)] sm:px-6">
        <div aria-hidden="true" className="absolute -right-8 -top-12 h-28 w-28 rounded-full bg-violet-300/20 blur-2xl" />
        <div className="relative flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-md shadow-emerald-700/20">
            <Sparkles className="h-5 w-5" />
          </div>
          <p className="text-sm font-bold tracking-tight text-neutral-800 sm:text-base">
            Your campaign is being{" "}
            <span className="bg-gradient-to-r from-emerald-700 to-violet-600 bg-clip-text text-transparent">
              crafted
            </span>
          </p>
        </div>
        <div aria-hidden="true" className="relative hidden items-center gap-1.5 sm:flex">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
          <span className="h-2 w-2 animate-pulse rounded-full bg-teal-500 [animation-delay:150ms]" />
          <span className="h-2 w-2 animate-pulse rounded-full bg-violet-500 [animation-delay:300ms]" />
        </div>
      </div>
    </footer>
  );
}
