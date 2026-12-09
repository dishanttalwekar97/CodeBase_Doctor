import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { Stethoscope, Sparkles, ArrowRight, ShieldCheck, Zap, GitBranch, Play, CheckCircle2, Lock, Cpu, Server } from 'lucide-react';
import { RadialGauge } from '../dashboard/RadialGauge';
import { useScan } from '../../context/ScanContext';

export const Hero3D: React.FC = () => {
  const navigate = useNavigate();
  const { connectNewRepo, triggerScan } = useScan();
  const [url, setUrl] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [rotateX, setRotateX] = useState(0);
  const [rotateY, setRotateY] = useState(0);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const card = e.currentTarget.getBoundingClientRect();
    const centerX = card.left + card.width / 2;
    const centerY = card.top + card.height / 2;
    const mouseX = e.clientX - centerX;
    const mouseY = e.clientY - centerY;

    const rY = (mouseX / (card.width / 2)) * 14;
    const rX = (-mouseY / (card.height / 2)) * 14;

    setRotateX(rX);
    setRotateY(rY);
  };

  const handleMouseLeave = () => {
    setRotateX(0);
    setRotateY(0);
  };

  const handleQuickAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      navigate('/dashboard');
      return;
    }
    setAnalyzing(true);
    setQuickError(null);
    try {
      const repo = await connectNewRepo(url.trim());
      if (repo) {
        navigate('/dashboard');
        await triggerScan(repo.url, repo.id);
      }
    } catch (err: any) {
      setQuickError(err?.response?.data?.error || err?.message || 'Unable to analyze repository.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <section className="relative pt-16 pb-20 px-6 overflow-hidden min-h-[90vh] flex flex-col items-center justify-center">
      {/* Subtle Molten Lava & Warm Ember Ambient Glows */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[680px] h-[420px] bg-gradient-to-tr from-orange-500/15 via-red-500/10 to-amber-400/15 rounded-full blur-[130px] pointer-events-none -z-10" />
      <div className="absolute top-1/3 left-1/4 w-[360px] h-[360px] bg-orange-400/10 rounded-full blur-[110px] pointer-events-none -z-10" />

      <div className="max-w-6xl mx-auto text-center space-y-8 z-10">
        {/* Top Badge Pill */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-white border border-stone-200 text-neutral-800 text-xs font-mono shadow-sm"
        >
          <Sparkles className="w-3.5 h-3.5 text-orange-600" />
          <span className="font-medium">Next-Gen Autonomous AI Software Health &amp; Repair Engine</span>
          <span className="px-2 py-0.5 rounded-full bg-gradient-to-r from-orange-600 to-red-600 text-white text-[10px] font-bold uppercase tracking-wider">v2.0</span>
        </motion.div>

        {/* Hero Title */}
        <motion.h1
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="text-4xl sm:text-6xl lg:text-7xl font-extrabold text-[#0C0D12] tracking-tight leading-[1.08]"
        >
          Diagnose &amp; Repair Your Codebase with{' '}
          <span className="relative inline-block whitespace-nowrap">
            <span className="relative z-10 bg-gradient-to-r from-orange-600 via-red-600 to-amber-600 bg-clip-text text-transparent">
              AI Doctor Precision
            </span>
            <span className="absolute left-0 right-0 bottom-1 h-2.5 sm:h-3 bg-orange-500/15 -z-0 rounded-sm" />
          </span>
        </motion.h1>

        {/* Subtitle */}
        <motion.p
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="text-stone-600 text-base sm:text-lg max-w-3xl mx-auto font-sans leading-relaxed"
        >
          Connect any GitHub repository to receive automated static AST diagnostics across 7 quality pillars, instant LLM-generated code repair diffs, and 1-click Pull Request deployment.
        </motion.p>

        {/* Instant GitHub Audit Form */}
        <motion.form
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          onSubmit={handleQuickAnalyze}
          className="max-w-xl mx-auto flex flex-col sm:flex-row items-center gap-2.5 p-2 rounded-2xl bg-white border border-stone-200 shadow-[0_18px_45px_-15px_rgba(12,13,18,0.12)]"
        >
          <div className="relative flex-1 w-full">
            <GitBranch className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="https://github.com/owner/repository"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="w-full bg-stone-50 border border-stone-200 rounded-xl pl-10 pr-4 py-3 text-xs font-mono text-[#0C0D12] placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-orange-600 focus:ring-2 focus:ring-orange-500/20 transition"
            />
          </div>

          <button
            type="submit"
            disabled={analyzing}
            className="w-full sm:w-auto px-6 py-3 rounded-xl bg-gradient-to-r from-orange-600 via-red-600 to-orange-600 hover:from-orange-500 hover:to-red-500 text-white font-bold text-xs shadow-[0_8px_22px_-4px_rgba(234,88,12,0.5)] transition active:scale-95 flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Play className={`w-3.5 h-3.5 fill-current ${analyzing ? 'animate-spin' : ''}`} />
            <span>{analyzing ? 'Analyzing Repo...' : 'Audit Repository'}</span>
          </button>
        </motion.form>

        {quickError && (
          <p className="text-xs font-mono text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-2 max-w-xl mx-auto">
            {quickError}
          </p>
        )}

        {/* Stat Counter Pills */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
          className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-3xl mx-auto pt-2"
        >
          <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-sm hover:border-orange-500/60 transition-colors text-center">
            <div className="text-xl font-extrabold text-[#0C0D12] font-mono">1,240+</div>
            <div className="text-[10px] text-stone-500 font-mono uppercase tracking-wider mt-1">Codebases Audited</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-sm hover:border-orange-500/60 transition-colors text-center">
            <div className="text-xl font-extrabold text-[#0C0D12] font-mono flex items-center justify-center gap-1.5">
              <span>99.4%</span>
              <span className="w-2 h-2 rounded-full bg-orange-600 inline-block" />
            </div>
            <div className="text-[10px] text-stone-500 font-mono uppercase tracking-wider mt-1">Flaw Detection Rate</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-sm hover:border-orange-500/60 transition-colors text-center">
            <div className="text-xl font-extrabold text-[#0C0D12] font-mono">&lt;0.4s</div>
            <div className="text-[10px] text-stone-500 font-mono uppercase tracking-wider mt-1">Static AST Latency</div>
          </div>

          <div className="bg-[#0C0D12] p-4 rounded-2xl border border-neutral-800 shadow-sm text-center">
            <div className="text-xl font-extrabold text-orange-400 font-mono">1-Click</div>
            <div className="text-[10px] text-neutral-400 font-mono uppercase tracking-wider mt-1">GitHub PR Fixes</div>
          </div>
        </motion.div>

        {/* Interactive 3D Gyro Tilt Dashboard Preview Card */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="pt-8 relative"
          style={{ perspective: 1000 }}
        >
          {/* Interactive Card */}
          <div
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            style={{
              transform: `rotateX(${rotateX}deg) rotateY(${rotateY}deg)`,
              transition: 'transform 0.1s ease-out',
              transformStyle: 'preserve-3d'
            }}
            className="max-w-4xl mx-auto bg-white rounded-3xl border border-stone-200 hover:border-orange-500/70 shadow-[0_30px_70px_-20px_rgba(12,13,18,0.18)] relative group cursor-pointer transition-all duration-300 overflow-hidden"
            onClick={() => navigate('/dashboard')}
          >
            {/* Sleek Volcanic Obsidian Window Bar */}
            <div className="bg-[#0C0D12] px-6 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4 border-b border-neutral-800">
              <div className="flex items-center gap-2.5">
                <div className="w-3 h-3 rounded-full bg-neutral-700" />
                <div className="w-3 h-3 rounded-full bg-orange-500" />
                <div className="w-3 h-3 rounded-full bg-white/85" />
                <span className="font-mono text-xs text-neutral-200 font-semibold ml-2">expressjs/express (main)</span>
              </div>

              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-orange-500/15 text-orange-300 border border-orange-500/35 text-[11px] font-mono font-bold">
                <CheckCircle2 className="w-3.5 h-3.5 text-orange-400" />
                <span>Live 3D Audit Active</span>
              </div>
            </div>

            {/* 3D Dashboard Content */}
            <div className="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center bg-white">
              <div className="md:col-span-5 flex flex-col items-center justify-center">
                <RadialGauge score={88} size={180} variant="light" />
              </div>

              <div className="md:col-span-7 space-y-3 text-left">
                <div className="text-xs font-mono text-[#0C0D12] font-bold uppercase tracking-wider flex items-center justify-between">
                  <span>Automated Diagnostics Matrix</span>
                  <span className="text-[10px] text-stone-400 font-mono">Real Time</span>
                </div>

                <div className="space-y-2.5 font-mono text-xs text-stone-800">
                  <div className="flex justify-between items-center p-3 rounded-xl bg-stone-50 border border-stone-200 group-hover:border-stone-300 transition">
                    <span className="flex items-center gap-2.5 font-medium">
                      <span className="w-6 h-6 rounded-lg bg-[#0C0D12] text-orange-400 flex items-center justify-center">
                        <Lock className="w-3.5 h-3.5" />
                      </span>
                      Security AST Scan
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#0C0D12] text-orange-400 font-bold">92 / 100</span>
                  </div>

                  <div className="flex justify-between items-center p-3 rounded-xl bg-stone-50 border border-stone-200 group-hover:border-stone-300 transition">
                    <span className="flex items-center gap-2.5 font-medium">
                      <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-orange-500 to-red-600 text-white flex items-center justify-center">
                        <Zap className="w-3.5 h-3.5" />
                      </span>
                      Async Performance Engine
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-orange-50 text-orange-700 border border-orange-200 font-bold">88 / 100</span>
                  </div>

                  <div className="flex justify-between items-center p-3 rounded-xl bg-stone-50 border border-stone-200 group-hover:border-stone-300 transition">
                    <span className="flex items-center gap-2.5 font-medium">
                      <span className="w-6 h-6 rounded-lg bg-[#0C0D12] text-orange-400 flex items-center justify-center">
                        <Cpu className="w-3.5 h-3.5" />
                      </span>
                      Architectural Coupling
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-stone-200 text-[#0C0D12] font-bold">85 / 100</span>
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-between text-xs font-mono text-stone-500">
                  <span>2 Active Flaws Identified</span>
                  <span className="text-[#0C0D12] group-hover:translate-x-1.5 transition flex items-center gap-1 font-bold underline decoration-orange-500 decoration-2 underline-offset-4">
                    Launch Interactive Dashboard ↗
                  </span>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
};
