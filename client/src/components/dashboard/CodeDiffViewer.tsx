import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Copy,
  Check,
  Sparkles,
  Code2,
  Play,
  CheckCircle2,
  TrendingUp,
  GitPullRequest,
  TestTube,
  FileText,
  Loader2,
  ExternalLink,
  AlertCircle,
  ShieldAlert
} from 'lucide-react';
import type { Issue } from '../../types';
import { scanService } from '../../services/api';
import { useScan } from '../../context/ScanContext';
import { UnitTestModal } from './UnitTestModal';

interface CodeDiffViewerProps {
  issue: Issue | null;
  onClose: () => void;
}

interface DiffLineRowProps {
  line: string;
  lineNumber: number;
  variant: 'removed' | 'added';
}

const DiffLineRow: React.FC<DiffLineRowProps> = ({ line, lineNumber, variant }) => {
  const isRemoved = variant === 'removed';
  return (
    <div
      className={`flex items-stretch font-mono text-xs leading-6 transition-colors border-l-2 ${
        isRemoved
          ? 'bg-red-500/[0.08] hover:bg-red-500/[0.14] border-red-500/70 text-red-200'
          : 'bg-emerald-500/[0.08] hover:bg-emerald-500/[0.14] border-emerald-500/70 text-emerald-200'
      }`}
    >
      <span className="w-10 shrink-0 text-right pr-2.5 text-[11px] text-zinc-500 select-none border-r border-white/[0.06] py-0.5">
        {lineNumber}
      </span>
      <span
        className={`w-7 shrink-0 text-center font-bold select-none py-0.5 ${
          isRemoved ? 'text-red-400' : 'text-emerald-400'
        }`}
      >
        {isRemoved ? '-' : '+'}
      </span>
      <span className="flex-1 whitespace-pre pr-4 py-0.5 overflow-x-auto">{line || ' '}</span>
    </div>
  );
};

