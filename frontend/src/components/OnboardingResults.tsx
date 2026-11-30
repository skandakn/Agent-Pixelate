'use client';

import { motion } from 'framer-motion';
import { useRouter } from 'next/navigation';

interface OnboardingResultsProps {
  answers: Record<string, string | string[]>;
}

export default function OnboardingResults({ answers }: OnboardingResultsProps) {
  const router = useRouter();

  const getRecommendations = () => {
    const platforms = (answers.platforms as string[]) || [];
    const contentTypes = (answers.content_type as string[]) || [];
    const goal = (answers.campaign_goal as string) || 'launch';
    const visualStyle = (answers.visual_style as string) || 'minimalist';

    const recommendations = {
      agents: [] as string[],
      features: [] as string[],
      deliverables: [] as string[],
      estimatedAssets: 0,
    };

    // Determine which agents to use
    if (contentTypes.includes('ad_copy')) {
      recommendations.agents.push('Copy Agent (GPT-4)');
      recommendations.deliverables.push('Ad Headlines & Descriptions');
      recommendations.deliverables.push('Platform-optimized captions');
    }

    if (contentTypes.includes('static_images') || contentTypes.includes('stories')) {
      recommendations.agents.push('Visual Agent (DALL-E 3)');
      recommendations.deliverables.push('Custom brand imagery');
      recommendations.estimatedAssets += platforms.length * 3;
    }

    if (contentTypes.includes('video')) {
      recommendations.agents.push('Motion Video Agent');
      recommendations.deliverables.push('Animated video content');
      recommendations.estimatedAssets += platforms.length * 2;
    }

    // Platform-specific features
    if (platforms.includes('instagram') || platforms.includes('tiktok')) {
      recommendations.features.push('9:16 Stories/Reels format');
    }
    if (platforms.includes('youtube')) {
      recommendations.features.push('16:9 Cinema format');
    }
    if (platforms.includes('linkedin')) {
      recommendations.features.push('Professional B2B optimization');
    }

    // Goal-based recommendations
    if (goal === 'awareness') {
      recommendations.features.push('Bold visual storytelling');
      recommendations.features.push('Shareable content formats');
    } else if (goal === 'conversion') {
      recommendations.features.push('CTA-focused copy');
      recommendations.features.push('Performance-optimized visuals');
    } else if (goal === 'launch') {
      recommendations.features.push('Product showcase templates');
      recommendations.features.push('Multi-angle product renders');
    }

    // Visual style features
    if (visualStyle === '3d') {
      recommendations.features.push('3D product visualization');
    } else if (visualStyle === 'photorealistic') {
      recommendations.features.push('AI-generated lifestyle imagery');
    }

    return recommendations;
  };

  const recommendations = getRecommendations();

  const container = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1,
      },
    },
  };

  const item = {
    hidden: { opacity: 0, y: 20 },
    show: { opacity: 1, y: 0 },
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-black p-8">
      <div className="max-w-6xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-12"
        >
          <h1 className="text-5xl font-bold text-white mb-4">
            Your Custom Campaign Package
          </h1>
          <p className="text-xl text-white/60">
            Based on your selections, here&apos;s what we&apos;ll create for you
          </p>
        </motion.div>

        <motion.div
          variants={container}
          initial="hidden"
          animate="show"
          className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8"
        >
          {/* AI Agents Card */}
          <motion.div
            variants={item}
            className="bg-white/5 backdrop-blur-xl rounded-2xl p-8 border border-cyan-400/30"
          >
            <div className="flex items-center mb-4">
              <div className="w-12 h-12 rounded-xl bg-cyan-400/20 flex items-center justify-center mr-4">
                <span className="text-2xl">🤖</span>
              </div>
              <h2 className="text-2xl font-bold text-white">AI Agents Assigned</h2>
            </div>
            <ul className="space-y-3">
              {recommendations.agents.map((agent, idx) => (
                <li key={idx} className="flex items-center text-white/80">
                  <span className="w-2 h-2 bg-cyan-400 rounded-full mr-3" />
                  {agent}
                </li>
              ))}
            </ul>
          </motion.div>

          {/* Deliverables Card */}
          <motion.div
            variants={item}
            className="bg-white/5 backdrop-blur-xl rounded-2xl p-8 border border-purple-400/30"
          >
            <div className="flex items-center mb-4">
              <div className="w-12 h-12 rounded-xl bg-purple-400/20 flex items-center justify-center mr-4">
                <span className="text-2xl">📦</span>
              </div>
              <h2 className="text-2xl font-bold text-white">Deliverables</h2>
            </div>
            <ul className="space-y-3">
              {recommendations.deliverables.map((deliverable, idx) => (
                <li key={idx} className="flex items-center text-white/80">
                  <span className="w-2 h-2 bg-purple-400 rounded-full mr-3" />
                  {deliverable}
                </li>
              ))}
            </ul>
          </motion.div>

          {/* Features Card */}
          <motion.div
            variants={item}
            className="bg-white/5 backdrop-blur-xl rounded-2xl p-8 border border-green-400/30"
          >
            <div className="flex items-center mb-4">
              <div className="w-12 h-12 rounded-xl bg-green-400/20 flex items-center justify-center mr-4">
                <span className="text-2xl">✨</span>
              </div>
              <h2 className="text-2xl font-bold text-white">Features Included</h2>
            </div>
            <ul className="space-y-3">
              {recommendations.features.map((feature, idx) => (
                <li key={idx} className="flex items-center text-white/80">
                  <span className="w-2 h-2 bg-green-400 rounded-full mr-3" />
                  {feature}
                </li>
              ))}
            </ul>
          </motion.div>

          {/* Estimated Output Card */}
          <motion.div
            variants={item}
            className="bg-white/5 backdrop-blur-xl rounded-2xl p-8 border border-yellow-400/30"
          >
            <div className="flex items-center mb-4">
              <div className="w-12 h-12 rounded-xl bg-yellow-400/20 flex items-center justify-center mr-4">
                <span className="text-2xl">📊</span>
              </div>
              <h2 className="text-2xl font-bold text-white">Estimated Output</h2>
            </div>
            <div className="space-y-4">
              <div>
                <p className="text-white/60 text-sm mb-1">Total Assets</p>
                <p className="text-4xl font-bold text-white">
                  {recommendations.estimatedAssets}+
                </p>
              </div>
              <div>
                <p className="text-white/60 text-sm mb-1">Platforms</p>
                <p className="text-2xl font-bold text-white">
                  {((answers.platforms as string[]) || []).length}
                </p>
              </div>
              <div>
                <p className="text-white/60 text-sm mb-1">Timeline</p>
                <p className="text-xl font-bold text-white capitalize">
                  {(answers.timeline as string) || 'standard'}
                </p>
              </div>
            </div>
          </motion.div>
        </motion.div>

        {/* Campaign Summary */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.6 }}
          className="bg-gradient-to-r from-cyan-500/10 to-purple-500/10 backdrop-blur-xl rounded-2xl p-8 border border-white/10 mb-8"
        >
          <h2 className="text-3xl font-bold text-white mb-4">Your Campaign Profile</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            <div>
              <p className="text-white/60 text-sm mb-2">Goal</p>
              <p className="text-white font-semibold capitalize">
                {(answers.campaign_goal as string) || 'launch'}
              </p>
            </div>
            <div>
              <p className="text-white/60 text-sm mb-2">Brand Tone</p>
              <p className="text-white font-semibold capitalize">
                {(answers.brand_tone as string) || 'minimalist'}
              </p>
            </div>
            <div>
              <p className="text-white/60 text-sm mb-2">Visual Style</p>
              <p className="text-white font-semibold capitalize">
                {((answers.visual_style as string) || 'minimalist').replace('_', ' ')}
              </p>
            </div>
            <div>
              <p className="text-white/60 text-sm mb-2">Platforms</p>
              <p className="text-white font-semibold">
                {((answers.platforms as string[]) || []).join(', ')}
              </p>
            </div>
          </div>
        </motion.div>

        {/* Action Buttons */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.8 }}
          className="flex flex-col md:flex-row gap-4 justify-center"
        >
          <button
            onClick={() => {
              // Store answers in localStorage for campaign creation
              localStorage.setItem('campaignAnswers', JSON.stringify(answers));
              router.push('/?studio=1');
            }}
            className="px-8 py-4 rounded-xl bg-gradient-to-r from-cyan-400 to-purple-500 text-white font-bold text-lg hover:shadow-2xl hover:shadow-cyan-400/50 transition-all"
          >
            Start Creating Campaign →
          </button>
          <button
            onClick={() => window.location.reload()}
            className="px-8 py-4 rounded-xl bg-white/10 text-white font-semibold hover:bg-white/20 transition-colors"
          >
            Start Over
          </button>
        </motion.div>
      </div>
    </div>
  );
}
