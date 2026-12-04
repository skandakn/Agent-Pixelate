"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, ExternalLink, LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";
import {
  CampaignAssets,
  IntegrationProvider,
  PublishTarget,
} from "@/types/campaign";
import {
  disconnectIntegration,
  fetchIntegrationStatus,
  getIntegrationAuthorizeUrl,
} from "@/lib/campaignClient";
import { useCampaignStore } from "@/store/useCampaignStore";
import { cn } from "@/lib/utils";

interface PublishPanelProps {
  campaignId: string | null;
  assets: CampaignAssets | null;
  approved: boolean;
  onPublish: (approvalConfirmed: boolean) => void | Promise<void>;
}

const CHANNELS: Array<{
  target: PublishTarget;
  provider: IntegrationProvider;
  label: string;
  description: string;
}> = [
  { target: "linkedin", provider: "linkedin", label: "LinkedIn", description: "Publish an organic member post." },
  { target: "instagram", provider: "meta_instagram", label: "Instagram Business", description: "Publish an image or Reel." },
  { target: "meta_ads_paused", provider: "meta_ads", label: "Meta Ads", description: "Create a campaign, ad set, and paused ad." },
  { target: "youtube", provider: "youtube", label: "YouTube", description: "Upload your campaign video as public." },
];

const CTA_OPTIONS = [
  "LEARN_MORE", "SHOP_NOW", "SIGN_UP", "SUBSCRIBE", "BOOK_TRAVEL",
  "CONTACT_US", "DOWNLOAD", "GET_OFFER", "GET_QUOTE", "APPLY_NOW",
];

