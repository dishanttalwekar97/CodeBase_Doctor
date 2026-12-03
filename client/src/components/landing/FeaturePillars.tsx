import React, { useRef } from 'react';
import { motion, useScroll, useTransform, MotionValue } from 'framer-motion';
import {
  Shield,
  Zap,
  Layers,
  Package,
  TestTube,
  Container,
  Cloud,
  Sparkles,
  CheckCircle,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface PillarItem {
  number: string;
  title: string;
  desc: string;
  icon: LucideIcon;
  badge: string;
  metric: string;
  theme: 'white' | 'black';
}

const PILLARS: PillarItem[] = [
  {
    number: '01',
    title: 'Security AST Scan',
    desc: 'Detects hardcoded AWS/GitHub secrets, private keys, TLS validation bypasses, SQL injections, and weak cryptographic algorithms.',
    icon: Shield,
    badge: 'Zero-Trust Scanner',
    metric: 'OWASP + Secret Regex AST',
    theme: 'white',
  },
  {
    number: '02',
    title: 'Async Performance',
    desc: 'Identifies sequential database calls inside loops (N+1 query risks), event-loop blocking synchronous I/O, and unbounded queries.',
    icon: Zap,
    badge: 'Event Loop Analyzer',
    metric: 'O(n) -> O(1) Batch Detection',
    theme: 'black',
  },
  {
    number: '03',
    title: 'Modular Architecture',
    desc: 'Flags giant source files (>400 lines), deep cyclomatic indentation (>5 levels), and unhandled Express controller async boundaries.',
    icon: Layers,
    badge: 'Complexity AST',
    metric: 'Cyclomatic & Coupling Score',
    theme: 'white',
  },
  {
    number: '04',
    title: 'Dependency Vulnerabilities',
    desc: 'Audits missing lockfiles, wildcard unpinned dependencies (*, latest), and legacy unmaintained npm packages (request, moment).',
    icon: Package,
    badge: 'Package Auditor',
    metric: 'Supply-Chain Hygiene',
    theme: 'black',
  },
  {
    number: '05',
    title: 'Automated Test Coverage',
    desc: 'Calculates test-to-source file coverage ratios and verifies Jest, Vitest, Playwright, or Cypress runner configurations.',
    icon: TestTube,
    badge: 'Coverage Inspector',
    metric: 'Runner & Spec Verification',
    theme: 'white',
  },
  {
    number: '06',
    title: 'Hadolint Docker Audit',
    desc: 'Enforces container least-privilege security (non-root USER directives), base image tag pinning, and Docker layer caching rules.',
    icon: Container,
    badge: 'Dockerfile Engine',
    metric: 'Least-Privilege Container Rules',
    theme: 'black',
  },
  {
    number: '07',
    title: 'Cloud Readiness & K8s',
    desc: 'Checks Kubernetes readiness/liveness probes, container CPU/Memory resource limits, hardcoded compose secrets, and health endpoints.',
    icon: Cloud,
    badge: 'K8s Probe Checker',
    metric: 'Production Manifest Guard',
    theme: 'white',
  },
];

interface StickyPillarCardProps {
  pillar: PillarItem;
  index: number;
  total: number;
  progress: MotionValue<number>;
}

const StickyPillarCard: React.FC<StickyPillarCardProps> = ({
  pillar,
  index,
  total,
  progress,
}) => {
  const Icon = pillar.icon;
  const isBlack = pillar.theme === 'black';

  // Scale earlier cards slightly down as subsequent cards stack over them
  const start = index / total;
  const targetScale = 1 - (total - 1 - index) * 0.028;
  const scale = useTransform(progress, [start, 1], [1, targetScale]);

  return (
    <div
      className="sticky"
      style={{
        top: `calc(6.25rem + ${index * 14}px)`,
        zIndex: index + 1,
      }}
    >
      <motion.div
        style={{ scale, transformOrigin: 'top center' }}
        className={`p-7 sm:p-8 rounded-3xl border transition-shadow duration-300 relative overflow-hidden ${
          isBlack
            ? 'bg-[#0C0D12] border-neutral-800 text-white shadow-[0_24px_60px_-15px_rgba(0,0,0,0.55)]'
            : 'bg-white border-stone-200 text-[#0C0D12] shadow-[0_24px_55px_-15px_rgba(12,13,18,0.12)]'
        }`}
      >
        {/* Top Accent Strip */}
        <div
          className={`absolute top-0 left-0 right-0 h-1 ${
            isBlack
              ? 'bg-gradient-to-r from-orange-500 via-red-600 to-amber-500'
              : 'bg-[#0C0D12]'
          }`}
        />

        <div className="flex flex-col justify-between space-y-5 relative z-10">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-sm ${
                  isBlack
                    ? 'bg-gradient-to-br from-orange-500 to-red-600 text-white'
                    : 'bg-[#0C0D12] text-orange-400'
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>
              <span
                className={`font-mono text-xs font-extrabold tracking-widest ${
                  isBlack ? 'text-orange-400' : 'text-stone-400'
                }`}
              >
                PILLAR {pillar.number}
              </span>
            </div>

            <span
              className={`text-[10px] font-mono px-3 py-1 rounded-full border font-bold uppercase tracking-wider ${
                isBlack
                  ? 'bg-orange-500/15 text-orange-300 border-orange-500/35'
                  : 'bg-orange-50 text-orange-800 border-orange-200'
              }`}
            >
              {pillar.badge}
            </span>
          </div>

          <div className="space-y-2">
            <h3
              className={`text-xl sm:text-2xl font-extrabold tracking-tight ${
                isBlack ? 'text-white' : 'text-[#0C0D12]'
              }`}
            >
              {pillar.title}
            </h3>
            <p
              className={`text-xs sm:text-sm font-sans leading-relaxed ${
                isBlack ? 'text-neutral-300' : 'text-stone-600'
              }`}
            >
              {pillar.desc}
            </p>
          </div>

          <div
            className={`pt-4 text-[11px] font-mono flex flex-wrap items-center justify-between gap-2 border-t ${
              isBlack
                ? 'border-neutral-800 text-neutral-400'
                : 'border-stone-100 text-stone-500'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <CheckCircle
                className={`w-3.5 h-3.5 ${
                  isBlack ? 'text-orange-400' : 'text-orange-600'
                }`}
              />
              <span>{pillar.metric}</span>
            </span>
            <span
              className={`font-bold px-2.5 py-0.5 rounded-md ${
                isBlack
                  ? 'bg-neutral-900 text-orange-400 border border-neutral-800'
                  : 'bg-stone-100 text-[#0C0D12]'
              }`}
            >
              Active AST Rule
            </span>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export const FeaturePillars: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start start', 'end end'],
  });

  return (
    <section id="pillars" className="py-24 px-6 max-w-7xl mx-auto">
      <div
        ref={containerRef}
        className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-start"
      >
        {/* Left Sticky Editorial Column */}
        <div className="lg:col-span-5 lg:sticky lg:top-28 space-y-7">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#0C0D12] text-orange-400 text-xs font-mono font-semibold shadow-sm border border-neutral-800">
            <Sparkles className="w-3.5 h-3.5 text-orange-400" />
            <span>7-Category Automated Diagnostics</span>
          </div>

          <div className="space-y-4">
            <h2 className="text-3xl sm:text-5xl font-extrabold text-[#0C0D12] tracking-tight leading-[1.1]">
              7 Pillars of{' '}
              <span className="relative inline-block">
                <span className="relative z-10 bg-gradient-to-r from-orange-600 via-red-600 to-amber-600 bg-clip-text text-transparent">
                  Software Health
                </span>
                <span className="absolute left-0 right-0 bottom-1 h-2.5 bg-orange-500/15 -z-0 rounded-sm" />
              </span>{' '}
              Analysis
            </h2>
            <p className="text-sm text-stone-600 font-sans leading-relaxed max-w-md">
              Comprehensive static AST analysis combined with our Gemini LLM context repair engine. Scroll through each diagnostic layer as rules stack in real time.
            </p>
          </div>

          {/* Scroll-Synced Volcanic Obsidian Progress Card */}
          <div className="p-6 rounded-3xl bg-[#0C0D12] border border-neutral-800 text-white shadow-2xl space-y-5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-orange-400 font-bold uppercase tracking-wider">
                Diagnostic Stack Progress
              </span>
              <span className="text-neutral-400">01 — 07 Engines</span>
            </div>

            <div className="flex items-stretch gap-4">
              {/* Vertical Scroll Progress Track */}
              <div className="w-1.5 rounded-full bg-neutral-800 overflow-hidden relative">
                <motion.div
                  style={{ scaleY: scrollYProgress, transformOrigin: 'top' }}
                  className="w-full h-full bg-gradient-to-b from-amber-400 via-orange-500 to-red-600 rounded-full"
                />
              </div>

              <div className="flex-1 grid grid-cols-2 gap-3 text-xs font-mono">
                <div className="p-3 rounded-xl bg-neutral-900 border border-neutral-800">
                  <div className="text-lg font-extrabold text-orange-400">7</div>
                  <div className="text-[10px] text-neutral-400 uppercase mt-0.5">
                    AST Analyzers
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-neutral-900 border border-neutral-800">
                  <div className="text-lg font-extrabold text-white">&lt;0.4s</div>
                  <div className="text-[10px] text-neutral-400 uppercase mt-0.5">
                    Scan Latency
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Sticky Stacking Card Deck */}
        <div className="lg:col-span-7 space-y-8 pb-10">
          {PILLARS.map((pillar, idx) => (
            <StickyPillarCard
              key={pillar.number}
              pillar={pillar}
              index={idx}
              total={PILLARS.length}
              progress={scrollYProgress}
            />
          ))}
        </div>
      </div>
    </section>
  );
};
