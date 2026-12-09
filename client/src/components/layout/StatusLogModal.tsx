import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Terminal, Shield, Cpu, Sparkles, AlertCircle, X } from 'lucide-react';
import { useScan } from '../../context/ScanContext';

export const StatusLogModal: React.FC = () => {
  const { scanning, scanError, clearScanError, statusLogs, progressPercent, selectedRepo } = useScan();

  if (!scanning && !scanError) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="w-full max-w-2xl bg-[#0D1117] border border-indigo-500/30 rounded-xl shadow-glow overflow-hidden"
        >
          {/* Header */}
          <div className="px-5 py-4 border-b border-white/10 bg-[#161B26] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-indigo-500/20 text-indigo-400">
                <Terminal className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white tracking-wide">Repository Software Health Audit</h3>
                <p className="text-xs text-gray-400 font-mono">Target: {selectedRepo?.owner}/{selectedRepo?.name}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className={`flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono ${
                scanError ? 'bg-red-500/20 text-red-300' : 'bg-indigo-500/20 text-indigo-300'
              }`}>
                <span className={`w-2 h-2 rounded-full ${scanError ? 'bg-red-400' : 'bg-indigo-400 animate-pulse'}`}></span>
                {scanError ? 'Scan Failed' : `${progressPercent}% Complete`}
              </div>
              {scanError && (
                <button
                  onClick={clearScanError}
                  aria-label="Close scan status modal"
                  className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Live Progress Bar */}
          <div className="w-full bg-gray-800 h-1.5 overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-emerald-400"
              initial={{ width: '0%' }}
              animate={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
              transition={{ duration: 0.3 }}
            />
          </div>

          {/* Terminal Body */}
          <div className="p-5 font-mono text-xs text-gray-300 bg-[#0A0E14] h-72 overflow-y-auto space-y-2 border-b border-white/10">
            {statusLogs.map((log, index) => (
              <motion.div
                key={index}
                initial={{ opacity: 0, x: -5 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.2 }}
                className="flex items-start gap-2 text-gray-300 leading-relaxed"
              >
                <span className="text-indigo-400 select-none">&gt;</span>
                <span className={log.includes('Success') || log.includes('Completed') ? 'text-emerald-400 font-semibold' : log.includes('Error') ? 'text-red-400 font-semibold' : ''}>
                  {log}
                </span>
              </motion.div>
            ))}
          </div>

          {/* Error Alert Banner if Scan Failed */}
          {scanError && (
            <div className="px-5 py-3 bg-red-500/10 border-b border-red-500/30 text-red-300 text-xs font-mono flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{scanError}</span>
              </div>
              <button
                onClick={clearScanError}
                className="px-3 py-1 rounded-md bg-red-500/20 hover:bg-red-500/30 text-red-200 font-semibold shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Footer Status Indicators */}
          <div className="px-5 py-3 bg-[#161B26] flex items-center justify-between text-xs text-gray-400 font-mono">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5"><Shield className="w-3.5 h-3.5 text-indigo-400" /> Security AST</span>
              <span className="flex items-center gap-1.5"><Cpu className="w-3.5 h-3.5 text-cyan-400" /> Performance Engine</span>
              <span className="flex items-center gap-1.5"><Sparkles className="w-3.5 h-3.5 text-amber-400" /> LLM Fix Generator</span>
            </div>
            <span>SSE Stream Active</span>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
