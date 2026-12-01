"use client";

import React, { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

export default function OnboardingErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[Agent Pixelate Onboarding Error]", error);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#FBFBFD] p-6 text-[#1D1D1F]">
      <div className="w-full max-w-md rounded-2xl border border-black/[0.08] bg-white p-6 text-center shadow-lg">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-semibold tracking-tight text-[#1D1D1F]">
          Onboarding Session Notice
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-neutral-500">
          {error?.message || "An unexpected error occurred while loading personalization questions."}
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#0071E3] px-5 py-2 text-xs font-medium text-white transition hover:bg-[#0077ED]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Reload Questionnaire</span>
        </button>
      </div>
    </div>
  );
}
