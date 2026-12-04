import React from 'react';
import { motion } from 'framer-motion';
import { Sparkles, ShieldCheck, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import SectionHeading from '../SectionHeading';

const Stage3Probability = ({
  prediction,
  isPredicting = false,
  onRefresh,
  dbStatus
}) => {
  const probabilityNum = prediction?.placementProbability
    ? parseInt(prediction.placementProbability, 10)
    : 82;

  const readinessTitle = prediction?.readinessLevel || 'High Placement Readiness';
  const targetPackage = prediction?.targetPackage || '8 - 14 LPA';
  const confidence = prediction?.estimatedConfidence || '94.2%';

  // SVG arc calculation (radius 42, circumference ~264)
  const strokeDashoffset = 264 * (1 - probabilityNum / 100);

  return (
    <div className="py-24 bg-transparent relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        <SectionHeading
          badge="STAGE 3 — PLACEMENT PREDICTION ENGINE"
          title="Know Your Placement Probability"
          subtitle="Get an instant statistical benchmark of your employment probability backed by Supabase database persistence."
          align="center"
          className="mb-14"
        />

        {/* Central Metric Card */}
        <div className="max-w-3xl mx-auto bg-white/85 backdrop-blur-md rounded-3xl p-8 md:p-12 shadow-xl shadow-[#0B2A52]/8 border border-white/80 relative overflow-hidden text-center">
          
          {/* Subtle Background Blue Gradient Pill */}
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-80 h-80 bg-[#18B7C9]/10 rounded-full blur-3xl pointer-events-none" />

          {/* Top AI Badge & Refresh Action */}
          <div className="flex flex-wrap items-center justify-center gap-3 mb-8">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#EAF4FF] text-[#0B2A52] text-xs font-bold border border-[#3B82D0]/20">
              <Sparkles className="w-4 h-4 text-[#18B7C9]" />
              <span>ML Predictive Confidence: {confidence}</span>
            </div>

            {onRefresh && (
              <button
                onClick={onRefresh}
                disabled={isPredicting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white hover:bg-slate-50 text-[#0B2A52] text-xs font-bold border border-slate-200 shadow-xs cursor-pointer transition-all disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#18B7C9] ${isPredicting ? 'animate-spin' : ''}`} />
                <span>{isPredicting ? 'Calculating...' : 'Recalculate'}</span>
              </button>
            )}
          </div>

          {/* Database Persistence Status Badge */}
          {dbStatus && (
            <div className="mb-6 flex justify-center">
              {dbStatus.saved ? (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 border border-emerald-200 rounded-full text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Verified & Saved to Supabase (placement_predictions)</span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50 border border-amber-200 rounded-full text-[11px] font-semibold text-amber-700">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                  <span>{dbStatus.note || 'Calculated in-memory'}</span>
                </div>
              )}
            </div>
          )}

          {/* Large Circular Ring Visualization */}
          <div className="relative w-56 h-56 md:w-64 md:h-64 mx-auto my-2 flex items-center justify-center">
            {/* SVG Progress Ring */}
            <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
              {/* Background Ring */}
              <circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke="#EAF4FF"
                strokeWidth="7"
              />
              {/* Animated Progress Arc */}
              <motion.circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke="#18B7C9"
                strokeWidth="7"
                strokeDasharray="264"
                initial={{ strokeDashoffset: 264 }}
                animate={{ strokeDashoffset }}
                transition={{ duration: 1.2, ease: 'easeOut' }}
                strokeLinecap="round"
              />
            </svg>

            {/* Ring Center Text */}
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <motion.span
                key={probabilityNum}
                initial={{ opacity: 0, scale: 0.7 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.4 }}
                className="text-5xl md:text-6xl font-black text-[#0B2A52] tracking-tight"
              >
                {probabilityNum}%
              </motion.span>
              <span className="text-xs md:text-sm font-bold text-[#18B7C9] uppercase tracking-wider mt-1">
                Placement Probability
              </span>
            </div>
          </div>

          {/* Explanation Text */}
          <div className="mt-8 max-w-xl mx-auto">
            <h3 className="text-xl font-bold text-[#0B2A52] flex items-center justify-center gap-2">
              <ShieldCheck className="w-6 h-6 text-[#18B7C9]" />
              {readinessTitle}
            </h3>
            <p className="mt-2 text-base text-[#64748B] leading-relaxed">
              "Your profile shows strong placement potential for Tier-1 Software Engineering, Full-Stack Development, and Systems Consulting roles."
            </p>
          </div>

          {/* Breakdown Pills */}
          <div className="mt-8 pt-6 border-t border-[#F7FAFF] grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-3 bg-[#F7FAFF] rounded-2xl border border-[#EAF4FF]">
              <p className="text-xs text-[#64748B]">Target Salary Bracket</p>
              <p className="text-sm font-bold text-[#0B2A52] mt-0.5">{targetPackage}</p>
            </div>
            <div className="p-3 bg-[#F7FAFF] rounded-2xl border border-[#EAF4FF]">
              <p className="text-xs text-[#64748B]">Company Tier Match</p>
              <p className="text-sm font-bold text-[#18B7C9] mt-0.5">Tier 1 & Product</p>
            </div>
            <div className="p-3 bg-[#F7FAFF] rounded-2xl border border-[#EAF4FF]">
              <p className="text-xs text-[#64748B]">Est. Offer Window</p>
              <p className="text-sm font-bold text-[#0B2A52] mt-0.5">30 - 45 Days</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Stage3Probability;
