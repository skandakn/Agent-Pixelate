import { CampaignBrief } from "@/types/campaign";

interface CampaignLaunchSummaryProps {
  brief: CampaignBrief;
}

export function CampaignLaunchSummary({ brief }: CampaignLaunchSummaryProps) {
  return (
    <div className="min-w-0">
      <h3 className="truncate text-sm font-semibold text-[#1D1D1F]">
        {brief.productName || "Active Campaign"}
      </h3>
      <p
        aria-label="Campaign description"
        className="max-w-2xl text-xs leading-relaxed text-neutral-500 line-clamp-2"
      >
        {brief.productDescription}
      </p>
    </div>
  );
}
