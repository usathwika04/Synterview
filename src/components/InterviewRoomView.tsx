import React, { useEffect, useRef, useState } from "react";
import { Loader2, Mic, MicOff, RefreshCw, Send, Square } from "lucide-react";
import { InterviewConfig, TranscriptEntry } from "../types";
import { SynterviewOrb } from "./SynterviewOrb";

interface InterviewRoomViewProps {
  config: InterviewConfig;
  entries: TranscriptEntry[];
  liveAiText: string;
  liveUserText: string;
  hasStarted: boolean;
  isConnecting: boolean;
  isLiveConnected: boolean;
  isAiSpeaking: boolean;
  micLevel: number;
  isMuted: boolean;
  isEvaluating: boolean;
  errorMessage: string | null;
  retryLabel: string | null;
  onRetry: (() => void) | null;
  onBeginInterview: () => void;
  onToggleMute: () => void;
  onSendTextMessage: (text: string) => void;
  onEndAndScore: () => void;
  onOpenHistory: () => void;
}

export const InterviewRoomView: React.FC<InterviewRoomViewProps> = ({
  config,
  entries,
  liveAiText,
  liveUserText,
  hasStarted,
  isConnecting,
  isLiveConnected,
  isAiSpeaking,
  micLevel,
  isMuted,
  isEvaluating,
  errorMessage,
  retryLabel,
  onRetry,
  onBeginInterview,
  onToggleMute,
  onSendTextMessage,
  onEndAndScore,
  onOpenHistory,
}) => {
  const [textDraft, setTextDraft] = useState("");
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [entries.length, liveAiText, liveUserText]);

  const handleSendText = () => {
    if (!textDraft.trim() || !isLiveConnected || isEvaluating) return;
    onSendTextMessage(textDraft.trim());
    setTextDraft("");
  };

  const orbMode: "idle" | "speaking" | "listening" | "thinking" = isAiSpeaking
    ? "speaking"
    : isEvaluating || isConnecting
      ? "thinking"
      : isLiveConnected && config.mode === "voice" && !isMuted
        ? "listening"
        : "idle";

  const statusLabel = !hasStarted
    ? isConnecting
      ? "CONNECTING LIVE"
      : "READY TO BEGIN"
    : isEvaluating
      ? "SCORING INTERVIEW"
      : isConnecting
        ? "RECONNECTING"
        : isAiSpeaking
          ? "SPEAKING LIVE"
          : errorMessage
            ? "CONNECTION PAUSED"
            : config.mode === "text"
              ? "LIVE — TYPE YOUR REPLY"
              : isMuted
                ? "MICROPHONE MUTED"
                : "LISTENING LIVE";

  const activeTurnCount = Math.min(config.totalQuestions, entries.length + (liveAiText ? 1 : 0));

  return (
    <main className="grid min-h-[calc(100vh-64px)] grid-cols-1 lg:grid-cols-12">
      {/* Left Stage */}
      <section className="flex flex-col items-center justify-center px-6 py-10 lg:col-span-7 lg:border-r lg:border-white/[0.08] lg:px-12">
        <div
          className="mb-8 flex items-center gap-2"
          aria-label={`Progress ${activeTurnCount} of ${config.totalQuestions}`}
        >
          {Array.from({ length: config.totalQuestions }).map((_, idx) => {
            const current = hasStarted && idx === Math.max(0, activeTurnCount - 1);
            const completed = hasStarted && idx < activeTurnCount - 1;
            return (
              <span
                key={idx}
                className={`h-[3px] w-7 rounded-full transition-colors duration-300 ${
                  current
                    ? "bg-[#E6BE8A]"
                    : completed
                      ? "bg-[#C48F52]"
                      : "bg-[#2C2620]"
                }`}
              />
            );
          })}
        </div>

        <SynterviewOrb mode={orbMode} micLevel={micLevel} size={186} />

        <p className="mt-7 font-mono text-[11px] font-medium tracking-[0.22em] text-[#D5A76E] uppercase text-center">
          {statusLabel}
        </p>

        {!hasStarted ? (
          <div className="mt-5 flex flex-col items-center text-center">
            <button
              type="button"
              onClick={onBeginInterview}
              disabled={isConnecting}
              className="inline-flex items-center gap-2.5 rounded-full bg-[#E6BE8A] px-7 py-3 text-sm font-semibold text-[#120E0A] transition-colors hover:bg-[#F0CCA0] disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              {isConnecting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Connecting...
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" />
                  Begin interview
                </>
              )}
            </button>
            <p className="mt-5 max-w-[300px] text-xs leading-relaxed text-[#A89C8D]">
              {config.mode === "voice"
                ? "Allow microphone access for an instant, live two-way voice conversation. Speak naturally anytime."
                : "Real-time voice replies paired with typed responses. Ideal for quiet places."}
            </p>
          </div>
        ) : config.mode === "voice" ? (
          <div className="mt-6 flex flex-col items-center gap-4">
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onToggleMute}
                disabled={isEvaluating || !isLiveConnected}
                className={`inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer ${
                  isMuted
                    ? "border-red-500/60 bg-red-500/10 text-red-300 hover:bg-red-500/20"
                    : "border-[#C48F52]/50 bg-[#14110E] text-[#E6BE8A] hover:border-[#E6BE8A]"
                }`}
              >
                {isMuted ? (
                  <>
                    <MicOff className="h-3.5 w-3.5" />
                    Unmute mic
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5" />
                    Mic live
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onEndAndScore}
                disabled={isEvaluating}
                className="inline-flex items-center gap-2 rounded-full bg-[#E6BE8A] px-5 py-2.5 text-xs font-semibold text-[#120E0A] transition-colors hover:bg-[#F0CCA0] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {isEvaluating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Scoring...
                  </>
                ) : (
                  <>
                    <Square className="h-3 w-3 fill-current" />
                    End &amp; score
                  </>
                )}
              </button>
            </div>
            <p className="max-w-xs text-center text-xs text-[#7A7065]">
              Speak naturally — you can even interrupt mid-sentence just like a real interview.
            </p>
          </div>
        ) : (
          <div className="mt-5 w-full max-w-lg">
            <div className="rounded-2xl border border-[#C48F52]/25 bg-[#14110E] p-3">
              <textarea
                rows={3}
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    handleSendText();
                  }
                }}
                placeholder="Type your response and hit Enter..."
                className="w-full resize-none bg-transparent px-2 py-1 text-sm leading-relaxed text-[#F4EEE6] placeholder:text-[#7A7065] focus:outline-none"
              />
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                <span className="font-mono text-[11px] text-[#7A7065]">Cmd/Ctrl + Enter</span>
                <button
                  type="button"
                  onClick={handleSendText}
                  disabled={!textDraft.trim() || !isLiveConnected || isEvaluating}
                  className="inline-flex items-center gap-2 rounded-full bg-[#E6BE8A] px-5 py-1.5 text-xs font-semibold text-[#120E0A] transition-colors hover:bg-[#F0CCA0] disabled:opacity-45 whitespace-nowrap cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  Send
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Friendly error banner with Retry action keeping progress intact */}
        {errorMessage && (
          <div
            role="alert"
            className="mt-5 flex max-w-md flex-col items-center gap-3 rounded-xl border border-[#C48F52]/30 bg-[#14110E] px-5 py-4 text-center"
          >
            <p className="text-xs leading-relaxed text-[#E9DFD2]">{errorMessage}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                disabled={isConnecting || isEvaluating}
                className="inline-flex items-center gap-2 rounded-full border border-[#C48F52] bg-[#C48F52]/12 px-4 py-1.5 text-xs font-medium text-[#E6BE8A] transition-colors hover:bg-[#E6BE8A] hover:text-[#120E0A] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {retryLabel || "Retry"}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Right Panel: Real-time Live Transcript */}
      <aside className="flex flex-col bg-[#0D0B09] lg:col-span-5">
        <div className="flex h-14 items-center justify-between border-b border-white/[0.08] px-6 lg:px-8">
          <span className="font-mono text-[11px] font-medium tracking-[0.2em] text-[#A89C8D] uppercase">
            Live Transcript
          </span>
          <button
            type="button"
            onClick={onOpenHistory}
            className="font-mono text-[11px] font-medium tracking-[0.2em] text-[#A89C8D] uppercase transition-colors hover:text-[#E6BE8A] cursor-pointer"
          >
            History
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-7 lg:px-8 max-h-[60vh] lg:max-h-[calc(100vh-120px)]">
          {!hasStarted && entries.length === 0 && !liveAiText && !liveUserText ? (
            <p className="text-sm text-[#7A7065]">
              The conversation will appear here once you begin.
            </p>
          ) : (
            <div className="space-y-6">
              {entries.map((entry) => (
                <div key={entry.id} className="space-y-4">
                  <div className="space-y-1.5">
                    <span className="block font-mono text-[11px] font-medium tracking-[0.16em] text-[#D5A76E] uppercase">
                      Synterview · Q{entry.questionNumber}
                    </span>
                    <p className="text-[15px] leading-relaxed text-[#F4EEE6]">
                      {entry.question}
                    </p>
                  </div>

                  {entry.answer && (
                    <div className="rounded-xl border border-white/[0.08] bg-[#14110E] p-4">
                      <span className="block font-mono text-[10px] font-medium tracking-[0.18em] text-[#A89C8D] uppercase">
                        {config.candidateName.trim() || "You"}
                      </span>
                      <p className="mt-1.5 text-sm leading-relaxed text-[#E9DFD2]">
                        {entry.answer}
                      </p>
                    </div>
                  )}
                </div>
              ))}

              {liveAiText && (
                <div className="space-y-1.5">
                  <span className="block font-mono text-[11px] font-medium tracking-[0.16em] text-[#D5A76E] uppercase">
                    Synterview · Q{Math.min(config.totalQuestions, entries.length + 1)}
                  </span>
                  <p className="text-[15px] leading-relaxed text-[#F4EEE6]">
                    {liveAiText}
                  </p>
                </div>
              )}

              {liveUserText && (
                <div className="rounded-xl border border-[#C48F52]/25 bg-[#14110E] p-4">
                  <span className="block font-mono text-[10px] font-medium tracking-[0.18em] text-[#D5A76E] uppercase">
                    {config.candidateName.trim() || "You"}
                  </span>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#E9DFD2]">
                    {liveUserText}
                  </p>
                </div>
              )}
              <div ref={transcriptEndRef} />
            </div>
          )}
        </div>
      </aside>
    </main>
  );
};
