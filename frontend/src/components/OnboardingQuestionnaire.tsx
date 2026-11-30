'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

interface QuestionOption {
  id: string;
  label: string;
  value: string;
  description?: string;
}

interface Question {
  id: string;
  question: string;
  type: 'single' | 'multiple';
  options: QuestionOption[];
  required: boolean;
}

const questions: Question[] = [
  {
    id: 'campaign_goal',
    question: 'What is your primary campaign goal?',
    type: 'single',
    required: true,
    options: [
      { id: 'awareness', label: 'Brand Awareness', value: 'awareness', description: 'Increase visibility and recognition' },
      { id: 'engagement', label: 'Engagement', value: 'engagement', description: 'Drive interactions and conversations' },
      { id: 'conversion', label: 'Conversions', value: 'conversion', description: 'Generate sales or sign-ups' },
      { id: 'launch', label: 'Product Launch', value: 'launch', description: 'Introduce a new product or service' },
    ],
  },
  {
    id: 'platforms',
    question: 'Which platforms do you want to target?',
    type: 'multiple',
    required: true,
    options: [
      { id: 'instagram', label: 'Instagram', value: 'instagram' },
      { id: 'facebook', label: 'Facebook', value: 'facebook' },
      { id: 'tiktok', label: 'TikTok', value: 'tiktok' },
      { id: 'youtube', label: 'YouTube', value: 'youtube' },
      { id: 'twitter', label: 'Twitter/X', value: 'twitter' },
      { id: 'linkedin', label: 'LinkedIn', value: 'linkedin' },
    ],
  },
  {
    id: 'content_type',
    question: 'What type of content do you need?',
    type: 'multiple',
    required: true,
    options: [
      { id: 'static_images', label: 'Static Images', value: 'static_images', description: 'Photos, graphics, posters' },
      { id: 'video', label: 'Video Content', value: 'video', description: 'Short-form or long-form videos' },
      { id: 'ad_copy', label: 'Ad Copy', value: 'ad_copy', description: 'Captions, headlines, descriptions' },
      { id: 'stories', label: 'Stories/Reels', value: 'stories', description: 'Vertical 9:16 format content' },
    ],
  },
  {
    id: 'brand_tone',
    question: 'What tone should your brand convey?',
    type: 'single',
    required: true,
    options: [
      { id: 'professional', label: 'Professional', value: 'professional' },
      { id: 'playful', label: 'Playful', value: 'playful' },
      { id: 'luxurious', label: 'Luxurious', value: 'luxurious' },
      { id: 'minimalist', label: 'Minimalist', value: 'minimalist' },
      { id: 'bold', label: 'Bold & Edgy', value: 'bold' },
    ],
  },
  {
    id: 'visual_style',
    question: 'Preferred visual style?',
    type: 'single',
    required: true,
    options: [
      { id: 'photorealistic', label: 'Photorealistic', value: 'photorealistic' },
      { id: 'illustrated', label: 'Illustrated/Artistic', value: 'illustrated' },
      { id: '3d', label: '3D Rendered', value: '3d' },
      { id: 'minimalist', label: 'Clean & Minimalist', value: 'minimalist' },
      { id: 'vintage', label: 'Vintage/Retro', value: 'vintage' },
    ],
  },
  {
    id: 'timeline',
    question: 'What is your timeline?',
    type: 'single',
    required: true,
    options: [
      { id: 'urgent', label: 'Urgent (1-2 days)', value: 'urgent' },
      { id: 'standard', label: 'Standard (3-7 days)', value: 'standard' },
      { id: 'flexible', label: 'Flexible (1-2 weeks)', value: 'flexible' },
    ],
  },
];

interface OnboardingQuestionnaireProps {
  onComplete: (answers: Record<string, string | string[]>) => void;
}

