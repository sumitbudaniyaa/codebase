import { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  GitBranch, Loader2, AlertCircle, RefreshCw, Trash2,
  FileCode2, Download, ExternalLink, BookOpen, ChevronRight,
  FileText, Hash, Zap, Clock, ShieldCheck, Code2, FileSearch, TestTube2,
} from 'lucide-react';
import type { RepoMetrics } from '../types';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import mermaid from 'mermaid';
import { useRepo, useRepoStatus, useDeleteRepo, useReport, useRegenerateReport } from '../hooks/useRepos';
import StatusBadge from '../components/StatusBadge';
import ChatPanel from '../components/ChatPanel';

mermaid.initialize({
  startOnLoad: false,
  theme: 'dark',
  darkMode: true,
  securityLevel: 'loose',
  logLevel: 5,
  fontFamily: 'ui-monospace, SFMono-Regular, monospace',
  fontSize: 14,
  flowchart: { curve: 'basis', padding: 20 },
  sequence: { actorMargin: 60, noteMargin: 10 },
  er: { diagramPadding: 30 },
  themeVariables: {
    primaryColor: '#1e293b',
    primaryTextColor: '#e2e8f0',
    primaryBorderColor: '#475569',
    lineColor: '#64748b',
    secondaryColor: '#0f172a',
    tertiaryColor: '#1e293b',
    background: '#0f172a',
    mainBkg: '#1e293b',
    nodeBorder: '#475569',
    clusterBkg: '#1e293b',
    titleColor: '#f1f5f9',
    edgeLabelBackground: '#0f172a',
    actorBkg: '#1e293b',
    actorBorder: '#475569',
    actorTextColor: '#e2e8f0',
    actorLineColor: '#64748b',
    signalColor: '#94a3b8',
    signalTextColor: '#e2e8f0',
    labelBoxBkgColor: '#1e293b',
    labelBoxBorderColor: '#475569',
    labelTextColor: '#e2e8f0',
    loopTextColor: '#e2e8f0',
    noteBorderColor: '#475569',
    noteBkgColor: '#1e293b',
    noteTextColor: '#e2e8f0',
  },
});

