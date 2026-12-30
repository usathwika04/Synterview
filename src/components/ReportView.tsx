import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  Play,
  Printer,
  RotateCcw,
  Square,
} from "lucide-react";
import { formatTimeMMSS } from "../constants";
import { InterviewConfig, InterviewLanguage, SavedSession } from "../types";
import { downloadReportHtml } from "../utils/reportExport";

interface ReportViewProps {
  session: SavedSession;
  onBackToHistory: () => void;
  onRetakeInterview: (config: InterviewConfig) => void;
  onSpeakText: (text: string, language: InterviewLanguage, key: string) => void;
  onStopVoice: () => void;
  isVoiceLoading: boolean;
  isVoicePlaying: boolean;
  playingKey: string | null;
}

interface DimEntry {
  key: "communication" | "domainKnowledge" | "confidence" | "relevance" | "clarity";
  label: string;
  shortLabel: string;
  score: number;
  note: string;
}

function getScoreTone(score: number): string {
  if (score < 45) return "text-[#F07167]";
  if (score < 72) return "text-[#E6BE8A]";
  return "text-[#7ED9A4]";
}

function getPriorityTone(priority: string): string {
  const lower = priority.toLowerCase();
  if (lower.includes("high")) return "text-[#F07167]";
  if (lower.includes("medium")) return "text-[#E6BE8A]";
  return "text-[#7ED9A4]";
}

const CompetencyRadar: React.FC<{ dimensions: DimEntry[] }> = ({ dimensions }) => {
  const size = 290;
  const cx = size / 2;
  const cy = size / 2 + 4;
  const radius = 92;
  const levels = [25, 50, 75, 100];
  const angleStep = (Math.PI * 2) / dimensions.length;

  const getPoint = (index: number, value: number) => {
    const angle = -Math.PI / 2 + index * angleStep;
    const r = (Math.max(0, Math.min(100, value)) / 100) * radius;
    return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
  };

  const dataPoints = dimensions.map((d, i) => getPoint(i, d.score));
  const polygonStr = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  return (
    <div className="flex items-center justify-center py-2">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="w-full max-w-[320px] h-auto"
        role="img"
        aria-label="Competency Profile Radar Chart"
      >
        {/* Concentric pentagon grid */}
        {levels.map((lvl) => {
          const pts = dimensions
            .map((_, i) => {
              const p = getPoint(i, lvl);
              return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
            })
            .join(" ");
          return (
            <polygon
              key={lvl}
              points={pts}
              fill="none"
              stroke="rgba(255,255,255,0.09)"
              strokeWidth="1"
            />
          );
        })}

        {/* Axis lines */}
        {dimensions.map((_, i) => {
          const outer = getPoint(i, 100);
          return (
            <line
              key={i}
              x1={cx}
              y1={cy}
              x2={outer.x}
              y2={outer.y}
              stroke="rgba(255,255,255,0.09)"
              strokeWidth="1"
            />
          );
        })}

        {/* Tick labels along vertical axis */}
        {[0, 25, 50, 75, 100].map((tick) => {
          const y = cy - (tick / 100) * radius;
          return (
            <text
              key={tick}
              x={cx + 5}
              y={y + 3}
              fill="#7A7065"
              fontSize="9"
              fontFamily="IBM Plex Mono, monospace"
            >
              {tick}
            </text>
          );
        })}

        {/* Filled score polygon */}
        <polygon
          points={polygonStr}
          fill="rgba(230, 190, 138, 0.24)"
          stroke="#E6BE8A"
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {/* Vertex dots */}
        {dataPoints.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r="3" fill="#E6BE8A" />
        ))}

        {/* Axis Labels */}
        {dimensions.map((d, i) => {
          const angle = -Math.PI / 2 + i * angleStep;
          const labelR = radius + 24;
          const lx = cx + labelR * Math.cos(angle);
          const ly = cy + labelR * Math.sin(angle);
          const anchor =
            Math.abs(Math.cos(angle)) < 0.2
              ? "middle"
              : Math.cos(angle) > 0
                ? "start"
                : "end";
          return (
            <text
              key={d.key}
              x={lx}
              y={ly + 4}
              textAnchor={anchor}
              fill="#D7CCC0"
              fontSize="10.5"
              fontWeight="500"
              fontFamily="Plus Jakarta Sans, sans-serif"
            >
              {d.shortLabel}
            </text>
          );
        })}
      </svg>
    </div>
  );
};

