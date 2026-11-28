'use client';

import { useState } from 'react';
import OnboardingQuestionnaire from '@/components/OnboardingQuestionnaire';
import OnboardingResults from '@/components/OnboardingResults';

export default function OnboardingPage() {
  const [answers, setAnswers] = useState<Record<string, string | string[]> | null>(null);

  if (answers) {
    return <OnboardingResults answers={answers} />;
  }

  return <OnboardingQuestionnaire onComplete={setAnswers} />;
}