function sanitizeMermaid(raw: string): string {
  return raw
    .trim()
    // Normalise line endings
    .replace(/\r\n/g, '\n')
    // HTML entities Gemini sometimes injects
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    // Strip markdown bold/italic inside labels
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/_(.+?)_/g, '$1')
    // Remove backtick emphasis Gemini sometimes adds inside labels
    .replace(/`([^`]+)`/g, '$1')
    // Collapse excessive blank lines
    .replace(/\n{3,}/g, '\n\n')
    // Strip any leading prose Gemini adds before the diagram type keyword
    .replace(/^.*?\n(graph |sequenceDiagram|erDiagram|flowchart |classDiagram|stateDiagram|gantt|pie)/s, '$1');
}

function MermaidBlock({ code }: { code: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ref.current) return;
    setFailed(false);
    const clean = sanitizeMermaid(code);
    const id = `mermaid-${Math.random().toString(36).slice(2, 10)}`;

    const scratch = document.createElement('div');
    scratch.style.cssText = 'position:absolute;top:-9999px;left:-9999px;visibility:hidden';
    document.body.appendChild(scratch);

    mermaid.render(id, clean, scratch)
      .then(({ svg }) => {
        if (ref.current) ref.current.innerHTML = svg;
      })
      .catch((err) => { console.warn('[Mermaid] render failed:', err, '\nCode:\n', clean); setFailed(true); })
      .finally(() => { scratch.remove(); });

    return () => { scratch.remove(); };
  }, [code]);

  if (failed) {
    return (
      <pre className="bg-gray-900/60 border border-gray-700/50 rounded-lg p-4 text-xs text-gray-400 overflow-x-auto my-4">
        {code}
      </pre>
    );
  }

  return (
    <div
      ref={ref}
      className="my-6 flex justify-center overflow-x-auto rounded-xl bg-slate-900/60 border border-slate-700/50 p-6 [&_svg]:max-w-full [&_svg]:h-auto"
    />
  );
}

interface Heading {
  level: number;
  text: string;
}

function extractHeadings(markdown: string): Heading[] {
  return markdown
    .split('\n')
    .map(line => {
      const match = line.match(/^(#{1,3}) (.+)/);
      if (!match) return null;
      return { level: match[1].length, text: match[2].trim() };
    })
    .filter((h): h is Heading => h !== null);
}

function extractSection(markdown: string, headingText: string): string {
  const lines = markdown.split('\n');
  const escaped = headingText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const startIdx = lines.findIndex(line => new RegExp(`^#{1,6} ${escaped}$`).test(line));
  if (startIdx === -1) return markdown;

  const levelMatch = lines[startIdx].match(/^(#+)/);
  const level = levelMatch ? levelMatch[1].length : 1;

  let endIdx = lines.length;
  for (let i = startIdx + 1; i < lines.length; i++) {
    const m = lines[i].match(/^(#+) /);
    if (m && m[1].length <= level) { endIdx = i; break; }
  }

  return lines.slice(startIdx, endIdx).join('\n');
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return String(n);
}

function formatElapsed(secs: number): string {
  if (secs < 60) return `${secs}s`;
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

function formatEta(elapsedSecs: number, pct: number): string {
  if (pct < 5 || elapsedSecs < 3) return '';
  const remaining = Math.floor(elapsedSecs * (100 - pct) / pct);
  if (remaining < 10) return '';
  if (remaining < 60) return `~${remaining}s`;
  return `~${Math.ceil(remaining / 60)}min`;
}

function scoreColor(n: number): string {
  if (n >= 75) return 'text-green-400';
  if (n >= 50) return 'text-yellow-400';
  return 'text-red-400';
}

function scoreBg(n: number): string {
  if (n >= 75) return 'bg-green-500/15 border-green-500/20';
  if (n >= 50) return 'bg-yellow-500/15 border-yellow-500/20';
  return 'bg-red-500/15 border-red-500/20';
}

function MetricsPanel({ metrics }: { metrics: RepoMetrics }) {
  const langEntries = Object.entries(metrics.language_breakdown ?? {}).slice(0, 6);
  const totalFiles = langEntries.reduce((s, [, n]) => s + n, 0) || 1;

  const scores = [
    { label: 'Security', value: metrics.security_score, icon: ShieldCheck },
    { label: 'Quality', value: metrics.quality_score, icon: Code2 },
    { label: 'Docs', value: metrics.documentation_score, icon: FileSearch },
    { label: 'Tests', value: metrics.test_coverage_score, icon: TestTube2 },
  ];

  const langColors = [
    'bg-blue-500', 'bg-violet-500', 'bg-emerald-500',
    'bg-orange-500', 'bg-pink-500', 'bg-cyan-500',
  ];

  return (
    <div className="card p-5 mb-8 print:hidden">
      <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-4">Code Analysis</h2>

      {/* Score cards */}
      <div className="grid grid-cols-4 gap-2 mb-5">
        {scores.map(({ label, value, icon: Icon }) => (
          <div key={label} className={`rounded-xl border p-3 text-center ${scoreBg(value)}`}>
            <Icon className={`w-3.5 h-3.5 mx-auto mb-1 ${scoreColor(value)}`} />
            <div className={`text-xl font-bold tabular-nums ${scoreColor(value)}`}>{value}</div>
            <div className="text-[10px] text-gray-500 mt-0.5">{label}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-5 mb-4">
        {/* Language breakdown */}
        <div>
          <p className="text-[10px] font-medium text-gray-600 uppercase tracking-wider mb-2">Languages</p>
          {langEntries.map(([lang, count], i) => {
            const pct = Math.round((count / totalFiles) * 100);
            return (
              <div key={lang} className="flex items-center gap-2 mb-1.5">
                <span className="text-[11px] text-gray-400 w-20 truncate">{lang}</span>
                <div className="flex-1 h-1 bg-gray-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${langColors[i % langColors.length]}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="text-[10px] text-gray-600 w-7 text-right tabular-nums">{pct}%</span>
              </div>
            );
          })}
        </div>

        {/* Risks & Strengths */}
        <div className="grid grid-rows-2 gap-3">
          <div>
            <p className="text-[10px] font-medium text-gray-600 uppercase tracking-wider mb-1.5">Key Risks</p>
            {(metrics.key_risks ?? []).map((r, i) => (
              <p key={i} className="text-[11px] text-red-400/70 flex gap-1.5 mb-1 leading-snug">
                <span className="shrink-0 mt-px">⚠</span>
                <span>{r}</span>
              </p>
            ))}
          </div>
          <div>
            <p className="text-[10px] font-medium text-gray-600 uppercase tracking-wider mb-1.5">Strengths</p>
            {(metrics.strengths ?? []).map((s, i) => (
              <p key={i} className="text-[11px] text-green-400/70 flex gap-1.5 mb-1 leading-snug">
                <span className="shrink-0 mt-px">✓</span>
                <span>{s}</span>
              </p>
            ))}
          </div>
        </div>
      </div>

      {/* Summary */}
      {metrics.summary && (
        <p className="text-[11px] text-gray-500 italic border-t border-gray-900 pt-3 mt-1 leading-relaxed">
          {metrics.summary}
        </p>
      )}

      {/* Bottom stats row */}
      <div className="flex flex-wrap gap-4 mt-3 text-[10px] text-gray-600">
        {metrics.total_lines > 0 && (
          <span>{metrics.total_lines.toLocaleString()} lines of code</span>
        )}
        {metrics.complexity && (
          <span>Complexity: <span className="text-gray-400 capitalize">{metrics.complexity}</span></span>
        )}
        {metrics.maintainability && (
          <span>Maintainability: <span className="text-gray-400 capitalize">{metrics.maintainability}</span></span>
        )}
      </div>
    </div>
  );
}

function downloadMarkdown(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}-documentation.md`;
  a.click();
  URL.revokeObjectURL(url);
}

async function downloadPdf(repoId: string, filename: string): Promise<void> {
  const { useAuthStore } = await import('../store/authStore');
  const token = useAuthStore.getState().token;

  const res = await fetch(`/api/repos/${repoId}/report/pdf`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => res.statusText);
    throw new Error(body || res.statusText);
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}-documentation.pdf`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export default function RepoDetailPage() {
  const { repoId } = useParams<{ repoId: string }>();
  const navigate = useNavigate();
  const contentRef = useRef<HTMLDivElement>(null);
  const [selectedSection, setSelectedSection] = useState<string | null>(null);
  const [isPdfLoading, setIsPdfLoading] = useState(false);

  const { data: repo, isLoading, refetch } = useRepo(repoId);
  const isProcessing = repo?.status === 'indexing' || repo?.status === 'pending';
  const { data: statusData } = useRepoStatus(repoId, isProcessing);

  // Elapsed timer — ticks every second while processing
  const processingStartRef = useRef<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  useEffect(() => {
    if (!isProcessing) { processingStartRef.current = null; setElapsedSec(0); return; }
    if (!processingStartRef.current) processingStartRef.current = Date.now();
    const id = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - processingStartRef.current!) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [isProcessing]);

  const { data: reportData, isLoading: isLoadingReport } = useReport(
    repoId,
    repo?.status === 'indexed',
  );

  const { mutate: deleteRepo, isPending: isDeletingRepo } = useDeleteRepo();
  const { mutate: regenerate, isPending: isRegenerating } = useRegenerateReport();

  useEffect(() => {
    if (statusData?.status === 'indexed' && repo?.status !== 'indexed') refetch();
  }, [statusData]);

  useEffect(() => {
    setSelectedSection(null);
  }, [reportData]);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [selectedSection]);

  const headings = useMemo(
    () => (reportData?.report ? extractHeadings(reportData.report) : []),
    [reportData?.report],
  );

  const displayContent = useMemo(() => {
    if (!reportData?.report) return '';
    if (!selectedSection) return reportData.report;
    return extractSection(reportData.report, selectedSection);
  }, [reportData?.report, selectedSection]);

  const handleDelete = () => {
    if (!confirm(`Delete "${repo?.name}" and its generated report?`)) return;
    deleteRepo(repoId!, { onSuccess: () => navigate('/dashboard') });
  };

  const handleRegenerate = () => {
    if (!confirm('Re-generate the documentation report? This will take a few minutes.')) return;
    regenerate(repoId!, { onSuccess: () => refetch() });
  };

  const handleDownloadPdf = useCallback(async () => {
    if (!repoId || !repo) return;
    setIsPdfLoading(true);
    try {
      await downloadPdf(repoId, repo.name);
    } catch (e: any) {
      alert(`PDF generation failed: ${e?.message ?? e}`);
    } finally {
      setIsPdfLoading(false);
    }
  }, [repoId, repo]);

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="w-5 h-5 text-gray-600 animate-spin" />
      </div>
    );
  }

  if (!repo) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <AlertCircle className="w-8 h-8 text-gray-600 mx-auto mb-3" />
          <p className="text-gray-400">Repository not found</p>
          <button onClick={() => navigate('/dashboard')} className="btn-ghost mt-4">
            Back to dashboard
          </button>
        </div>
      </div>
    );
  }

  const hasReport = repo.status === 'indexed' && !!reportData?.report;

  return (
    <div className="h-full flex overflow-hidden bg-black">

      {/* ── TOC sidebar ── */}
      {hasReport && headings.length > 0 && (
        <aside className="w-56 shrink-0 border-r border-gray-900 flex flex-col overflow-hidden print:hidden">
          <div className="p-3 border-b border-gray-900 shrink-0">
            <button
              onClick={() => setSelectedSection(null)}
              className={`w-full text-left flex items-center gap-2 px-2 py-2 rounded-lg text-xs font-semibold transition-colors ${
                selectedSection === null
                  ? 'bg-gray-800 text-white'
                  : 'text-gray-400 hover:text-white hover:bg-gray-900'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5 shrink-0 text-blue-400" />
              <span className="truncate">{repo.name}</span>
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto py-2">
            <p className="text-[10px] font-medium text-gray-600 uppercase tracking-wider px-4 mb-2">
              Contents
            </p>
            {headings.map((h, i) => {
              const isActive = selectedSection === h.text;
              const indent = (h.level - 1) * 12;
              return (
                <button
                  key={i}
                  onClick={() => setSelectedSection(h.text)}
                  style={{ paddingLeft: `${indent + 12}px` }}
                  className={`w-full text-left flex items-start gap-1.5 pr-3 py-1 text-xs transition-colors group ${
                    isActive
                      ? 'text-white bg-gray-800/60'
                      : 'text-gray-500 hover:text-gray-200 hover:bg-gray-900/60'
                  }`}
                >
                  {h.level === 1 ? (
                    <Hash className={`w-3 h-3 mt-0.5 shrink-0 ${isActive ? 'text-blue-400' : 'text-gray-700 group-hover:text-gray-500'}`} />
                  ) : (
                    <ChevronRight className={`w-3 h-3 mt-0.5 shrink-0 ${isActive ? 'text-blue-400' : 'text-gray-700 group-hover:text-gray-500'}`} />
                  )}
                  <span className="leading-relaxed line-clamp-2">{h.text}</span>
                </button>
              );
            })}
          </nav>
        </aside>
      )}

      {/* ── Main content ── */}
      <div ref={contentRef} className="flex-1 overflow-y-auto overflow-x-hidden flex flex-col min-w-0 w-0">

        {/* Sticky header */}
        <div className="sticky top-0 z-10 bg-black/95 backdrop-blur border-b border-gray-900 shrink-0 print:hidden">
          <div className="px-6 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-gray-900 border border-gray-800 flex items-center justify-center shrink-0">
                <GitBranch className="w-3.5 h-3.5 text-gray-400" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-sm font-semibold text-white truncate">{repo.name}</h1>
                  <StatusBadge status={repo.status} />
                </div>
                {repo.githubUrl && (
                  <a
                    href={repo.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-gray-600 hover:text-gray-300 flex items-center gap-1 transition-colors"
                  >
                    {repo.githubUrl}
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {hasReport && (
                <>
                  <button
                    onClick={() => downloadMarkdown(reportData!.report, repo.name)}
                    className="btn-ghost flex items-center gap-1.5 text-xs px-3 py-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .md
                  </button>
                  <button
                    onClick={handleDownloadPdf}
                    disabled={isPdfLoading}
                    className="btn-ghost flex items-center gap-1.5 text-xs px-3 py-1.5"
                  >
                    {isPdfLoading
                      ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      : <FileText className="w-3.5 h-3.5" />}
                    PDF
                  </button>
                  <button
                    onClick={handleRegenerate}
                    disabled={isRegenerating}
                    className="btn-ghost flex items-center gap-1.5 text-xs px-3 py-1.5"
                  >
                    {isRegenerating
                      ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      : <RefreshCw className="w-3.5 h-3.5" />}
                    Regenerate
                  </button>
                </>
              )}
              <button
                onClick={handleDelete}
                disabled={isDeletingRepo}
                className="btn-danger flex items-center gap-1.5 text-xs px-3 py-1.5"
              >
                {isDeletingRepo
                  ? <Loader2 className="w-3 h-3 animate-spin" />
                  : <Trash2 className="w-3 h-3" />}
                Delete
              </button>
            </div>
          </div>
        </div>

        {/* Content body */}
        <div className="flex-1 w-full min-w-0 px-8 py-8 max-w-4xl mx-auto">

          {/* Meta strip */}
          {repo.status === 'indexed' && (
            <div className="flex flex-wrap items-center gap-4 mb-8 text-xs text-gray-500 print:hidden">
              <span className="flex items-center gap-1.5">
                <FileCode2 className="w-3.5 h-3.5" />
                {repo.fileCount} files documented
              </span>
              {repo.indexedAt && (
                <span className="flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5" />
                  Generated {formatDate(repo.indexedAt)}
                </span>
              )}
              {repo.tokenCount > 0 && (
                <span className="flex items-center gap-1.5" title={`${repo.tokenCount.toLocaleString()} total tokens`}>
                  <Zap className="w-3.5 h-3.5 text-yellow-600" />
                  {formatTokens(repo.tokenCount)} tokens
                </span>
              )}
              {repo.generationTimeMs > 0 && (
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  {(repo.generationTimeMs / 1000).toFixed(0)}s generation
                </span>
              )}
              {selectedSection && (
                <span className="ml-auto text-gray-600">
                  Section: <span className="text-gray-400">{selectedSection}</span>
                </span>
              )}
            </div>
          )}

          {/* Code analysis metrics */}
          {repo.status === 'indexed' && repo.metrics && (
            <MetricsPanel metrics={repo.metrics} />
          )}

          {/* Processing */}
          {isProcessing && (() => {
            const isCloning = repo.status === 'pending';
            const pct = statusData?.clonePercent ?? null;
            const msg = statusData?.statusMessage ?? null;
            const eta = (isCloning && pct !== null && pct > 0) ? formatEta(elapsedSec, pct) : '';
            return (
              <div className="card p-5 mb-8">
                <div className="flex items-start gap-4">
                  <div className="w-9 h-9 rounded-full bg-yellow-500/10 flex items-center justify-center shrink-0 mt-0.5">
                    <Loader2 className="w-4 h-4 text-yellow-400 animate-spin" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-medium text-white">
                        {isCloning ? 'Cloning repository' : 'Generating documentation'}
                      </p>
                      <span className="text-xs text-gray-600 tabular-nums shrink-0">
                        {elapsedSec > 0 ? formatElapsed(elapsedSec) : ''}
                      </span>
                    </div>

                    <p className="text-xs text-gray-500 mt-1 truncate">
                      {msg ?? (isCloning
                        ? 'Downloading source files from GitHub…'
                        : 'Gemini is reading every file and writing comprehensive documentation.'
                      )}
                    </p>

                    {isCloning && pct !== null && pct > 0 && (
                      <div className="mt-3">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[10px] text-gray-600 tabular-nums">{pct}%</span>
                          {eta && <span className="text-[10px] text-gray-600">ETA {eta}</span>}
                        </div>
                        <div className="h-1 bg-gray-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-yellow-400/60 rounded-full transition-all duration-700"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {!isCloning && (
                      <div className="mt-3 h-0.5 bg-gray-800 rounded-full overflow-hidden">
                        <div className="h-full bg-blue-400/50 rounded-full animate-pulse w-full" />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Failed */}
          {repo.status === 'failed' && (
            <div className="card p-5 mb-8 border-red-500/20 bg-red-500/5">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-red-300">Report generation failed</p>
                  <p className="text-xs text-red-400/70 mt-1">{repo.errorMessage || 'Unknown error'}</p>
                  <button
                    onClick={handleRegenerate}
                    disabled={isRegenerating}
                    className="flex items-center gap-1.5 text-xs text-red-400 hover:text-red-300 mt-3 transition-colors"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Retry
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Report loading */}
          {repo.status === 'indexed' && isLoadingReport && (
            <div className="flex items-center justify-center py-24">
              <Loader2 className="w-5 h-5 text-gray-600 animate-spin" />
            </div>
          )}

          {/* Report */}
          {hasReport && (
            <article id="report-content" className="report-doc">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  code({ className, children }) {
                    const lang = /language-(\w+)/.exec(className ?? '')?.[1];
                    if (lang === 'mermaid') {
                      return <MermaidBlock code={String(children).replace(/\n$/, '')} />;
                    }
                    return <code className={className}>{children}</code>;
                  },
                  table({ children }) {
                    return (
                      <div className="table-wrap">
                        <table>{children}</table>
                      </div>
                    );
                  },
                }}
              >
                {displayContent}
              </ReactMarkdown>
            </article>
          )}

          {/* No report yet */}
          {repo.status === 'indexed' && !isLoadingReport && !reportData?.report && (
            <div className="text-center py-24">
              <BookOpen className="w-10 h-10 text-gray-700 mx-auto mb-4" />
              <p className="text-gray-400 text-sm">No report available.</p>
              <button onClick={handleRegenerate} className="btn-primary mt-4">
                Generate Report
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ── Floating chatbot ── */}
      {hasReport && repoId && (
        <ChatPanel repoId={repoId} repoName={repo.name} />
      )}
    </div>
  );
}