export function PublishPanel({ campaignId, assets, approved, onPublish }: PublishPanelProps) {
  const {
    integrationStatus,
    setIntegrationStatus,
    publishTargets,
    togglePublishTarget,
    isPublishing,
    publishError,
    publishReceipts,
    publishApprovalConfirmed,
    setPublishApprovalConfirmed,
    autoPublishAfterApprove,
    setAutoPublishAfterApprove,
    metaDailyBudget,
    metaCopyVariantIndex,
    metaObjective,
    metaCta,
    metaAdAccountId,
    metaPageId,
    metaDestinationUrl,
    metaCountryCode,
    metaPixelId,
    setMetaAdsConfig,
    youtubeChannelId,
    setYoutubeChannelId,
  } = useCampaignStore();
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [connectingProvider, setConnectingProvider] = useState<IntegrationProvider | null>(null);
  const [disconnectingProvider, setDisconnectingProvider] = useState<IntegrationProvider | null>(null);

  const refreshStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const next = await fetchIntegrationStatus();
      setIntegrationStatus(next);
      const firstAccount = next.accounts.meta_ads?.[0];
      if (firstAccount && !useCampaignStore.getState().metaAdAccountId) {
        setMetaAdsConfig({
          metaAdAccountId: firstAccount.id,
          metaCountryCode: firstAccount.country_code || "",
        });
      }
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : "Could not load connection status.");
    } finally {
      setStatusLoading(false);
      setConnectingProvider(null);
    }
  }, [setIntegrationStatus, setMetaAdsConfig]);

  useEffect(() => {
    void refreshStatus();
    const handleConnected = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === "pixelate:integration-connected") void refreshStatus();
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === "pixelate:integration-connected") void refreshStatus();
    };
    const handleFocus = () => {
      void refreshStatus();
    };
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel("pixelate:integrations");
      channel.onmessage = (event) => {
        if (event.data?.type === "pixelate:integration-connected") void refreshStatus();
      };
    }
    window.addEventListener("message", handleConnected);
    window.addEventListener("storage", handleStorage);
    window.addEventListener("focus", handleFocus);
    return () => {
      window.removeEventListener("message", handleConnected);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("focus", handleFocus);
      channel?.close();
    };
  }, [refreshStatus]);

  const selectedMetaAd = assets?.metaAds[metaCopyVariantIndex] ?? assets?.metaAds[0];
  const adAccountChoices = integrationStatus?.accounts.meta_ads ?? [];
  const selectedAdAccount = adAccountChoices.find((account) => account.id === metaAdAccountId);
  const hasLiveTarget = publishTargets.some((target) => {
    const provider = CHANNELS.find((channel) => channel.target === target)?.provider;
    return Boolean(provider && integrationStatus?.providers[provider]?.mode === "live");
  });
  const canSubmit = Boolean(campaignId && assets && publishTargets.length && !isPublishing);
  const needsConfirm = !approved && hasLiveTarget;

  const receiptLabel = useMemo(() => (channel: PublishTarget) => {
    if (channel === "linkedin") return "LinkedIn Post ID";
    if (channel === "instagram") return "Instagram Post ID";
    if (channel === "youtube") return "YouTube Video ID";
    return "Meta Campaign / Ad ID";
  }, []);

  return (
    <section aria-labelledby="publish-panel-title" className="rounded-2xl border border-black/[0.08] bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] bg-[#FBFBFD] px-5 py-4">
        <div>
          <h3 id="publish-panel-title" className="text-sm font-semibold text-[#1D1D1F]">Publish &amp; Push to Meta Ads</h3>
          <p className="mt-1 text-xs text-neutral-500">Send approved campaign copy and creative to connected channels.</p>
        </div>
        <button
          type="button"
          onClick={() => void refreshStatus()}
          disabled={statusLoading}
          className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", statusLoading && "animate-spin")} />
          Refresh connections
        </button>
      </div>

      <div className="space-y-5 p-5">
        <div className="grid gap-3 md:grid-cols-4">
          {CHANNELS.map(({ target, provider, label, description }) => {
            const status = integrationStatus?.providers[provider];
            const selected = publishTargets.includes(target);
            const live = status?.mode === "live";
            return (
              <div key={target} className={cn("block rounded-xl border p-3 transition", selected ? "border-neutral-900 bg-neutral-50" : "border-black/[0.08] bg-white")}>
                <label className="flex cursor-pointer items-start justify-between gap-2">
                  <span className="flex items-start gap-2">
                    <input
                      aria-label={`Publish to ${label}`}
                      type="checkbox"
                      checked={selected}
                      onChange={(event) => togglePublishTarget(target, event.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 rounded border-neutral-300 text-neutral-900 focus:ring-neutral-400"
                    />
                    <span>
                      <span className="block text-xs font-semibold text-neutral-900">{label}</span>
                      <span className="mt-1 block text-[11px] leading-relaxed text-neutral-500">{description}</span>
                    </span>
                  </span>
                  <span className={cn("shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold", live ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800")}>
                    {live ? "Live connected" : "Sandbox"}
                  </span>
                </label>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-black/[0.05] pt-2">
                  <span className="truncate text-[10px] text-neutral-400" title={status?.accountLabel || undefined}>
                    {status?.accountLabel || status?.detail || "Checking connection…"}
                  </span>
                  <div className="flex shrink-0 items-center gap-2">
                    {status?.connected && (
                      <button
                        type="button"
                        disabled={disconnectingProvider === provider}
                        onClick={async () => {
                          setStatusError(null);
                          setDisconnectingProvider(provider);
                          try {
                            const updated = await disconnectIntegration(provider);
                            setIntegrationStatus(updated);
                          } catch (err) {
                            setStatusError(
                              err instanceof Error ? err.message : "Failed to disconnect."
                            );
                          } finally {
                            setDisconnectingProvider(null);
                          }
                        }}
                        className="shrink-0 text-[10px] font-semibold text-red-600 hover:text-red-700 disabled:opacity-50"
                      >
                        {disconnectingProvider === provider ? "Disconnecting…" : "Disconnect"}
                      </button>
                    )}
                    {status?.configured ? (
                      <a
                        href={getIntegrationAuthorizeUrl(provider)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          setStatusError(null);
                          setConnectingProvider(provider);
                        }}
                        className="shrink-0 text-[10px] font-semibold text-[#0071E3] hover:text-[#005bb8]"
                      >
                        {connectingProvider === provider ? "Authorizing…" : status.connected ? "Reconnect" : "Connect"}
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="shrink-0 text-[10px] font-semibold text-neutral-300"
                      >
                        Connect
                      </button>
                    )}
                  </div>
                </div>
                {provider === "youtube" && status?.connected && (integrationStatus?.accounts.youtube?.length ?? 0) > 0 && (
                  <label className="mt-2 block text-[10px] font-medium text-neutral-600">YouTube channel
                    <select aria-label="YouTube channel" value={youtubeChannelId || status.accountId || ""}
                      onChange={(event) => setYoutubeChannelId(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-black/[0.1] bg-white px-2 py-1.5 text-xs">
                      {integrationStatus?.accounts.youtube?.map((account) => <option key={account.id} value={account.id}>{account.label}</option>)}
                    </select>
                  </label>
                )}
              </div>
            );
          })}
        </div>

        {publishTargets.includes("meta_ads_paused") && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <h4 className="text-xs font-semibold text-neutral-900">Meta Ads review draft</h4>
                <p className="mt-1 text-[11px] leading-relaxed text-neutral-600">
                  Campaign, ad set, and ad are created with <strong>PAUSED</strong> status. They stay off until you review and activate them in Meta Ads Manager.
                </p>
              </div>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-[11px] font-medium text-neutral-600">
                Meta Ad copy variant
                <select
                  value={metaCopyVariantIndex}
                  onChange={(event) => setMetaAdsConfig({ metaCopyVariantIndex: Number(event.target.value) })}
                  className="mt-1 w-full rounded-lg border border-black/[0.1] bg-white px-2.5 py-2 text-xs text-neutral-900"
                >
                  {(assets?.metaAds ?? []).map((ad, index) => <option key={ad.id} value={index}>{ad.angle}: {ad.headline}</option>)}
                </select>
              </label>
              <label className="text-[11px] font-medium text-neutral-600">
                Daily budget ({selectedAdAccount?.currency || "account currency"})
                <input type="number" min="1" max="100000" step="1" value={metaDailyBudget} onChange={(event) => setMetaAdsConfig({ metaDailyBudget: Number(event.target.value) })} className="mt-1 w-full rounded-lg border border-black/[0.1] bg-white px-2.5 py-2 text-xs text-neutral-900" />
              </label>
              <label className="text-[11px] font-medium text-neutral-600">
                Objective
                <select value={metaObjective} onChange={(event) => setMetaAdsConfig({ metaObjective: event.target.value as "traffic" | "leads" | "conversions" })} className="mt-1 w-full rounded-lg border border-black/[0.1] bg-white px-2.5 py-2 text-xs text-neutral-900">
                  <option value="traffic">Traffic</option><option value="leads">Leads</option><option value="conversions">Conversions</option>
                </select>
              </label>
              <label className="text-[11px] font-medium text-neutral-600">
                Call to action
                <select value={metaCta} onChange={(event) => setMetaAdsConfig({ metaCta: event.target.value })} className="mt-1 w-full rounded-lg border border-black/[0.1] bg-white px-2.5 py-2 text-xs text-neutral-900">
                  {CTA_OPTIONS.map((cta) => <option key={cta} value={cta}>{cta.replaceAll("_", " ")}</option>)}
                </select>
              </label>
              <label className="text-[11px] font-medium text-neutral-600">
                Meta ad account
                {adAccountChoices.length ? (
                  <select value={metaAdAccountId} onChange={(event) => {
                    const account = adAccountChoices.find((item) => item.id === event.target.value);
                    setMetaAdsConfig({ metaAdAccountId: event.target.value, metaCountryCode: account?.country_code || "" });
                  }} className="mt-1 w-full rounded-lg border border-black/[0.1] bg-white px-2.5 py-2 text-xs text-neutral-900">
                    <option value="">Select account</option>
                    {adAccountChoices.map((account) => <option key={account.id} value={account.id}>{account.label} · {account.id}</option>)}
                  </select>
                ) : <input value={metaAdAccountId} onChange={(event) => setMetaAdsConfig({ metaAdAccountId: event.target.value })} placeholder="act_123456789" className="mt-1 w-full rounded-lg border border-black/[0.1] bg-white px-2.5 py-2 text-xs text-neutral-900" />}
              </label>
              <label className="text-[11px] font-medium text-neutral-600">Facebook Page ID<input value={metaPageId} onChange={(event) => setMetaAdsConfig({ metaPageId: event.target.value })} placeholder="Page ID" className="mt-1 w-full rounded-lg border border-black/[0.1] bg-white px-2.5 py-2 text-xs text-neutral-900" /></label>
              <label className="text-[11px] font-medium text-neutral-600">Destination URL<input type="url" value={metaDestinationUrl} onChange={(event) => setMetaAdsConfig({ metaDestinationUrl: event.target.value })} placeholder="https://your-site.example" className="mt-1 w-full rounded-lg border border-black/[0.1] bg-white px-2.5 py-2 text-xs text-neutral-900" /></label>
              <label className="text-[11px] font-medium text-neutral-600">Audience country<input maxLength={2} value={metaCountryCode} onChange={(event) => setMetaAdsConfig({ metaCountryCode: event.target.value.toUpperCase() })} placeholder="US" className="mt-1 w-full rounded-lg border border-black/[0.1] bg-white px-2.5 py-2 text-xs uppercase text-neutral-900" /></label>
              {metaObjective === "conversions" && <label className="text-[11px] font-medium text-neutral-600">Meta Pixel ID<input value={metaPixelId} onChange={(event) => setMetaAdsConfig({ metaPixelId: event.target.value })} placeholder="Pixel ID" className="mt-1 w-full rounded-lg border border-black/[0.1] bg-white px-2.5 py-2 text-xs text-neutral-900" /></label>}
            </div>
            {selectedMetaAd && <p className="mt-3 text-[11px] text-neutral-500">Selected: <strong>{selectedMetaAd.headline}</strong> · {assets?.creatives[selectedMetaAd.creativeIndex]?.title || "Campaign hero creative"}</p>}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/[0.06] bg-[#FBFBFD] p-3">
          <label className="flex items-center gap-2 text-xs text-neutral-700">
            <input type="checkbox" checked={publishApprovalConfirmed} onChange={(event) => setPublishApprovalConfirmed(event.target.checked)} className="h-3.5 w-3.5 rounded border-neutral-300 text-neutral-900" />
            I approve these campaign assets for publishing
          </label>
        </div>

        {!approved && <p className="text-[11px] text-neutral-500">Live channels require campaign approval or the confirmation above. Sandbox previews can run without a live account.</p>}
        {(statusError || publishError) && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{statusError || publishError}</p>}

        <div className="flex flex-wrap items-center justify-end gap-3">
          {statusLoading && <span className="text-[11px] text-neutral-400">Loading connection status…</span>}
          <button
            type="button"
            disabled={!canSubmit || (needsConfirm && !publishApprovalConfirmed)}
            onClick={() => void onPublish(approved || publishApprovalConfirmed)}
            className="inline-flex items-center gap-2 rounded-full bg-[#0071E3] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#005fc4] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isPublishing ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            {publishTargets.includes("meta_ads_paused") ? "Publish Now / Push to Meta Ads" : "Publish Now"}
          </button>
        </div>

        {publishReceipts.length > 0 && (
          <div aria-label="Publish receipts" className="space-y-2 border-t border-black/[0.06] pt-4">
            <h4 className="text-xs font-semibold text-neutral-900">Delivery receipts</h4>
            <div className="grid gap-2 md:grid-cols-3">
              {publishReceipts.map((receipt, index) => (
                <div key={`${receipt.channel}-${receipt.externalId}-${index}`} className="rounded-xl border border-black/[0.08] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-neutral-900">{CHANNELS.find((channel) => channel.target === receipt.channel)?.label}</span>
                    {receipt.status === "paused_draft" ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">PAUSED</span> : <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold text-neutral-700">{receipt.status.replaceAll("_", " ")}</span>}
                  </div>
                  <p className="mt-2 break-all text-[11px] text-neutral-600"><strong>{receiptLabel(receipt.channel)}:</strong> {receipt.externalId || "Unavailable"}</p>
                  {receipt.campaignId && <p className="mt-1 break-all text-[11px] text-neutral-600"><strong>Campaign ID:</strong> {receipt.campaignId}</p>}
                  {receipt.adId && <p className="mt-1 break-all text-[11px] text-neutral-600"><strong>Ad ID:</strong> {receipt.adId}</p>}
                  {receipt.mode === "sandbox_dry_run" && <p className="mt-2 text-[10px] font-semibold text-amber-700">Sandbox mode · no external post or ad was created</p>}
                  {receipt.detail && <p className="mt-1 text-[10px] text-neutral-500">{receipt.detail}</p>}
                  {receipt.externalUrl && <a href={receipt.externalUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold text-[#0071E3]">Open receipt <ExternalLink className="h-3 w-3" /></a>}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

