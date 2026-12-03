import React, { useRef } from 'react';
import { motion, useScroll, useTransform, MotionValue } from 'framer-motion';
import { Cpu, Code2, GitPullRequest, CheckCircle } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface WorkflowStep {
  number: string;
  title: string;
  desc: string;
  footer: string;
  icon: LucideIcon;
  variant: 'white' | 'lava' | 'black';
}

const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    number: '01',
    title: 'Connect Repository',
    desc: 'Paste any public GitHub URL or authenticate with 1-click GitHub OAuth to analyze private repositories securely without altering local configs.',
    footer: 'Zero configuration required',
    icon: Code2,
    variant: 'white',
  },
  {
    number: '02',
    title: '7-Engine AST Audit',
    desc: 'Server clones the repository tree into isolated temporary sandboxes and executes 7 specialized static AST analyzer engines concurrently.',
    footer: 'Sub-second static analysis',
    icon: Cpu,
    variant: 'lava',
  },
  {
    number: '03',
    title: 'LLM Repair & PR Creation',
    desc: 'Gemini LLM synthesizes targeted repairs into clean, reviewable git diff patches and opens automated GitHub Pull Requests in 1 click.',
    footer: 'Automated PR resolution',
    icon: GitPullRequest,
    variant: 'black',
  },
];

interface StickyWorkflowCardProps {
  step: WorkflowStep;
  index: number;
  total: number;
  progress: MotionValue<number>;
}

const StickyWorkflowCard: React.FC<StickyWorkflowCardProps> = ({
  step,
  index,
  total,
  progress,
}) => {
  const Icon = step.icon;
  const start = index / total;
  const targetScale = 1 - (total - 1 - index) * 0.035;
  const scale = useTransform(progress, [start, 1], [1, targetScale]);

  const cardTheme =
    step.variant === 'black'
      ? 'bg-[#0C0D12] border-neutral-800 text-white shadow-[0_28px_65px_-15px_rgba(0,0,0,0.55)]'
      : step.variant === 'lava'
      ? 'bg-gradient-to-br from-orange-600 via-red-600 to-orange-700 border-orange-500/40 text-white shadow-[0_28px_65px_-15px_rgba(234,88,12,0.45)]'
      : 'bg-white border-stone-200 text-[#0C0D12] shadow-[0_24px_60px_-15px_rgba(12,13,18,0.14)]';

  const badgeTheme =
    step.variant === 'black'
      ? 'bg-gradient-to-br from-orange-500 to-red-600 text-white'
      : step.variant === 'lava'
      ? 'bg-[#0C0D12] text-orange-400'
      : 'bg-[#0C0D12] text-orange-400';

  const mutedText =
    step.variant === 'black'
      ? 'text-neutral-300'
      : step.variant === 'lava'
      ? 'text-orange-50'
      : 'text-stone-600';

  const dividerTheme =
    step.variant === 'black'
      ? 'border-neutral-800 text-neutral-300'
      : step.variant === 'lava'
      ? 'border-white/20 text-white'
      : 'border-stone-100 text-stone-700';

  return (
    <div
      className="sticky"
      style={{
        top: `calc(6.5rem + ${index * 18}px)`,
        zIndex: index + 1,
      }}
    >
      <motion.div
        style={{ scale, transformOrigin: 'top center' }}
        className={`p-8 sm:p-10 rounded-3xl border ${cardTheme} relative overflow-hidden`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start gap-5">
            <div
              className={`w-14 h-14 rounded-2xl shrink-0 flex items-center justify-center font-mono font-extrabold text-xl shadow-md ${badgeTheme}`}
            >
              {step.number}
            </div>

            <div className="space-y-2.5 max-w-xl">
              <div className="flex items-center gap-2.5">
                <Icon
                  className={`w-5 h-5 ${
                    step.variant === 'black'
                      ? 'text-orange-400'
                      : step.variant === 'lava'
                      ? 'text-white'
                      : 'text-orange-600'
                  }`}
                />
                <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                  {step.title}
                </h3>
              </div>
              <p className={`text-xs sm:text-sm leading-relaxed font-sans ${mutedText}`}>
                {step.desc}
              </p>
            </div>
          </div>

          <div
            className={`pt-4 md:pt-0 md:pl-6 md:border-l border-t md:border-t-0 shrink-0 text-xs font-mono font-bold flex items-center gap-2 ${dividerTheme}`}
          >
            <CheckCircle
              className={`w-4 h-4 ${
                step.variant === 'black'
                  ? 'text-orange-400'
                  : step.variant === 'lava'
                  ? 'text-white'
                  : 'text-orange-600'
              }`}
            />
            <span>{step.footer}</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export const WorkflowSection: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start start', 'end end'],
  });

  return (
    <section id="workflow" className="py-24 px-6 max-w-5xl mx-auto space-y-14">
      <div className="text-center space-y-4">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-orange-50 border border-orange-200 text-orange-900 text-xs font-mono font-semibold">
          <Cpu className="w-4 h-4 text-orange-600" />
          <span>Autonomous Workflow Engine</span>
        </div>
        <h2 className="text-3xl sm:text-5xl font-extrabold text-[#0C0D12] tracking-tight">
          How Codebase Doctor Audits &amp; Heals
        </h2>
        <p className="text-xs sm:text-sm text-stone-600 font-mono max-w-xl mx-auto">
          Automated 3-step continuous software health pipeline powered by static AST parsing &amp; Gemini AI LLM.
        </p>
      </div>

      <div ref={containerRef} className="space-y-8 pb-8">
        {WORKFLOW_STEPS.map((step, idx) => (
          <StickyWorkflowCard
            key={step.number}
            step={step}
            index={idx}
            total={WORKFLOW_STEPS.length}
            progress={scrollYProgress}
          />
        ))}
      </div>
    </section>
  );
};
