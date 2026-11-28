import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useOnboardingPreferences } from '@/hooks/useOnboardingPreferences';
import { BLANK_CUSTOM_BRIEF } from '@/data/presets';

describe('useOnboardingPreferences', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('returns null preferences when no onboarding data exists', () => {
    const { result } = renderHook(() => useOnboardingPreferences());

    expect(result.current.preferences).toBeNull();
    expect(result.current.hasOnboarded).toBe(false);
  });

  it('loads preferences from localStorage when available', () => {
    const mockAnswers = {
      campaign_goal: 'awareness',
      platforms: ['instagram', 'facebook'],
      content_type: ['static_images', 'video'],
      brand_tone: 'professional',
      visual_style: 'photorealistic',
      timeline: 'standard',
    };

    localStorage.setItem('campaignAnswers', JSON.stringify(mockAnswers));

    const { result } = renderHook(() => useOnboardingPreferences());

    expect(result.current.preferences).toEqual(mockAnswers);
    expect(result.current.hasOnboarded).toBe(true);
  });

  it('applies awareness goal to campaign brief', () => {
    const mockAnswers = {
      campaign_goal: 'awareness',
      platforms: ['instagram'],
      content_type: ['static_images'],
      brand_tone: 'professional',
      visual_style: 'photorealistic',
      timeline: 'standard',
    };

    localStorage.setItem('campaignAnswers', JSON.stringify(mockAnswers));

    const { result } = renderHook(() => useOnboardingPreferences());
    const updatedBrief = result.current.applyPreferencesToBrief(BLANK_CUSTOM_BRIEF);

    expect(updatedBrief.targetAudience).toContain('Increase brand awareness');
  });

  it('applies conversion goal to campaign brief', () => {
    const mockAnswers = {
      campaign_goal: 'conversion',
      platforms: ['facebook'],
      content_type: ['ad_copy'],
      brand_tone: 'bold',
      visual_style: '3d',
      timeline: 'urgent',
    };

    localStorage.setItem('campaignAnswers', JSON.stringify(mockAnswers));

    const { result } = renderHook(() => useOnboardingPreferences());
    const updatedBrief = result.current.applyPreferencesToBrief(BLANK_CUSTOM_BRIEF);

    expect(updatedBrief.targetAudience).toContain('Generate sales and conversions');
  });

  it('applies brand tone to campaign brief', () => {
    const mockAnswers = {
      campaign_goal: 'awareness',
      platforms: ['instagram'],
      content_type: ['static_images'],
      brand_tone: 'luxurious',
      visual_style: 'photorealistic',
      timeline: 'standard',
    };

    localStorage.setItem('campaignAnswers', JSON.stringify(mockAnswers));

    const { result } = renderHook(() => useOnboardingPreferences());
    const updatedBrief = result.current.applyPreferencesToBrief(BLANK_CUSTOM_BRIEF);

    expect(updatedBrief.brandTone).toBe('Luxury');
  });

  it('applies visual style to product description', () => {
    const mockAnswers = {
      campaign_goal: 'launch',
      platforms: ['youtube'],
      content_type: ['video'],
      brand_tone: 'luxurious',
      visual_style: '3d',
      timeline: 'flexible',
    };

    localStorage.setItem('campaignAnswers', JSON.stringify(mockAnswers));

    const { result } = renderHook(() => useOnboardingPreferences());
    const updatedBrief = result.current.applyPreferencesToBrief(BLANK_CUSTOM_BRIEF);

    expect(updatedBrief.productDescription).toContain('3D rendered');
  });

  it('includes platform preferences in target audience', () => {
    const mockAnswers = {
      campaign_goal: 'engagement',
      platforms: ['instagram', 'tiktok'],
      content_type: ['stories'],
      brand_tone: 'minimalist',
      visual_style: 'minimalist',
      timeline: 'standard',
    };

    localStorage.setItem('campaignAnswers', JSON.stringify(mockAnswers));

    const { result } = renderHook(() => useOnboardingPreferences());
    const updatedBrief = result.current.applyPreferencesToBrief(BLANK_CUSTOM_BRIEF);

    expect(updatedBrief.targetAudience).toContain('instagram');
    expect(updatedBrief.targetAudience).toContain('tiktok');
  });

  it('clears preferences from localStorage', () => {
    const mockAnswers = {
      campaign_goal: 'awareness',
      platforms: ['instagram'],
      content_type: ['static_images'],
      brand_tone: 'professional',
      visual_style: 'photorealistic',
      timeline: 'standard',
    };

    localStorage.setItem('campaignAnswers', JSON.stringify(mockAnswers));

    const { result } = renderHook(() => useOnboardingPreferences());
    expect(result.current.hasOnboarded).toBe(true);

    result.current.clearPreferences();

    expect(localStorage.getItem('campaignAnswers')).toBeNull();
  });

  it('handles malformed localStorage data gracefully', () => {
    localStorage.setItem('campaignAnswers', 'invalid-json');

    const { result } = renderHook(() => useOnboardingPreferences());

    expect(result.current.preferences).toBeNull();
    expect(result.current.hasOnboarded).toBe(false);
  });

  it('returns unchanged brief when no preferences exist', () => {
    const { result } = renderHook(() => useOnboardingPreferences());
    const updatedBrief = result.current.applyPreferencesToBrief(BLANK_CUSTOM_BRIEF);

    expect(updatedBrief).toEqual(BLANK_CUSTOM_BRIEF);
  });
});
