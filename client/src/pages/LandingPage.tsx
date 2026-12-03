import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Stethoscope, ArrowRight, Sparkles } from 'lucide-react';
import { Hero3D } from '../components/landing/Hero3D';
import { LiveSimulator } from '../components/landing/LiveSimulator';
import { FeaturePillars } from '../components/landing/FeaturePillars';
import { WorkflowSection } from '../components/landing/WorkflowSection';
import { ParticleCanvas3D } from '../components/landing/ParticleCanvas3D';

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-white text-[#0C0D12] selection:bg-orange-600 selection:text-white relative overflow-x-clip">
      {/* 3D Dynamic Background Canvas */}
      <ParticleCanvas3D />

      {/* Landing Topbar */}
      <header className="h-20 border-b border-stone-200/80 bg-white/85 backdrop-blur-xl px-6 sm:px-12 flex items-center justify-between sticky top-0 z-50 transition-all">
        <div className="flex items-center gap-3 cursor-pointer group" onClick={() => navigate('/')}>
          <div className="w-10 h-10 rounded-xl bg-[#0C0D12] flex items-center justify-center shadow-md group-hover:scale-105 transition-transform duration-300 border border-neutral-800">
            <Stethoscope className="w-5 h-5 text-orange-400 group-hover:rotate-12 transition-transform duration-300" />
          </div>
          <div>
            <h1 className="font-bold text-[#0C0D12] text-lg tracking-tight leading-none flex items-center gap-1.5">
              Codebase <span className="px-1.5 py-0.5 rounded-md bg-gradient-to-r from-orange-600 to-red-600 text-white font-mono text-sm font-extrabold">Doctor</span>
            </h1>
            <span className="text-[10px] text-stone-500 font-mono tracking-wider uppercase flex items-center gap-1.5 mt-1">
              <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse"></span>
              AI Software Maintenance
            </span>
          </div>
        </div>

        <nav className="hidden md:flex items-center gap-8 text-xs font-mono font-semibold text-stone-600">
          <a href="#sandbox" className="hover:text-orange-600 transition-colors">Sandbox</a>
          <a href="#pillars" className="hover:text-orange-600 transition-colors">7 Pillars</a>
          <a href="#workflow" className="hover:text-orange-600 transition-colors">Workflow</a>
        </nav>

        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/login')}
            className="hidden sm:inline-flex px-4 py-2.5 rounded-xl border border-stone-200 hover:border-orange-500/60 hover:text-orange-600 text-[#0C0D12] text-xs font-semibold transition"
          >
            Sign In
          </button>
          <button
            onClick={() => navigate('/dashboard')}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0C0D12] hover:bg-neutral-800 text-white text-xs font-bold shadow-lg shadow-neutral-950/15 transition active:scale-95 border border-neutral-800"
          >
            <span>Launch Platform</span>
            <ArrowRight className="w-4 h-4 text-orange-400" />
          </button>
        </div>
      </header>

      {/* Main Landing Page Sections */}
      <main className="relative z-10">
        <Hero3D />
        <LiveSimulator />
        <FeaturePillars />
        <WorkflowSection />

        {/* CTA Footer Banner (Volcanic Obsidian & Molten Lava) */}
        <section className="py-20 px-6 max-w-5xl mx-auto text-center">
          <div className="p-10 sm:p-14 rounded-3xl border border-neutral-800 bg-[#0C0D12] space-y-8 shadow-[0_30px_70px_-20px_rgba(12,13,18,0.45)] relative overflow-hidden group">
            {/* Ambient Molten Lava Glow */}
            <div className="absolute -right-20 -bottom-20 w-80 h-80 bg-orange-600/20 rounded-full blur-3xl group-hover:bg-orange-600/30 transition-all duration-500 pointer-events-none"></div>
            <div className="absolute -left-20 -top-20 w-80 h-80 bg-red-600/15 rounded-full blur-3xl group-hover:bg-red-600/25 transition-all duration-500 pointer-events-none"></div>

            <div className="space-y-4 relative z-10 max-w-2xl mx-auto">
              <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-orange-500/15 text-orange-300 text-xs font-mono font-semibold border border-orange-500/30">
                <Sparkles className="w-3.5 h-3.5 text-orange-400" /> Ready to Elevate Your Code Quality?
              </span>
              <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight leading-tight">
                Transform Technical Debt into Production Resilience
              </h2>
              <p className="text-xs sm:text-sm text-neutral-400 font-mono leading-relaxed pt-1">
                Run your first automated software health scan in seconds with zero configuration required.
              </p>
            </div>

            <div className="pt-2 relative z-10 flex flex-col sm:flex-row items-center justify-center gap-4">
              <button
                onClick={() => navigate('/dashboard')}
                className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-gradient-to-r from-orange-500 via-red-600 to-orange-600 hover:from-orange-400 hover:to-red-500 text-white font-extrabold text-sm shadow-[0_12px_30px_-5px_rgba(234,88,12,0.5)] transition-all active:scale-95 inline-flex items-center justify-center gap-2.5 group/btn"
              >
                <Stethoscope className="w-5 h-5 text-white group-hover/btn:rotate-12 transition-transform" />
                <span>Launch Codebase Doctor Platform</span>
                <ArrowRight className="w-4 h-4 text-white group-hover/btn:translate-x-1 transition-transform" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-stone-200 py-10 px-6 text-center text-xs font-mono text-stone-500 relative z-10 bg-white/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-lg bg-[#0C0D12] flex items-center justify-center">
              <Stethoscope className="w-3.5 h-3.5 text-orange-400" />
            </span>
            <span className="text-[#0C0D12] font-bold">Codebase Doctor AI</span>
            <span className="text-stone-400">— 2026 Production Edition</span>
          </div>
          <p className="text-stone-500">Continuous static analysis &amp; LLM automated software maintenance.</p>
        </div>
      </footer>
    </div>
  );
};