export const CodeDiffViewer: React.FC<CodeDiffViewerProps> = ({ issue, onClose }) => {
  const { currentScan, loadScanDetails, updateLocalScan } = useScan();
  const [activeTab, setActiveTab] = useState<'diff' | 'fullFile'>('diff');
  const [copied, setCopied] = useState(false);
  const [applying, setApplying] = useState(false);
  const [creatingPR, setCreatingPR] = useState(false);
  const [prCreatedUrl, setPrCreatedUrl] = useState<string | null>(null);
  const [prError, setPrError] = useState<string | null>(null);
  const [generatingTest, setGeneratingTest] = useState(false);
  const [testData, setTestData] = useState<{ testCode: string; fileName: string; filePath: string } | null>(null);
  const [isTestModalOpen, setIsTestModalOpen] = useState(false);
  const [fixSuccess, setFixSuccess] = useState<{ scoreGain: number } | null>(null);

  // Full file state
  const [fullFileContent, setFullFileContent] = useState<string | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [diffMode, setDiffMode] = useState<'split' | 'unified'>('split');

  useEffect(() => {
    setActiveTab('diff');
    setFullFileContent(null);
    setDiffMode('split');
    setFixSuccess(null);
    setPrCreatedUrl(null);
    setPrError(null);
  }, [issue?.id]);

  useEffect(() => {
    if (activeTab === 'fullFile' && !fullFileContent && currentScan && issue) {
      setLoadingFile(true);
      scanService
        .getFileContent(currentScan.id, issue.filePath)
        .then((res) => {
          setFullFileContent(res.content);
        })
        .catch(() => {
          setFullFileContent(`// Unable to fetch source code for ${issue.filePath}`);
        })
        .finally(() => {
          setLoadingFile(false);
        });
    }
  }, [activeTab, fullFileContent, currentScan, issue]);

  const handleCopy = () => {
    const textToCopy = activeTab === 'fullFile' && fullFileContent ? fullFileContent : issue?.afterSnippet;
    if (textToCopy) {
      navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleApplyFix = async () => {
    if (!currentScan || !issue) return;
    setApplying(true);
    try {
      const res = await scanService.applyFix(currentScan.id, issue.id, currentScan);
      setFixSuccess({ scoreGain: res.scoreGain });
      if (res.updatedScan) {
        updateLocalScan(res.updatedScan);
      } else {
        await loadScanDetails(currentScan.id);
      }
    } catch (err: any) {
      console.error('Failed to apply fix:', err);
    } finally {
      setApplying(false);
    }
  };

  const handleCreatePR = async () => {
    if (!currentScan || !issue) return;
    setCreatingPR(true);
    setPrError(null);
    try {
      const res = await scanService.createFixPR(currentScan.id, issue.id, issue);
      setPrCreatedUrl(res.prUrl);
      if (currentScan.id.startsWith('vscan_')) {
        updateLocalScan({
          ...currentScan,
          issues: (currentScan.issues || []).map(i =>
            i.id === issue.id ? { ...i, isResolved: true } : i
          )
        });
      } else {
        await loadScanDetails(currentScan.id);
      }
    } catch (err: any) {
      console.error('Failed to create PR:', err);
      setPrError(err.response?.data?.error || err.message || 'Failed to create PR');
    } finally {
      setCreatingPR(false);
    }
  };

  const handleGenerateTest = async () => {
    if (!issue) return;
    setGeneratingTest(true);
    try {
      const data = await scanService.generateUnitTest(issue.id, issue);
      setTestData(data);
      setIsTestModalOpen(true);
    } catch (err: any) {
      console.error('Failed to generate unit test:', err);
    } finally {
      setGeneratingTest(false);
    }
  };

  const formatDisplayFilePath = (rawPath?: string): string => {
    if (!rawPath) return 'package.json';
    const clean = rawPath.replace(/\\/g, '/').replace(/\/$/, '');
    if (!clean || clean === 'src' || clean === '.' || clean === './') {
      return 'package.json';
    }
    return clean;
  };

  const getSeverityBadgeStyle = (severity?: string) => {
    if (severity === 'CRITICAL') {
      return 'bg-red-500/15 text-red-300 border-red-500/30';
    }
    if (severity === 'IMPORTANT') {
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    }
    return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
  };

  const beforeLines = issue?.beforeSnippet ? issue.beforeSnippet.split('\n') : [];
  const afterLines = issue?.afterSnippet ? issue.afterSnippet.split('\n') : [];
  const startLine = issue?.lineNumber || 1;
  const displayPath = formatDisplayFilePath(issue?.filePath);

  return (
    <AnimatePresence>
      {issue && (
        <motion.div
          key="diff-viewer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/75 backdrop-blur-md"
        >
          <motion.div
            key="diff-viewer-modal"
            initial={{ opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 12 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl bg-[#0C0F16] border border-white/[0.1] rounded-2xl shadow-[0_28px_80px_-15px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col max-h-[90vh]"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-white/[0.08] bg-[#111520] flex items-start justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 font-semibold tracking-wide">
                    {issue.category || 'ANALYSIS'}
                  </span>
                  {issue.severity && (
                    <span
                      className={`text-[11px] font-mono px-2 py-0.5 rounded-md border font-semibold ${getSeverityBadgeStyle(
                        issue.severity
                      )}`}
                    >
                      {issue.severity}
                    </span>
                  )}
                  <span className="text-xs font-mono text-zinc-400 bg-white/[0.04] border border-white/[0.07] px-2 py-0.5 rounded-md truncate max-w-xs sm:max-w-md">
                    {displayPath}:{startLine}
                  </span>
                  {issue.isResolved && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                      <CheckCircle2 className="w-3 h-3" /> Resolved
                    </span>
                  )}
                </div>
                <h3 className="text-base sm:text-lg font-semibold text-white tracking-tight truncate">
                  {issue.title || 'Code Improvement'}
                </h3>
              </div>

              <button
                onClick={onClose}
                aria-label="Close modal"
                className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.07] transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sub-header Toolbar */}
            <div className="px-6 py-2.5 bg-[#0F131D] border-b border-white/[0.08] flex items-center justify-between flex-wrap gap-3">
              {/* View Tabs */}
              <div className="flex items-center gap-1 bg-black/30 p-1 rounded-xl border border-white/[0.06]">
                <button
                  onClick={() => setActiveTab('diff')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-semibold flex items-center gap-2 transition ${
                    activeTab === 'diff'
                      ? 'bg-[#1B2232] text-white shadow-sm border border-white/[0.08]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Repair Patch Diff</span>
                </button>

                <button
                  onClick={() => setActiveTab('fullFile')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-semibold flex items-center gap-2 transition ${
                    activeTab === 'fullFile'
                      ? 'bg-[#1B2232] text-white shadow-sm border border-white/[0.08]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Full Source File</span>
                </button>
              </div>

              {/* Right Controls */}
              <div className="flex items-center gap-2.5">
                {activeTab === 'diff' && (
                  <div className="flex items-center bg-black/30 border border-white/[0.08] rounded-lg p-0.5 text-xs font-mono">
                    <button
                      onClick={() => setDiffMode('split')}
                      className={`px-2.5 py-1 rounded-md transition ${
                        diffMode === 'split'
                          ? 'bg-indigo-600 text-white font-semibold'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Split
                    </button>
                    <button
                      onClick={() => setDiffMode('unified')}
                      className={`px-2.5 py-1 rounded-md transition ${
                        diffMode === 'unified'
                          ? 'bg-indigo-600 text-white font-semibold'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Unified
                    </button>
                  </div>
                )}

                <button
                  onClick={handleCopy}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.05] border border-white/[0.09] text-xs font-mono text-zinc-200 hover:bg-white/[0.1] hover:text-white transition"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-zinc-400" />
                  )}
                  <span>{copied ? 'Copied' : activeTab === 'fullFile' ? 'Copy File' : 'Copy Fix'}</span>
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="p-6 overflow-y-auto space-y-5 flex-1 bg-[#090C12]">
              {/* Compact Status Notifications */}
              {(fixSuccess || prCreatedUrl || prError) && (
                <div className="space-y-2.5">
                  {fixSuccess && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="px-4 py-2.5 rounded-xl bg-emerald-500/[0.08] border border-emerald-500/25 text-emerald-300 font-mono text-xs flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>AI repair patch applied and issue marked resolved.</span>
                      </div>
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-200 bg-emerald-500/20 px-2.5 py-0.5 rounded-md shrink-0">
                        <TrendingUp className="w-3.5 h-3.5" />+{fixSuccess.scoreGain} pts
                      </span>
                    </motion.div>
                  )}

                  {prCreatedUrl && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="px-4 py-2.5 rounded-xl bg-indigo-500/[0.08] border border-indigo-500/25 text-indigo-200 font-mono text-xs flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2">
                        <GitPullRequest className="w-4 h-4 text-indigo-400 shrink-0" />
                        <span>GitHub Pull Request created successfully.</span>
                      </div>
                      <a
                        href={prCreatedUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition inline-flex items-center gap-1.5 shrink-0"
                      >
                        <span>View PR</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </motion.div>
                  )}

                  {prError && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="px-4 py-2.5 rounded-xl bg-red-500/[0.08] border border-red-500/25 text-red-300 font-mono text-xs flex items-center gap-2"
                    >
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                      <span>{prError}</span>
                    </motion.div>
                  )}
                </div>
              )}

              {/* AI Architect Analysis & Action Toolbar */}
              <div className="p-4 sm:p-5 rounded-xl border border-white/[0.08] bg-[#10141E] space-y-3.5">
                <div className="flex items-center justify-between flex-wrap gap-3 pb-3 border-b border-white/[0.06]">
                  <div className="flex items-center gap-2 text-zinc-200 text-xs font-mono font-semibold uppercase tracking-wider">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                    <span>AI Architect Analysis</span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      onClick={handleGenerateTest}
                      disabled={generatingTest}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-medium bg-white/[0.04] hover:bg-white/[0.09] text-zinc-200 border border-white/[0.1] transition disabled:opacity-60"
                    >
                      <TestTube className={`w-3.5 h-3.5 text-emerald-400 ${generatingTest ? 'animate-spin' : ''}`} />
                      <span>{generatingTest ? 'Generating...' : 'AI Unit Test'}</span>
                    </button>

                    <button
                      onClick={handleCreatePR}
                      disabled={creatingPR}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-medium bg-white/[0.04] hover:bg-white/[0.09] text-zinc-200 border border-white/[0.1] transition disabled:opacity-60"
                    >
                      <GitPullRequest className={`w-3.5 h-3.5 text-indigo-400 ${creatingPR ? 'animate-spin' : ''}`} />
                      <span>{creatingPR ? 'Creating PR...' : 'Create GitHub PR'}</span>
                    </button>

                    {!issue.isResolved ? (
                      <button
                        onClick={handleApplyFix}
                        disabled={applying}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-mono font-semibold text-white bg-indigo-600 hover:bg-indigo-500 transition active:scale-[0.98] disabled:opacity-60"
                      >
                        <Play className={`w-3 h-3 fill-current ${applying ? 'animate-spin' : ''}`} />
                        <span>{applying ? 'Applying...' : 'Apply AI Repair'}</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-mono font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Resolved
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-[13px] text-zinc-300 leading-relaxed font-sans">
                  {issue.aiExplanation || 'No AI explanation available.'}
                </p>

                {issue.impact && (
                  <div className="px-3 py-2 rounded-lg bg-emerald-500/[0.06] border border-emerald-500/20 text-xs text-emerald-300 font-mono flex items-center gap-2">
                    <ShieldAlert className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>
                      <strong className="text-emerald-200">Impact:</strong> {issue.impact}
                    </span>
                  </div>
                )}
              </div>

              {/* Diff View vs Full File View */}
              {activeTab === 'diff' ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h4 className="text-xs font-mono uppercase tracking-wider text-zinc-400 font-semibold flex items-center gap-2">
                      <Code2 className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Code Fix Diff</span>
                    </h4>

                    <div className="text-[11px] font-mono flex items-center gap-4 text-zinc-400">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-red-400 inline-block" />
                        Original (-{beforeLines.length})
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
                        Proposed (+{afterLines.length})
                      </span>
                    </div>
                  </div>

                  {diffMode === 'split' ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Current Code Context */}
                      <div className="rounded-xl border border-white/[0.09] bg-[#0B0E14] overflow-hidden flex flex-col">
                        <div className="px-4 py-2.5 bg-[#121622] border-b border-white/[0.07] text-xs font-mono flex items-center justify-between">
                          <span className="text-red-300 font-semibold flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                            Current Code
                          </span>
                          <span className="text-[11px] text-zinc-500">Line {startLine}</span>
                        </div>
                        <div className="py-2 overflow-x-auto min-h-[160px] bg-[#0B0E14]">
                          {beforeLines.length > 0 ? (
                            beforeLines.map((line, idx) => (
                              <DiffLineRow
                                key={idx}
                                line={line}
                                lineNumber={startLine + idx}
                                variant="removed"
                              />
                            ))
                          ) : (
                            <div className="text-zinc-500 italic text-xs font-mono p-4">
                              // No code snippet available
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Proposed AI Repair */}
                      <div className="rounded-xl border border-white/[0.09] bg-[#0B0E14] overflow-hidden flex flex-col">
                        <div className="px-4 py-2.5 bg-[#121622] border-b border-white/[0.07] text-xs font-mono flex items-center justify-between">
                          <span className="text-emerald-300 font-semibold flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            Proposed AI Repair
                          </span>
                          <span className="text-[11px] text-zinc-500">Production Ready</span>
                        </div>
                        <div className="py-2 overflow-x-auto min-h-[160px] bg-[#0B0E14]">
                          {afterLines.length > 0 ? (
                            afterLines.map((line, idx) => (
                              <DiffLineRow
                                key={idx}
                                line={line}
                                lineNumber={startLine + idx}
                                variant="added"
                              />
                            ))
                          ) : (
                            <div className="text-zinc-500 italic text-xs font-mono p-4">
                              // Proposed AI fix code snippet
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Unified Git Diff View */
                    <div className="rounded-xl border border-white/[0.09] bg-[#0B0E14] overflow-hidden font-mono text-xs">
                      <div className="px-4 py-2.5 bg-[#121622] border-b border-white/[0.07] text-zinc-300 text-xs font-semibold flex items-center justify-between">
                        <span>{displayPath}</span>
                        <span className="text-[11px] text-zinc-500">
                          @@ -{startLine},{beforeLines.length || 1} +{startLine},{afterLines.length || 1} @@
                        </span>
                      </div>

                      <div className="py-2 overflow-x-auto">
                        {beforeLines.map((line, idx) => (
                          <DiffLineRow
                            key={`rem-${idx}`}
                            line={line}
                            lineNumber={startLine + idx}
                            variant="removed"
                          />
                        ))}
                        {afterLines.map((line, idx) => (
                          <DiffLineRow
                            key={`add-${idx}`}
                            line={line}
                            lineNumber={startLine + idx}
                            variant="added"
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Entire Source File Code Viewer */
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
                    <span className="flex items-center gap-2">
                      <FileText className="w-3.5 h-3.5 text-zinc-400" />
                      <span>
                        Source File: <strong className="text-white">{displayPath}</strong>
                      </span>
                    </span>
                    {issue.lineNumber && (
                      <span className="text-red-300 bg-red-500/10 px-2.5 py-0.5 rounded-md border border-red-500/25 font-semibold">
                        Line {issue.lineNumber}
                      </span>
                    )}
                  </div>

                  <div className="rounded-xl border border-white/[0.09] bg-[#0B0E14] overflow-hidden font-mono text-xs max-h-[480px] overflow-y-auto">
                    {loadingFile ? (
                      <div className="p-12 text-center text-zinc-400 flex flex-col items-center justify-center gap-2">
                        <Loader2 className="w-5 h-5 text-indigo-400 animate-spin" />
                        <span>Fetching source code from repository...</span>
                      </div>
                    ) : fullFileContent ? (
                      <div className="py-2">
                        {fullFileContent.split('\n').map((line, idx) => {
                          const currentLineNum = idx + 1;
                          const isHighlighted = Boolean(issue.lineNumber && currentLineNum === issue.lineNumber);

                          return (
                            <div
                              key={idx}
                              className={`flex items-stretch font-mono leading-6 transition-colors ${
                                isHighlighted
                                  ? 'bg-red-500/[0.15] border-l-2 border-red-500 text-red-100 font-semibold'
                                  : 'hover:bg-white/[0.03] text-zinc-300'
                              }`}
                            >
                              <span className="w-12 shrink-0 text-right pr-3 text-zinc-600 select-none text-[11px] border-r border-white/[0.05] py-0.5">
                                {currentLineNum}
                              </span>
                              <pre className="flex-1 overflow-x-auto whitespace-pre font-mono text-xs px-3 py-0.5">
                                {line || ' '}
                              </pre>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-8 text-center text-zinc-500">
                        Unable to load full file code preview.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 bg-[#111520] border-t border-white/[0.08] flex items-center justify-between text-xs text-zinc-400 font-mono">
              <div className="flex items-center gap-3">
                <span className="px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.07] text-zinc-300">
                  Rule: {issue.ruleId || 'N/A'}
                </span>
                <span className="hidden sm:inline text-zinc-500">
                  {displayPath}:{startLine}
                </span>
              </div>
              <button
                onClick={onClose}
                className="px-4 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white font-semibold transition"
              >
                Done Reviewing
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}

      {/* AI Unit Test Generator Modal */}
      <UnitTestModal
        isOpen={isTestModalOpen}
        onClose={() => setIsTestModalOpen(false)}
        testData={testData}
      />
    </AnimatePresence>
  );
};
