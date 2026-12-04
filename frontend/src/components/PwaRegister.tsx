"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function PwaRegister() {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
  }, []);

  if (!installPrompt || dismissed) return null;

  const handleInstall = async () => {
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } finally {
      setInstallPrompt(null);
    }
  };

  return (
    <div
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-2xl border border-neutral-800 bg-[#09090B]/95 px-4 py-3 text-white shadow-2xl backdrop-blur-md sm:left-auto sm:right-6"
      style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
    >
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold">Install Pixelate Studio</p>
        <p className="truncate text-[11px] text-neutral-400">Launch full-screen on mobile &amp; desktop</p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={handleInstall}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-black transition hover:bg-[#34D399]"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Install</span>
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss install prompt"
          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
