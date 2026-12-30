import React from "react";
import { ArrowRight, Loader2, Mic, Square, Type, Volume2 } from "lucide-react";
import {
  EXPERIENCE_LEVELS,
  INTERVIEW_TYPE_OPTIONS,
  LANGUAGE_OPTIONS,
} from "../constants";
import { InterviewConfig } from "../types";

interface SetupViewProps {
  config: InterviewConfig;
  onChangeConfig: (next: InterviewConfig) => void;
  onEnterRoom: () => void;
  onPreviewVoice: () => void;
  onStopVoice: () => void;
  isVoiceLoading: boolean;
  isVoicePlaying: boolean;
  voiceError: string | null;
}

export const SetupView: React.FC<SetupViewProps> = ({
  config,
  onChangeConfig,
  onEnterRoom,
  onPreviewVoice,
  onStopVoice,
  isVoiceLoading,
  isVoicePlaying,
  voiceError,
}) => {
  return (
    <main className="mx-auto max-w-[1220px] px-6 py-12 lg:px-10 lg:py-16">
      <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:gap-16">
        {/* Left Column: Set the room */}
        <section className="lg:col-span-5 lg:sticky lg:top-28">
          <p className="font-mono text-[11px] font-medium tracking-[0.2em] text-[#D5A76E] uppercase">
            Interview Setup
          </p>
          <h1 className="mt-4 text-[clamp(2.6rem,4.4vw,3.75rem)] leading-[1.03] font-bold tracking-[-0.035em] text-[#F4EEE6]">
            Set the room.
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-[1.65] text-[#A89C8D]">
            Tell Synterview what you&rsquo;re preparing for. The more context you share,
            the sharper the follow-ups.
          </p>

          {/* Voice vs Text Mode Guide Card */}
          <div className="mt-8 space-y-4 rounded-xl border border-white/[0.1] bg-[#14110E] p-5">
            <div className="flex items-start gap-3.5">
              <Mic className="mt-0.5 h-4 w-4 shrink-0 text-[#D5A76E]" />
              <p className="text-[13px] leading-[1.55] text-[#A89C8D]">
                <strong className="font-semibold text-[#F4EEE6]">Voice mode:</strong>{" "}
                speak naturally and pause for ~2 seconds when you&rsquo;re done —
                Synterview takes it from there.
              </p>
            </div>
            <div className="flex items-start gap-3.5">
              <Type className="mt-0.5 h-4 w-4 shrink-0 text-[#D5A76E]" />
              <p className="text-[13px] leading-[1.55] text-[#A89C8D]">
                <strong className="font-semibold text-[#F4EEE6]">Text mode:</strong>{" "}
                the interviewer still speaks, you type your answers — ideal for quiet
                places.
              </p>
            </div>
          </div>
        </section>

        {/* Right Column: Setup Form Card */}
        <section className="rounded-2xl border border-[#C48F52]/20 bg-[#14110E] p-6 sm:p-8 lg:col-span-7">
          {/* Interview Type 2x2 Grid */}
          <div>
            <span className="block font-mono text-[11px] font-medium tracking-[0.18em] text-[#D5A76E] uppercase">
              Interview Type
            </span>
            <div className="mt-3.5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {INTERVIEW_TYPE_OPTIONS.map((option) => {
                const selected = config.type === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, type: option.id })}
                    className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                      selected
                        ? "border-[#C48F52] bg-[#C48F52]/12"
                        : "border-white/[0.1] bg-[#14110E] hover:border-[#C48F52]/45"
                    }`}
                  >
                    <div className="text-[15px] font-semibold text-[#F4EEE6]">
                      {option.title}
                    </div>
                    <div className="mt-1 text-xs text-[#A89C8D]">{option.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Level & Language */}
          <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div>
              <span className="block font-mono text-[11px] font-medium tracking-[0.18em] text-[#D5A76E] uppercase">
                Level
              </span>
              <div className="mt-3 flex flex-wrap gap-2">
                {EXPERIENCE_LEVELS.map((level) => {
                  const selected = config.level === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => onChangeConfig({ ...config, level })}
                      className={`rounded-full border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        selected
                          ? "border-[#C48F52] bg-[#C48F52]/14 text-[#E6BE8A]"
                          : "border-white/[0.12] bg-transparent text-[#A89C8D] hover:border-white/25 hover:text-[#F4EEE6]"
                      }`}
                    >
                      {level}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block font-mono text-[11px] font-medium tracking-[0.18em] text-[#D5A76E] uppercase">
                Language
              </span>
              <div className="mt-3 flex flex-wrap gap-2">
                {LANGUAGE_OPTIONS.map((lang) => {
                  const selected = config.language === lang.id;
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => onChangeConfig({ ...config, language: lang.id })}
                      className={`rounded-full border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        selected
                          ? "border-[#C48F52] bg-[#C48F52]/14 text-[#E6BE8A]"
                          : "border-white/[0.12] bg-transparent text-[#A89C8D] hover:border-white/25 hover:text-[#F4EEE6]"
                      }`}
                    >
                      {lang.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Interaction Mode */}
          <div className="mt-7">
            <span className="block font-mono text-[11px] font-medium tracking-[0.18em] text-[#D5A76E] uppercase">
              Interaction Mode
            </span>
            <div className="mt-3 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, mode: "voice" })}
                className={`rounded-full border px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  config.mode === "voice"
                    ? "border-[#C48F52] bg-[#C48F52]/14 text-[#E6BE8A]"
                    : "border-white/[0.12] bg-transparent text-[#A89C8D] hover:border-white/25 hover:text-[#F4EEE6]"
                }`}
              >
                Voice ↔ Voice
              </button>
              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, mode: "text" })}
                className={`rounded-full border px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  config.mode === "text"
                    ? "border-[#C48F52] bg-[#C48F52]/14 text-[#E6BE8A]"
                    : "border-white/[0.12] bg-transparent text-[#A89C8D] hover:border-white/25 hover:text-[#F4EEE6]"
                }`}
              >
                Text → Voice
              </button>
            </div>
          </div>

          {/* Voice Preview Row */}
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <span className="text-[15px] font-medium text-[#F4EEE6]">
              Hear the interviewer before you begin
            </span>
            <button
              type="button"
              onClick={isVoicePlaying ? onStopVoice : onPreviewVoice}
              disabled={isVoiceLoading}
              className="inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-[#1B1713] px-4 py-2 text-xs font-medium text-[#F4EEE6] transition-colors hover:border-[#C48F52] hover:text-[#E6BE8A] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isVoiceLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading voice...
                </>
              ) : isVoicePlaying ? (
                <>
                  <Square className="h-3 w-3 fill-current" />
                  Stop preview
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  Preview voice
                </>
              )}
            </button>
          </div>
          {voiceError && (
            <p className="mt-2 text-xs text-red-400" role="alert">
              {voiceError}
            </p>
          )}

          {/* Target Role & Optional Name */}
          <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="target-role"
                className="block font-mono text-[11px] font-medium tracking-[0.16em] text-[#D5A76E] uppercase"
              >
                Target Role
              </label>
              <input
                id="target-role"
                type="text"
                value={config.role}
                onChange={(e) => onChangeConfig({ ...config, role: e.target.value })}
                placeholder="e.g. Backend Engineer"
                className="mt-2 w-full rounded-xl border border-white/[0.1] bg-[#1B1713] px-4 py-3 font-mono text-xs text-[#F4EEE6] placeholder:text-[#7A7065] transition-colors focus:border-[#C48F52] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="candidate-name"
                className="block font-mono text-[11px] font-medium tracking-[0.16em] text-[#D5A76E] uppercase"
              >
                Your Name (Optional)
              </label>
              <input
                id="candidate-name"
                type="text"
                value={config.candidateName}
                onChange={(e) =>
                  onChangeConfig({ ...config, candidateName: e.target.value })
                }
                placeholder="How should the interviewer address you?"
                className="mt-2 w-full rounded-xl border border-white/[0.1] bg-[#1B1713] px-4 py-3 font-mono text-xs text-[#F4EEE6] placeholder:text-[#7A7065] transition-colors focus:border-[#C48F52] focus:outline-none"
              />
            </div>
          </div>

          {/* Resume / Background */}
          <div className="mt-5">
            <label
              htmlFor="resume-background"
              className="block font-mono text-[11px] font-medium tracking-[0.16em] text-[#D5A76E] uppercase"
            >
              Resume / Background (Optional)
            </label>
            <textarea
              id="resume-background"
              rows={4}
              value={config.background}
              onChange={(e) => onChangeConfig({ ...config, background: e.target.value })}
              placeholder="Paste a short summary of your experience, projects or LinkedIn headline..."
              className="mt-2 w-full resize-y rounded-xl border border-white/[0.1] bg-[#1B1713] px-4 py-3 font-mono text-xs leading-relaxed text-[#F4EEE6] placeholder:text-[#7A7065] transition-colors focus:border-[#C48F52] focus:outline-none"
            />
          </div>

          {/* Footer Divider & Primary CTA */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-6">
            <span className="font-mono text-xs text-[#A89C8D]">
              {config.totalQuestions} adaptive questions · scorecard at the end
            </span>
            <button
              type="button"
              onClick={onEnterRoom}
              className="inline-flex items-center gap-2 rounded-full bg-[#E6BE8A] px-6 py-3 text-sm font-semibold text-[#120E0A] transition-colors hover:bg-[#F0CCA0] whitespace-nowrap cursor-pointer"
            >
              Enter the interview room
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      </div>
    </main>
  );
};