export default function OnboardingQuestionnaire({ onComplete }: OnboardingQuestionnaireProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [direction, setDirection] = useState(1);

  const currentQuestion = questions[currentStep];
  const progress = ((currentStep + 1) / questions.length) * 100;

  const handleAnswer = (questionId: string, value: string, isMultiple: boolean) => {
    if (isMultiple) {
      const currentAnswers = (answers[questionId] as string[]) || [];
      const newAnswers = currentAnswers.includes(value)
        ? currentAnswers.filter((v) => v !== value)
        : [...currentAnswers, value];
      setAnswers({ ...answers, [questionId]: newAnswers });
    } else {
      setAnswers({ ...answers, [questionId]: value });
    }
  };

  const canProceed = () => {
    const answer = answers[currentQuestion.id];
    if (!currentQuestion.required) return true;
    if (Array.isArray(answer)) return answer.length > 0;
    return !!answer;
  };

  const handleNext = () => {
    if (currentStep < questions.length - 1) {
      setDirection(1);
      setCurrentStep(currentStep + 1);
    } else {
      onComplete(answers);
    }
  };

  const handleBack = () => {
    if (currentStep > 0) {
      setDirection(-1);
      setCurrentStep(currentStep - 1);
    }
  };

  const isSelected = (optionValue: string) => {
    const answer = answers[currentQuestion.id];
    if (Array.isArray(answer)) {
      return answer.includes(optionValue);
    }
    return answer === optionValue;
  };

  const slideVariants = {
    enter: (direction: number) => ({
      x: direction > 0 ? 1000 : -1000,
      opacity: 0,
    }),
    center: {
      zIndex: 1,
      x: 0,
      opacity: 1,
    },
    exit: (direction: number) => ({
      zIndex: 0,
      x: direction < 0 ? 1000 : -1000,
      opacity: 0,
    }),
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-black flex items-center justify-center p-4">
      <div className="max-w-3xl w-full">
        {/* Top Back Link */}
        <div className="mb-6 flex items-center justify-between">
          <a
            href="/?studio=1"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-xs font-medium text-white/80 hover:bg-white/20 hover:text-white transition"
          >
            ← Back to Studio
          </a>
          <span className="text-xs font-mono uppercase tracking-wider text-cyan-300/80">
            Campaign Personalization
          </span>
        </div>

        {/* Progress Bar */}
        <div className="mb-8">
          <div className="flex justify-between items-center mb-2">
            <span className="text-white/60 text-sm">
              Question {currentStep + 1} of {questions.length}
            </span>
            <span className="text-white/60 text-sm">{Math.round(progress)}% Complete</span>
          </div>
          <div className="h-2 bg-white/10 rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-cyan-400 to-purple-500"
              initial={{ width: 0 }}
              animate={{ width: `${progress}%` }}
              transition={{ duration: 0.5 }}
            />
          </div>
        </div>

        {/* Question Card */}
        <div className="relative overflow-hidden">
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.div
              key={currentStep}
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{
                x: { type: 'spring', stiffness: 300, damping: 30 },
                opacity: { duration: 0.2 },
              }}
              className="bg-white/5 backdrop-blur-xl rounded-2xl p-8 border border-white/10"
            >
              <h2 className="text-3xl font-bold text-white mb-2">
                {currentQuestion.question}
              </h2>
              <p className="text-white/60 mb-8">
                {currentQuestion.type === 'multiple'
                  ? 'Select all that apply'
                  : 'Select one option'}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {currentQuestion.options.map((option) => (
                  <motion.button
                    key={option.id}
                    onClick={() =>
                      handleAnswer(
                        currentQuestion.id,
                        option.value,
                        currentQuestion.type === 'multiple'
                      )
                    }
                    className={`p-6 rounded-xl border-2 transition-all text-left ${
                      isSelected(option.value)
                        ? 'border-cyan-400 bg-cyan-400/20'
                        : 'border-white/20 bg-white/5 hover:border-white/40'
                    }`}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <h3 className="text-white font-semibold mb-1">{option.label}</h3>
                        {option.description && (
                          <p className="text-white/60 text-sm">{option.description}</p>
                        )}
                      </div>
                      <div
                        className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ml-4 ${
                          isSelected(option.value)
                            ? 'border-cyan-400 bg-cyan-400'
                            : 'border-white/40'
                        }`}
                      >
                        {isSelected(option.value) && (
                          <motion.div
                            initial={{ scale: 0 }}
                            animate={{ scale: 1 }}
                            className="w-2 h-2 bg-white rounded-full"
                          />
                        )}
                      </div>
                    </div>
                  </motion.button>
                ))}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Navigation Buttons */}
        <div className="flex justify-between items-center mt-8">
          <button
            onClick={handleBack}
            disabled={currentStep === 0}
            className="px-6 py-3 rounded-lg bg-white/10 text-white disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white/20 transition-colors"
          >
            ← Back
          </button>
          <button
            onClick={handleNext}
            disabled={!canProceed()}
            className="px-8 py-3 rounded-lg bg-gradient-to-r from-cyan-400 to-purple-500 text-white font-semibold disabled:opacity-30 disabled:cursor-not-allowed hover:shadow-lg hover:shadow-cyan-400/50 transition-all"
          >
            {currentStep === questions.length - 1 ? 'Complete' : 'Next →'}
          </button>
        </div>
      </div>
    </div>
  );
}