export const ReportView: React.FC<ReportViewProps> = ({
  session,
  onBackToHistory,
  onRetakeInterview,
  onSpeakText,
  onStopVoice,
  isVoiceLoading,
  isVoicePlaying,
  playingKey,
}) => {
  const [expandedIdx, setExpandedIdx] = useState(0);
  const [showTranscript, setShowTranscript] = useState(true);
  const [downloaded, setDownloaded] = useState(false);
  const report = session.report;

  const handleDownload = () => {
    if (!downloadReportHtml(session)) return;
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 2500);
  };

  const dimensions: DimEntry[] = useMemo(() => {
    if (!report) return [];
    const r = report.rubric;
    const notes = report.dimensionNotes;
    return [
      {
        key: "communication",
        label: "Communication",
        shortLabel: "Communication",
        score: r.communication ?? r.presence ?? report.overallScore,
        note: notes?.communication || "Assessed from spoken clarity and conversational tone.",
      },
      {
        key: "domainKnowledge",
        label: "Domain Knowledge",
        shortLabel: "Domain Knowledge",
        score: r.domainKnowledge ?? r.depth ?? report.overallScore,
        note: notes?.domainKnowledge || "Assessed from accuracy and depth on role fundamentals.",
      },
      {
        key: "confidence",
        label: "Confidence",
        shortLabel: "Confidence",
        score: r.confidence ?? r.presence ?? report.overallScore,
        note: notes?.confidence || "Assessed from poise, steadiness, and conviction.",
      },
      {
        key: "relevance",
        label: "Relevance",
        shortLabel: "Relevance",
        score: r.relevance ?? r.structure ?? report.overallScore,
        note: notes?.relevance || "Assessed from how directly responses addressed each prompt.",
      },
      {
        key: "clarity",
        label: "Clarity",
        shortLabel: "Clarity",
        score: r.clarity ?? r.conciseness ?? report.overallScore,
        note: notes?.clarity || "Assessed from logical structure and concise phrasing.",
      },
    ];
  }, [report]);

  if (!report) {
    return (
      <main className="mx-auto max-w-[900px] px-6 py-20 text-center">
        <h1 className="text-3xl font-bold text-[#F4EEE6]">Interview ended</h1>
        <p className="mt-3 text-sm text-[#A89C8D]">
          No scorecard was generated for this session.
        </p>
        <button
          type="button"
          onClick={() => onRetakeInterview(session.config)}
          className="mt-6 rounded-full bg-[#E6BE8A] px-6 py-2.5 text-sm font-semibold text-[#120E0A] cursor-pointer"
        >
          Retake interview
        </button>
      </main>
    );
  }

  const formattedDate = new Date(session.createdAt).toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const recommendedTopics = report.recommendedTopics || [];

  return (
    <main className="mx-auto max-w-[1200px] px-6 py-8 lg:px-10 lg:py-10">
      {/* Top Breadcrumb + Title + Actions */}
      <button
        type="button"
        onClick={onBackToHistory}
        className="no-print inline-flex items-center gap-1.5 text-xs font-medium text-[#A89C8D] transition-colors hover:text-[#E6BE8A] cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to History
      </button>

      <div className="mt-3 flex flex-col justify-between gap-5 md:flex-row md:items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-[-0.03em] text-[#F4EEE6] md:text-4xl">
            {session.config.role || `${session.config.type} Interview`}
          </h1>
          <p className="mt-1.5 text-xs text-[#A89C8D]">
            {session.config.type} · {session.config.level} · {session.config.language} ·{" "}
            <span className="font-mono tabular-nums">
              {formatTimeMMSS(session.durationSeconds)}
            </span>{" "}
            · {formattedDate}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-2 rounded-full border border-[#C48F52]/65 bg-[#1B1611] px-4 py-2 text-xs font-medium text-[#E6BE8A] transition-colors hover:border-[#E6BE8A] hover:bg-[#241D16] whitespace-nowrap cursor-pointer"
          >
            {downloaded ? (
              <Check className="h-3.5 w-3.5 text-[#7ED9A4]" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {downloaded ? "Downloaded" : "Download report"}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-[#14110E] px-4 py-2 text-xs font-medium text-[#F4EEE6] transition-colors hover:border-[#C48F52] hover:text-[#E6BE8A] whitespace-nowrap cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Print report
          </button>
          <button
            type="button"
            onClick={() => onRetakeInterview(session.config)}
            className="inline-flex items-center gap-2 rounded-full bg-[#E6BE8A] px-5 py-2 text-xs font-semibold text-[#120E0A] transition-colors hover:bg-[#F0CCA0] whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retake interview
          </button>
        </div>
      </div>

      {/* Hero Overall Performance Card */}
      <section className="mt-7 rounded-2xl border border-white/[0.09] bg-[#14110E] p-6 sm:p-8">
        <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
          <div className="md:col-span-3 md:border-r md:border-white/[0.08] md:pr-6">
            <span className="block font-mono text-[10px] font-medium tracking-[0.18em] text-[#D5A76E] uppercase">
              Overall Performance
            </span>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-5xl font-bold tabular-nums tracking-[-0.04em] text-[#F4EEE6]">
                {report.overallScore}
              </span>
              <span className="font-mono text-base text-[#7A7065]">/100</span>
            </div>
            <div className={`mt-1.5 text-xs font-semibold ${getScoreTone(report.overallScore)}`}>
              {report.verdict}
            </div>
          </div>

          <div className="md:col-span-9 md:pl-2">
            <span className="block font-mono text-[10px] font-medium tracking-[0.18em] text-[#A89C8D] uppercase">
              Executive Summary
            </span>
            <p className="mt-2 text-[15px] leading-[1.65] text-[#E9DFD2]">
              {report.executiveSummary}
            </p>
          </div>
        </div>
      </section>

      {/* 2-Column Analytics: Competency Profile Radar + Dimension Breakdown Bar Chart */}
      <section className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-white/[0.09] bg-[#14110E] p-6 lg:col-span-5">
          <h2 className="text-base font-semibold text-[#F4EEE6]">Competency Profile</h2>
          <p className="mt-0.5 text-xs text-[#7A7065]">
            Balance across core interview dimensions
          </p>
          <div className="mt-4">
            <CompetencyRadar dimensions={dimensions} />
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.09] bg-[#14110E] p-6 lg:col-span-7">
          <h2 className="text-base font-semibold text-[#F4EEE6]">Dimension Breakdown</h2>
          <p className="mt-0.5 text-xs text-[#7A7065]">
            Detailed evidence-based scores (0–100)
          </p>

          {/* Horizontal Bar Chart with 0..100 grid */}
          <div className="mt-6 space-y-4">
            {dimensions.map((d) => {
              const widthPct = Math.max(0, Math.min(100, d.score));
              return (
                <div key={d.key} className="grid grid-cols-12 items-center gap-3">
                  <span className="col-span-4 sm:col-span-3 text-right text-xs text-[#D7CCC0] leading-tight">
                    {d.label}
                  </span>
                  <div className="col-span-8 sm:col-span-9 relative h-5 flex items-center">
                    <div className="absolute inset-0 flex justify-between pointer-events-none">
                      {[0, 25, 50, 75, 100].map((tick) => (
                        <span
                          key={tick}
                          className="h-full border-r border-dashed border-white/[0.06]"
                        />
                      ))}
                    </div>
                    <div
                      className="print-bar-fill relative z-10 h-4 rounded-r-[4px] bg-[#E6BE8A] transition-all duration-500"
                      style={{ width: `${Math.max(widthPct > 0 ? 2 : 0, widthPct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {/* X-axis tick numbers */}
            <div className="grid grid-cols-12 gap-3 pt-1">
              <span className="col-span-4 sm:col-span-3" />
              <div className="col-span-8 sm:col-span-9 flex justify-between font-mono text-[10px] tabular-nums text-[#7A7065]">
                <span>0</span>
                <span>25</span>
                <span>50</span>
                <span>75</span>
                <span>100</span>
              </div>
            </div>
          </div>

          {/* Evidence Notes List */}
          <div className="mt-6 space-y-2.5 border-t border-white/[0.08] pt-5">
            {dimensions.map((d) => (
              <div
                key={d.key}
                className="flex flex-col justify-between gap-1 text-xs sm:flex-row sm:items-baseline sm:gap-4"
              >
                <span className="font-semibold text-[#F4EEE6] shrink-0">{d.label}</span>
                <span className="text-[#A89C8D] sm:text-right">{d.note}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Key Strengths & Areas Requiring Improvement */}
      <section className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.09] bg-[#14110E] p-6">
          <h2 className="text-base font-semibold text-[#F4EEE6]">Key Strengths</h2>
          <div className="mt-4 divide-y divide-white/[0.06]">
            {(report.strengths?.length ? report.strengths : ["None demonstrated in this session."]).map(
              (item, idx) => (
                <div key={idx} className="flex items-start gap-3 py-3 text-sm text-[#E9DFD2]">
                  <span className="font-mono text-xs font-medium tabular-nums text-[#7ED9A4] pt-0.5 shrink-0">
                    {String(idx + 1).padStart(2, "0")}.
                  </span>
                  <span>{item}</span>
                </div>
              ),
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.09] bg-[#14110E] p-6">
          <h2 className="text-base font-semibold text-[#F4EEE6]">
            Areas Requiring Improvement
          </h2>
          <div className="mt-4 divide-y divide-white/[0.06]">
            {(report.improvements?.length ? report.improvements : ["Continue practicing concise, structured answers."]).map(
              (item, idx) => (
                <div key={idx} className="flex items-start gap-3 py-3 text-sm text-[#E9DFD2]">
                  <span className="font-mono text-xs font-medium tabular-nums text-[#E6BE8A] pt-0.5 shrink-0">
                    {String(idx + 1).padStart(2, "0")}.
                  </span>
                  <span>{item}</span>
                </div>
              ),
            )}
          </div>
        </div>
      </section>

      {/* Question-by-Question Feedback */}
      <section className="mt-6 rounded-2xl border border-white/[0.09] bg-[#14110E] p-6 sm:p-7">
        <h2 className="text-base font-semibold text-[#F4EEE6]">Question-by-Question Feedback</h2>
        <p className="mt-0.5 text-xs text-[#7A7065]">
          Review individual answers, targeted critiques, and concrete suggestions for improvement.
        </p>

        <div className="mt-5 divide-y divide-white/[0.08]">
          {session.transcript.map((entry, idx) => {
            const review = report.questionReviews.find((r) => r.questionIndex === idx);
            const open = expandedIdx === idx;
            const speakKey = `review-${idx}`;
            const isSpeakingThis = isVoicePlaying && playingKey === speakKey;
            const isLoadingThis = isVoiceLoading && playingKey === speakKey;
            return (
              <div key={entry.id} className="py-4">
                <button
                  type="button"
                  onClick={() => setExpandedIdx(open ? -1 : idx)}
                  className="flex w-full items-start justify-between gap-4 text-left transition-colors hover:text-[#E6BE8A] cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-[#A89C8D]">
                      Question {entry.questionNumber} · {entry.focusArea}
                    </div>
                    <div className="mt-1 text-sm font-semibold text-[#F4EEE6]">
                      {entry.question}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 pt-1">
                    {review && (
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${getScoreTone(review.score)}`}
                      >
                        {review.score}/100
                      </span>
                    )}
                    {open ? (
                      <ChevronUp className="h-4 w-4 text-[#A89C8D]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#A89C8D]" />
                    )}
                  </div>
                </button>

                {open && (
                  <div className="print-accordion-body mt-4 space-y-4 rounded-xl border border-white/[0.07] bg-[#191511] p-5">
                    <div>
                      <div className="text-[11px] font-medium text-[#7A7065]">Your Response</div>
                      <p className="mt-1 text-sm leading-relaxed text-[#E9DFD2]">
                        {entry.skipped ? (
                          <span className="italic text-[#7A7065]">Skipped</span>
                        ) : (
                          entry.answer
                        )}
                      </p>
                    </div>
                    {review?.critique && (
                      <div>
                        <div className="text-[11px] font-medium text-[#7A7065]">
                          Evaluator Feedback
                        </div>
                        <p className="mt-1 text-sm leading-relaxed text-[#D7CCC0]">
                          {review.critique}
                        </p>
                      </div>
                    )}
                    {review?.improvedAnswer && (
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-[#D5A76E]">
                            Suggested Improvement
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              isSpeakingThis
                                ? onStopVoice()
                                : onSpeakText(
                                    review.improvedAnswer,
                                    session.config.language,
                                    speakKey,
                                  )
                            }
                            disabled={isVoiceLoading && !isLoadingThis}
                            className="no-print inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] px-3 py-1 text-[11px] font-medium text-[#F4EEE6] transition-colors hover:border-[#C48F52] hover:text-[#E6BE8A] cursor-pointer"
                          >
                            {isLoadingThis ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : isSpeakingThis ? (
                              <Square className="h-2.5 w-2.5 fill-current" />
                            ) : (
                              <Play className="h-2.5 w-2.5 fill-current" />
                            )}
                            {isSpeakingThis ? "Stop" : "Hear voice"}
                          </button>
                        </div>
                        <p className="mt-1 text-sm leading-relaxed text-[#F4EEE6]">
                          {review.improvedAnswer}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Recommended Topics to Practice */}
      {recommendedTopics.length > 0 && (
        <section className="mt-6 rounded-2xl border border-white/[0.09] bg-[#14110E] p-6 sm:p-7">
          <h2 className="text-base font-semibold text-[#F4EEE6]">
            Recommended Topics to Practice
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-[#7A7065]">
                  <th className="py-3 pr-4 font-medium">Topic</th>
                  <th className="py-3 px-4 font-medium">Priority</th>
                  <th className="py-3 pl-4 font-medium">Focus Rationale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {recommendedTopics.map((item, idx) => (
                  <tr key={idx}>
                    <td className="py-3.5 pr-4 text-sm font-semibold text-[#F4EEE6] whitespace-nowrap">
                      {item.topic}
                    </td>
                    <td
                      className={`py-3.5 px-4 text-xs font-semibold whitespace-nowrap ${getPriorityTone(item.priority)}`}
                    >
                      {item.priority}
                    </td>
                    <td className="py-3.5 pl-4 text-sm text-[#A89C8D]">{item.rationale}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Full Interview Transcript */}
      <section className="mt-6 rounded-2xl border border-white/[0.09] bg-[#14110E] p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#F4EEE6]">Full Interview Transcript</h2>
            <p className="mt-0.5 text-xs text-[#7A7065]">
              Review every spoken exchange from this session.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowTranscript((v) => !v)}
            className="no-print rounded-full border border-[#C48F52]/55 px-4 py-1.5 text-xs font-medium text-[#E6BE8A] transition-colors hover:bg-[#C48F52]/12 cursor-pointer"
          >
            {showTranscript ? "Hide transcript" : "Show transcript"}
          </button>
        </div>

        {showTranscript && (
          <div className="mt-5 space-y-3">
            {session.transcript.map((entry) => (
              <React.Fragment key={entry.id}>
                <div className="rounded-xl border border-white/[0.07] bg-[#191511] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-[#D5A76E]">
                      Synterview · Interviewer
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#7A7065]">
                      {formatTimeMMSS(entry.askedAtSeconds)}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-[#F4EEE6]">
                    {entry.question}
                  </p>
                </div>

                {(entry.answer || entry.skipped) && (
                  <div className="rounded-xl border border-[#C48F52]/20 bg-[#1C1712] p-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-[#E6BE8A]">
                        {session.config.candidateName.trim() || "You"} · Candidate
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[#7A7065]">
                        {formatTimeMMSS(entry.answeredAtSeconds ?? entry.askedAtSeconds)}
                      </span>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-[#E9DFD2]">
                      {entry.skipped ? (
                        <span className="italic text-[#7A7065]">Skipped</span>
                      ) : (
                        entry.answer
                      )}
                    </p>
                  </div>
                )}
              </React.Fragment>
            ))}
          </div>
        )}
      </section>
    </main>
  );
};
