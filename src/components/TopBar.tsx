import React from "react";
import { FileText } from "lucide-react";
import { InterviewConfig, ViewMode } from "../types";

interface TopBarProps {
  activeView: ViewMode;
  config: InterviewConfig;
  currentQuestionNumber: number;
  hasInterviewStarted: boolean;
  isEvaluating: boolean;
  onGoSetup: () => void;
  onGoHistory: () => void;
  onNewInterview: () => void;
  onEndAndScore: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  config,
  currentQuestionNumber,
  isEvaluating,
  onGoSetup,
  onGoHistory,
  onNewInterview,
  onEndAndScore,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0D0B09]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-[1400px] items-center justify-between gap-6 px-6 lg:px-10">
        {/* Brand */}
        <button
          type="button"
          onClick={onGoSetup}
          className="inline-flex items-center gap-3 text-left transition-opacity hover:opacity-85 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span className="synterview-orb-mini h-6 w-6 rounded-full shrink-0" aria-hidden="true" />
          <span className="text-[19px] font-bold tracking-[-0.02em] text-[#F4EEE6]">
            synterview
          </span>
        </button>

        {activeView === "interview" ? (
          <div className="flex items-center gap-3 sm:gap-5 shrink-0">
            <div className="hidden md:flex items-center gap-2 font-mono text-xs text-[#A89C8D] whitespace-nowrap">
              <span>{config.type}</span>
              <span aria-hidden="true">·</span>
              <span>{config.level}</span>
              <span aria-hidden="true">·</span>
              <span>{config.language}</span>
            </div>

            <span className="rounded-full border border-[#C48F52]/70 bg-[#C48F52]/8 px-3.5 py-1.5 font-mono text-xs font-medium tabular-nums text-[#E6BE8A] whitespace-nowrap shrink-0">
              Question {Math.min(currentQuestionNumber, config.totalQuestions)} of{" "}
              {config.totalQuestions}
            </span>

            <button
              type="button"
              onClick={onEndAndScore}
              disabled={isEvaluating}
              className="inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-[#14110E] px-4 py-1.5 text-xs font-medium text-[#F4EEE6] transition-colors hover:border-[#C48F52] hover:text-[#E6BE8A] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" />
              {isEvaluating ? "Scoring..." : "End & score"}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-6 shrink-0">
            <button
              type="button"
              onClick={onGoSetup}
              className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === "setup"
                  ? "text-[#F4EEE6]"
                  : "text-[#A89C8D] hover:text-[#F4EEE6]"
              }`}
            >
              Setup
              {activeView === "setup" && (
                <span className="absolute right-0 -bottom-1 left-0 h-[1.5px] bg-[#E6BE8A]" />
              )}
            </button>
            <button
              type="button"
              onClick={onGoHistory}
              className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === "history" || activeView === "report"
                  ? "text-[#F4EEE6]"
                  : "text-[#A89C8D] hover:text-[#F4EEE6]"
              }`}
            >
              History
              {(activeView === "history" || activeView === "report") && (
                <span className="absolute right-0 -bottom-1 left-0 h-[1.5px] bg-[#E6BE8A]" />
              )}
            </button>
            <button
              type="button"
              onClick={onNewInterview}
              className="rounded-full border border-[#C48F52]/55 bg-[#14110E] px-4 py-1.5 text-xs font-medium text-[#E6BE8A] transition-colors hover:border-[#E6BE8A] hover:bg-[#C48F52]/10 whitespace-nowrap shrink-0 cursor-pointer"
            >
              New Interview
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
