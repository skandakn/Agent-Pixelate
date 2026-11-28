import { useEffect, useState } from 'react';
import { CampaignBrief, BrandTone } from '@/types/campaign';

interface OnboardingAnswers {
  campaign_goal: string;
  platforms: string[];
  content_type: string[];
  brand_tone: string;
  visual_style: string;
  timeline: string;
}

/**
 * Hook that checks if user has completed onboarding and returns their preferences
 * to pre-fill campaign brief parameters
 */
export function useOnboardingPreferences() {
  const [preferences, setPreferences] = useState<OnboardingAnswers | null>(null);
  const [hasOnboarded, setHasOnboarded] = useState(false);

  useEffect(() => {
    // Check localStorage for onboarding completion
    const storedAnswers = localStorage.getItem('campaignAnswers');
    if (storedAnswers) {
      try {
        const parsed = JSON.parse(storedAnswers) as OnboardingAnswers;
        setPreferences(parsed);
        setHasOnboarded(true);
      } catch (err) {
        console.error('Failed to parse onboarding preferences:', err);
      }
    }
  }, []);

  /**
   * Convert onboarding answers into a campaign brief template
   */
  const applyPreferencesToBrief = (baseBrief: CampaignBrief): CampaignBrief => {
    if (!preferences) return baseBrief;

    // Map goal to campaign description context
    const goalMapping: Record<string, string> = {
      awareness: 'Increase brand awareness and visibility',
      engagement: 'Drive user engagement and social interactions',
      conversion: 'Generate sales and conversions',
      launch: 'Launch new product with impactful messaging',
    };

    // Map tone to brand tone enum
    const toneMapping: Record<string, BrandTone> = {
      professional: 'Bold',
      playful: 'Playful',
      luxurious: 'Luxury',
      minimalist: 'Minimalist',
      bold: 'Bold',
    };

    // Map visual style to description
    const styleMapping: Record<string, string> = {
      photorealistic: 'Photorealistic product photography with lifestyle settings',
      illustrated: 'Artistic illustrated style with hand-drawn elements',
      '3d': '3D rendered with modern CGI aesthetics',
      minimalist: 'Clean minimal design with generous white space',
      vintage: 'Vintage retro aesthetic with film grain',
    };

    return {
      ...baseBrief,
      productName: baseBrief.productName || 'Your Product',
      productDescription: baseBrief.productDescription ||
        styleMapping[preferences.visual_style] + ' brand campaign',
      brandTone: toneMapping[preferences.brand_tone] || baseBrief.brandTone,
      targetAudience: baseBrief.targetAudience ||
        `${goalMapping[preferences.campaign_goal]} targeting ${preferences.platforms.join(', ')} users`,
    };
  };

  const clearPreferences = () => {
    localStorage.removeItem('campaignAnswers');
    setPreferences(null);
    setHasOnboarded(false);
  };

  return {
    preferences,
    hasOnboarded,
    applyPreferencesToBrief,
    clearPreferences,
  };
}
