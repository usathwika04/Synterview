import React, { useMemo, useState } from "react";
import { Download, RotateCcw, Search, Trash2 } from "lucide-react";
import { formatTimeMMSS, INTERVIEW_TYPE_OPTIONS } from "../constants";
import { InterviewConfig, InterviewType, SavedSession } from "../types";
import { downloadReportHtml } from "../utils/reportExport";

interface HistoryViewProps {
  sessions: SavedSession[];
  onOpenSession: (session: SavedSession) => void;
  onRetakeInterview: (config: InterviewConfig) => void;
  onDeleteSession: (id: string) => void;
  onStartNew: () => void;
}

function getScoreBadge(score: number): { label: string; className: string } {
  if (score < 45) return { label: "Focus Area", className: "text-[#F07167]" };
  if (score < 72) return { label: "Developing", className: "text-[#E6BE8A]" };
  return { label: "Strong", className: "text-[#7ED9A4]" };
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  sessions,
  onOpenSession,
  onRetakeInterview,
  onDeleteSession,
  onStartNew,
}) => {
  const [query, setQuery] = useState("");
  const [filterType, setFilterType] = useState<"All" | InterviewType>("All");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessions.filter((s) => {
      if (filterType !== "All" && s.config.type !== filterType) return false;
      if (!q) return true;
      return (
        s.config.role.toLowerCase().includes(q) ||
        s.config.type.toLowerCase().includes(q) ||
        s.config.language.toLowerCase().includes(q) ||
        s.config.background.toLowerCase().includes(q)
      );
    });
  }, [sessions, query, filterType]);

  return (
    <main className="mx-auto max-w-[1200px] px-6 py-10 lg:px-10 lg:py-12">
      <div className="flex flex-col justify-between gap-6 pb-8 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-[11px] font-medium tracking-[0.2em] text-[#D5A76E] uppercase">
            Archive
          </p>
          <h1 className="mt-2.5 text-3xl font-bold tracking-[-0.03em] text-[#F4EEE6] md:text-[42px]">
            Interview History
          </h1>
          <p className="mt-2 text-sm text-[#A89C8D]">
            Showing sessions stored locally in this browser.
          </p>
        </div>

        <button
          type="button"
          onClick={onStartNew}
          className="rounded-full bg-[#E6BE8A] px-6 py-2.5 text-xs font-semibold text-[#120E0A] transition-colors hover:bg-[#F0CCA0] whitespace-nowrap cursor-pointer"
        >
          Start new session
        </button>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-2">
          {(["All", ...INTERVIEW_TYPE_OPTIONS.map((o) => o.id)] as const).map((item) => {
            const active = filterType === item;
            return (
              <button
                key={item}
                type="button"
                onClick={() => setFilterType(item)}
                className={`rounded-full border px-4 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? "border-[#C48F52] bg-[#C48F52]/14 text-[#E6BE8A]"
                    : "border-white/[0.12] bg-[#14110E] text-[#A89C8D] hover:text-[#F4EEE6]"
                }`}
              >
                {item}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[#7A7065]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search role, language, or skill..."
            className="w-full rounded-full border border-white/[0.12] bg-[#14110E] py-2 pr-4 pl-9 text-xs text-[#F4EEE6] placeholder:text-[#7A7065] focus:border-[#C48F52] focus:outline-none"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-white/[0.09] bg-[#14110E] px-6 py-16 text-center">
          <p className="text-lg font-semibold text-[#F4EEE6]">
            {sessions.length === 0 ? "No interviews yet" : "No matching interviews"}
          </p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-[#A89C8D]">
            {sessions.length === 0
              ? "Complete your first Synterview session to see your scorecards and full transcripts here."
              : "Try clearing your search or choosing another interview category."}
          </p>
          {sessions.length === 0 && (
            <button
              type="button"
              onClick={onStartNew}
              className="mt-6 rounded-full bg-[#E6BE8A] px-6 py-2.5 text-xs font-semibold text-[#120E0A] transition-colors hover:bg-[#F0CCA0] cursor-pointer"
            >
              Set the room
            </button>
          )}
        </div>
      ) : (
        <div className="mt-7 overflow-x-auto rounded-2xl border border-white/[0.09] bg-[#14110E]">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-white/[0.08] text-xs font-medium text-[#A89C8D]">
                <th className="py-4 pr-4 pl-6 font-medium">Role &amp; Category</th>
                <th className="py-4 px-4 font-medium">Language</th>
                <th className="py-4 px-4 font-medium">Duration</th>
                <th className="py-4 px-4 font-medium">Completed</th>
                <th className="py-4 px-4 font-medium">Score</th>
                <th className="py-4 pr-6 pl-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {filtered.map((session) => {
                const score = session.report?.overallScore ?? null;
                const badge = score !== null ? getScoreBadge(score) : null;
                return (
                  <tr
                    key={session.id}
                    className="transition-colors hover:bg-[#191511]"
                  >
                    <td className="py-4 pr-4 pl-6">
                      <button
                        type="button"
                        onClick={() => onOpenSession(session)}
                        className="text-left group cursor-pointer"
                      >
                        <div className="text-sm font-semibold text-[#F4EEE6] group-hover:text-[#E6BE8A] transition-colors">
                          {session.config.role || `${session.config.type} Interview`}
                        </div>
                        <div className="mt-0.5 text-xs text-[#7A7065]">
                          {session.config.type} · {session.config.level}
                        </div>
                      </button>
                    </td>
                    <td className="py-4 px-4 text-sm text-[#D7CCC0] whitespace-nowrap">
                      {session.config.language}
                    </td>
                    <td className="py-4 px-4 font-mono text-xs tabular-nums text-[#D7CCC0] whitespace-nowrap">
                      {formatTimeMMSS(session.durationSeconds)}
                    </td>
                    <td className="py-4 px-4 text-xs text-[#D7CCC0] whitespace-nowrap">
                      {new Date(session.createdAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </td>
                    <td className="py-4 px-4 text-xs font-semibold tabular-nums whitespace-nowrap">
                      {score !== null && badge ? (
                        <span className={badge.className}>
                          {score}/100 · {badge.label}
                        </span>
                      ) : (
                        <span className="text-[#7A7065]">—</span>
                      )}
                    </td>
                    <td className="py-4 pr-6 pl-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => onOpenSession(session)}
                          className="text-xs font-semibold text-[#E6BE8A] transition-opacity hover:opacity-80 cursor-pointer"
                        >
                          Report
                        </button>
                        {session.report && (
                          <button
                            type="button"
                            onClick={() => downloadReportHtml(session)}
                            aria-label={`Download report for ${session.config.role || session.config.type}`}
                            title="Download report"
                            className="rounded-full p-1 text-[#A89C8D] transition-colors hover:text-[#E6BE8A] cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRetakeInterview(session.config)}
                          aria-label={`Retake ${session.config.role || session.config.type}`}
                          title="Retake interview"
                          className="rounded-full p-1 text-[#A89C8D] transition-colors hover:text-[#E6BE8A] cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSession(session.id)}
                          aria-label={`Delete ${session.config.role || session.config.type}`}
                          title="Delete session"
                          className="rounded-full p-1 text-[#A89C8D] transition-colors hover:text-[#F07167] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
};
