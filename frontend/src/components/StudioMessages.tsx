import { Clapperboard, Megaphone, Palette, Sparkles, Video } from "lucide-react";

export function StudioWelcomeBanner() {
  return (
    <section
      aria-label="Pixelate Studio welcome"
      className="mx-auto w-full max-w-[1000px] px-4 pt-4 sm:px-6 lg:px-8"
    >
      <div className="relative isolate overflow-hidden rounded-[26px] border border-white/15 bg-gradient-to-br from-[#071A13] via-[#075743] to-[#0F766E] px-5 py-4 text-white shadow-[0_18px_50px_rgba(5,46,34,0.22)] sm:px-7 sm:py-5 lg:min-h-[180px]">
        <div aria-hidden="true" className="absolute inset-0 opacity-[0.14] [background-image:radial-gradient(rgba(255,255,255,0.9)_1px,transparent_1px)] [background-size:18px_18px]" />
        <div aria-hidden="true" className="absolute -right-8 -top-16 h-48 w-48 rounded-full bg-violet-400/20 blur-3xl" />
        <div aria-hidden="true" className="absolute -bottom-20 right-1/3 h-40 w-40 rounded-full bg-emerald-300/20 blur-3xl" />
        <div aria-hidden="true" className="absolute left-[43%] top-0 h-full w-px bg-gradient-to-b from-transparent via-white/15 to-transparent" />
        <div className="relative flex min-h-[132px] items-center justify-between gap-4">
          <div className="max-w-xl">
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-100">
              <Sparkles className="h-3 w-3 text-emerald-200" />
              Creative campaign studio
            </div>
            <h1 className="font-display text-xl font-black tracking-tight sm:text-2xl lg:text-3xl">
              Welcome to{" "}
              <span className="bg-gradient-to-r from-emerald-200 via-cyan-200 to-violet-200 bg-clip-text text-transparent">
                Pixelate Studio
              </span>
            </h1>
            <p className="mt-1 max-w-xl text-[11px] font-medium leading-relaxed text-emerald-50/75 sm:text-xs">
              Briefs, visuals, video and launch-ready copy in one creative workspace.
            </p>
            <div className="mt-2 flex flex-wrap gap-2" aria-label="Studio tools">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-2.5 py-1 font-mono text-[9px] font-bold uppercase tracking-wider text-white/90">
                <Palette className="h-3 w-3 text-pink-200" /> Visuals
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-2.5 py-1 font-mono text-[9px] font-bold uppercase tracking-wider text-white/90">
                <Video className="h-3 w-3 text-cyan-200" /> Video studio
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-2.5 py-1 font-mono text-[9px] font-bold uppercase tracking-wider text-white/90">
                <Megaphone className="h-3 w-3 text-amber-200" /> Campaigns
              </span>
            </div>
          </div>
          <aside
            role="img"
            aria-label="Studio creative kit with a campaign poster, video card and copy card"
            className="relative hidden h-[140px] w-[300px] shrink-0 lg:block"
          >
            <div aria-hidden="true" className="absolute right-4 top-4 h-[108px] w-[238px] -rotate-2 rounded-2xl border border-white/20 bg-white/[0.12] p-2.5 shadow-2xl shadow-emerald-950/30 backdrop-blur-md">
              <div className="mb-1.5 flex items-center justify-between font-mono text-[7px] font-bold uppercase tracking-[0.18em] text-emerald-50/80">
                <span>Campaign kit</span>
                <span className="inline-flex items-center gap-1 text-emerald-200"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> Ready</span>
              </div>
              <div className="flex gap-2">
                <div className="relative flex h-[62px] w-[84px] shrink-0 flex-col justify-between overflow-hidden rounded-lg border border-white/30 bg-gradient-to-br from-fuchsia-400 via-rose-400 to-amber-300 p-1.5 shadow-lg">
                  <div aria-hidden="true" className="absolute -right-2 -top-3 h-10 w-10 rounded-full border-[5px] border-white/35" />
                  <span className="relative rounded bg-black/20 px-1 py-0.5 font-mono text-[6px] font-black tracking-widest text-white">NEW DROP</span>
                  <Sparkles className="relative h-4 w-4 self-end text-white drop-shadow-md" />
                </div>
                <div className="grid flex-1 grid-rows-2 gap-2">
                  <div className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0c332d]/80 px-1.5 text-[8px] font-bold text-white">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-cyan-300/20 text-cyan-100"><Clapperboard className="h-3.5 w-3.5" /></span>
                    <span>VIDEO <span className="block font-mono text-[6px] font-medium text-emerald-100/65">16:9 · 9:16</span></span>
                  </div>
                  <div className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0c332d]/80 px-1.5 text-[8px] font-bold text-white">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-amber-300/20 text-amber-100"><Megaphone className="h-3.5 w-3.5" /></span>
                    <span>COPY <span className="block font-mono text-[6px] font-medium text-emerald-100/65">Channel ready</span></span>
                  </div>
                </div>
              </div>
            </div>
            <div aria-hidden="true" className="absolute right-0 top-0 rotate-6 rounded-full border border-amber-100/50 bg-gradient-to-r from-amber-200 to-yellow-100 px-3 py-1.5 font-mono text-[8px] font-black uppercase tracking-[0.16em] text-emerald-950 shadow-lg">
              <span className="inline-flex items-center gap-1.5"><Sparkles className="h-3 w-3" /> Creative kit</span>
            </div>
            <div aria-hidden="true" className="absolute bottom-0 left-0 -rotate-6 rounded-full border border-violet-100/40 bg-gradient-to-r from-violet-300 to-fuchsia-200 px-3 py-1.5 font-mono text-[8px] font-black uppercase tracking-[0.16em] text-violet-950 shadow-lg">
              Studio made ✦
            </div>
            <div aria-hidden="true" className="absolute bottom-2 right-2 flex h-8 w-8 rotate-12 items-center justify-center rounded-xl border border-cyan-100/40 bg-cyan-300/20 text-cyan-100 shadow-lg">
              <Video className="h-4 w-4" />
            </div>
          </aside>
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
