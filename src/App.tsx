import { useCallback, useEffect, useRef, useState } from "react";
import { HistoryView } from "./components/HistoryView";
import { InterviewRoomView } from "./components/InterviewRoomView";
import { ReportView } from "./components/ReportView";
import { SetupView } from "./components/SetupView";
import { TopBar } from "./components/TopBar";
import { DEFAULT_INTERVIEW_CONFIG, LANGUAGE_OPTIONS } from "./constants";
import {
  EvaluationReport,
  InterviewConfig,
  InterviewLanguage,
  SavedSession,
  TranscriptEntry,
  ViewMode,
} from "./types";
import { speechEngine } from "./utils/audioEngine";
import { liveClient } from "./utils/liveSession";
import { loadSessions, saveSessions } from "./utils/storage";

type FailedAction = "evaluate" | "reconnect" | null;

export default function App() {
  const [view, setView] = useState<ViewMode>("setup");
  const [config, setConfig] = useState<InterviewConfig>(DEFAULT_INTERVIEW_CONFIG);
  const [sessions, setSessions] = useState<SavedSession[]>(() => loadSessions());

  // Live session state
  const [entries, setEntries] = useState<TranscriptEntry[]>([]);
  const [liveAiText, setLiveAiText] = useState("");
  const [liveUserText, setLiveUserText] = useState("");
  const [hasStarted, setHasStarted] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [failedAction, setFailedAction] = useState<FailedAction>(null);
  const [selectedSession, setSelectedSession] = useState<SavedSession | null>(null);

  // Refs for live callbacks & duplicate-request mutex guards
  const aiBufRef = useRef("");
  const userBufRef = useRef("");
  const entriesRef = useRef<TranscriptEntry[]>([]);
  const elapsedRef = useRef(0);
  const evalLockRef = useRef(false);
  const connectLockRef = useRef(false);
  const sendLockRef = useRef(false);
  const pendingEvalTranscriptRef = useRef<TranscriptEntry[] | null>(null);
  const lastPreviewAtRef = useRef(0);

  // Preview / scorecard voice playback state
  const [isVoiceLoading, setIsVoiceLoading] = useState(false);
  const [isVoicePlaying, setIsVoicePlaying] = useState(false);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  useEffect(() => {
    elapsedRef.current = elapsedSeconds;
  }, [elapsedSeconds]);

  // Lightweight cached check of whether selected Gemini models are available under project quota
  useEffect(() => {
    let cancelled = false;
    fetch("/api/health/models")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (data.hasApiKey === false) {
          setVoiceError(
            "GEMINI_API_KEY is not configured. Check Settings > Secrets to enable AI voice.",
          );
          return;
        }
        const liveStatus = data.models?.["gemini-4-live"];
        if (liveStatus && liveStatus.available === false && liveStatus.reason === "QUOTA_EXCEEDED") {
          setVoiceError(
            "The project's current quota for the live voice model has been reached.",
          );
        }
      })
      .catch(() => {
        // silent: don't block UI on background availability check
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    speechEngine.setListener((playing, key) => {
      setIsVoicePlaying(playing);
      setPlayingKey(playing ? key : null);
    });
    return () => {
      speechEngine.setListener(null);
      speechEngine.stop();
      liveClient.disconnect();
    };
  }, []);

  useEffect(() => {
    saveSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    if (view !== "interview" || !hasStarted || isEvaluating) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [view, hasStarted, isEvaluating]);

  const stopPreviewVoice = useCallback(() => {
    speechEngine.stop();
    setIsVoiceLoading(false);
    setIsVoicePlaying(false);
    setPlayingKey(null);
  }, []);

  const speakPreviewText = useCallback(
    async (text: string, language: InterviewLanguage, key: string) => {
      if (!text.trim()) return;
      // Avoid duplicate rapid clicks on Preview / Hear voice
      const now = Date.now();
      if (isVoiceLoading || now - lastPreviewAtRef.current < 350) return;
      lastPreviewAtRef.current = now;

      setVoiceError(null);
      setIsVoiceLoading(true);
      setPlayingKey(key);
      try {
        await speechEngine.playSynthesized({ text, language, key });
      } catch (err) {
        setVoiceError(
          err instanceof Error
            ? err.message
            : "The AI voice service is temporarily unavailable. Please retry in a moment.",
        );
        setPlayingKey(null);
      } finally {
        setIsVoiceLoading(false);
      }
    },
    [isVoiceLoading],
  );

  const handlePreviewVoice = useCallback(() => {
    const langOption =
      LANGUAGE_OPTIONS.find((l) => l.id === config.language) || LANGUAGE_OPTIONS[0];
    void speakPreviewText(langOption.previewLine, langOption.id, `preview-${langOption.id}`);
  }, [config.language, speakPreviewText]);

  const resetRoomState = useCallback(() => {
    liveClient.disconnect();
    stopPreviewVoice();
    aiBufRef.current = "";
    userBufRef.current = "";
    entriesRef.current = [];
    pendingEvalTranscriptRef.current = null;
    connectLockRef.current = false;
    evalLockRef.current = false;
    setEntries([]);
    setLiveAiText("");
    setLiveUserText("");
    setHasStarted(false);
    setIsConnecting(false);
    setIsLiveConnected(false);
    setIsAiSpeaking(false);
    setMicLevel(0);
    setIsMuted(false);
    setElapsedSeconds(0);
    setRoomError(null);
    setFailedAction(null);
  }, [stopPreviewVoice]);

  const flushAiBufferToEntries = useCallback(() => {
    const aiText = aiBufRef.current.trim();
    if (!aiText) return;
    aiBufRef.current = "";
    setLiveAiText("");

    setEntries((prev) => {
      const next: TranscriptEntry[] = [
        ...prev,
        {
          id: crypto.randomUUID(),
          questionNumber: prev.length + 1,
          greetingOrAck: "",
          question: aiText,
          focusArea: config.type,
          answer: "",
          skipped: false,
          askedAtSeconds: elapsedRef.current,
          answeredAtSeconds: null,
        },
      ];
      entriesRef.current = next;
      return next;
    });
  }, [config.type]);

  const flushUserBufferToLastEntry = useCallback(() => {
    const userText = userBufRef.current.trim();
    if (!userText) return;
    userBufRef.current = "";
    setLiveUserText("");

    setEntries((prev) => {
      if (prev.length === 0) return prev;
      const updated = prev.map((entry, idx) =>
        idx === prev.length - 1
          ? {
              ...entry,
              answer: entry.answer ? `${entry.answer} ${userText}` : userText,
              answeredAtSeconds: elapsedRef.current,
            }
          : entry,
      );
      entriesRef.current = updated;
      return updated;
    });
  }, []);

  const openLiveConnection = useCallback(
    async (resumeHistory?: Array<{ question: string; answer: string }>) => {
      if (connectLockRef.current || liveClient.isBusyOrConnected()) return;
      connectLockRef.current = true;
      stopPreviewVoice();
      setRoomError(null);
      setFailedAction(null);
      setIsConnecting(true);

      if (!resumeHistory || resumeHistory.length === 0) {
        aiBufRef.current = "";
        userBufRef.current = "";
      }

      try {
        await liveClient.connect(
          config,
          {
            onReady: () => {
              connectLockRef.current = false;
              setIsConnecting(false);
              setIsLiveConnected(true);
              setHasStarted(true);
              setRoomError(null);
              setFailedAction(null);
            },
            onAiTranscript: (chunk) => {
              if (userBufRef.current.trim()) {
                flushUserBufferToLastEntry();
              }
              aiBufRef.current = aiBufRef.current ? `${aiBufRef.current}${chunk}` : chunk;
              setLiveAiText(aiBufRef.current);
            },
            onUserTranscript: (chunk) => {
              if (aiBufRef.current.trim()) {
                flushAiBufferToEntries();
              }
              userBufRef.current = userBufRef.current ? `${userBufRef.current}${chunk}` : chunk;
              setLiveUserText(userBufRef.current);
            },
            onTurnComplete: () => {
              if (aiBufRef.current.trim()) {
                flushAiBufferToEntries();
              }
            },
            onInterrupted: () => {
              if (aiBufRef.current.trim()) {
                flushAiBufferToEntries();
              }
            },
            onSpeakingChange: (speaking) => {
              setIsAiSpeaking(speaking);
            },
            onMicLevel: (level) => {
              setMicLevel(level);
            },
            onError: (msg) => {
              connectLockRef.current = false;
              setIsConnecting(false);
              setIsLiveConnected(false);
              setIsAiSpeaking(false);
              // Keep current question and full transcript intact!
              if (aiBufRef.current.trim()) flushAiBufferToEntries();
              if (userBufRef.current.trim()) flushUserBufferToLastEntry();
              setRoomError(msg);
              setFailedAction("reconnect");
            },
            onClosed: () => {
              connectLockRef.current = false;
              setIsConnecting(false);
              setIsLiveConnected(false);
              setIsAiSpeaking(false);
            },
          },
          resumeHistory,
        );
      } catch {
        connectLockRef.current = false;
        setIsConnecting(false);
        setRoomError(
          "The AI service is temporarily unavailable. Your interview progress is saved—tap Retry to continue.",
        );
        setFailedAction("reconnect");
      }
    },
    [config, flushAiBufferToEntries, flushUserBufferToLastEntry, stopPreviewVoice],
  );

  const handleEnterRoom = () => {
    resetRoomState();
    setView("interview");
  };

  const handleBeginInterview = async () => {
    await openLiveConnection();
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    liveClient.setMuted(next);
  };

  const handleSendTextMessage = (text: string) => {
    if (sendLockRef.current || !text.trim() || !isLiveConnected) return;
    sendLockRef.current = true;
    window.setTimeout(() => {
      sendLockRef.current = false;
    }, 300);

    if (aiBufRef.current.trim()) {
      flushAiBufferToEntries();
    }
    setEntries((prev) => {
      if (prev.length === 0) return prev;
      const updated = prev.map((entry, idx) =>
        idx === prev.length - 1
          ? {
              ...entry,
              answer: entry.answer ? `${entry.answer} ${text}` : text,
              answeredAtSeconds: elapsedRef.current,
            }
          : entry,
      );
      entriesRef.current = updated;
      return updated;
    });
    liveClient.sendText(text);
  };

  const runEvaluation = useCallback(
    async (transcriptToScore: TranscriptEntry[]) => {
      if (evalLockRef.current) return;
      evalLockRef.current = true;
      setIsEvaluating(true);
      setRoomError(null);
      setFailedAction(null);
      pendingEvalTranscriptRef.current = transcriptToScore;

      try {
        const response = await fetch("/api/interview/evaluate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            config,
            history: transcriptToScore.map((e) => ({
              question: e.question,
              answer: e.answer,
              focusArea: e.focusArea,
            })),
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(
            data.error ||
              "The AI service is temporarily unavailable. Your transcript is saved—please tap Retry.",
          );
        }

        const saved: SavedSession = {
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
          durationSeconds: elapsedRef.current,
          config: { ...config },
          transcript: transcriptToScore,
          report: data as EvaluationReport,
        };

        setSessions((prev) => [saved, ...prev]);
        setSelectedSession(saved);
        resetRoomState();
        setView("report");
      } catch (err) {
        // Keep the exact interview transcript and question intact so user can Retry!
        setRoomError(
          err instanceof Error
            ? err.message
            : "The AI service is temporarily unavailable. Your progress is saved—please tap Retry.",
        );
        setFailedAction("evaluate");
      } finally {
        evalLockRef.current = false;
        setIsEvaluating(false);
      }
    },
    [config, resetRoomState],
  );

  const handleEndAndScore = async () => {
    if (evalLockRef.current) return;
    if (aiBufRef.current.trim()) flushAiBufferToEntries();
    if (userBufRef.current.trim()) flushUserBufferToLastEntry();

    liveClient.disconnect();
    setIsLiveConnected(false);
    setIsAiSpeaking(false);

    const candidateList =
      pendingEvalTranscriptRef.current ||
      [...entriesRef.current].filter((e) => e.question.trim() && (e.answer.trim() || e.skipped));

    if (candidateList.length === 0) {
      resetRoomState();
      setView("setup");
      return;
    }

    await runEvaluation(candidateList);
  };

  const handleRetry = useCallback(() => {
    if (failedAction === "evaluate" && pendingEvalTranscriptRef.current) {
      void runEvaluation(pendingEvalTranscriptRef.current);
      return;
    }
    if (failedAction === "reconnect") {
      const history = entriesRef.current.map((e) => ({
        question: e.question,
        answer: e.answer,
      }));
      void openLiveConnection(history.length > 0 ? history : undefined);
    }
  }, [failedAction, openLiveConnection, runEvaluation]);

  const currentQuestionNumber = Math.max(
    1,
    Math.min(config.totalQuestions, entries.length + (liveAiText ? 1 : 0)),
  );

  return (
    <div className="min-h-screen bg-[#0D0B09] text-[#F4EEE6]">
      <TopBar
        activeView={view}
        config={config}
        currentQuestionNumber={currentQuestionNumber}
        hasInterviewStarted={hasStarted}
        isEvaluating={isEvaluating}
        onGoSetup={() => {
          resetRoomState();
          setView("setup");
        }}
        onGoHistory={() => {
          resetRoomState();
          setView("history");
        }}
        onNewInterview={() => {
          resetRoomState();
          setSelectedSession(null);
          setView("setup");
        }}
        onEndAndScore={() => void handleEndAndScore()}
      />

      {view === "setup" && (
        <SetupView
          config={config}
          onChangeConfig={setConfig}
          onEnterRoom={handleEnterRoom}
          onPreviewVoice={handlePreviewVoice}
          onStopVoice={stopPreviewVoice}
          isVoiceLoading={isVoiceLoading}
          isVoicePlaying={isVoicePlaying}
          voiceError={voiceError}
        />
      )}

      {view === "interview" && (
        <InterviewRoomView
          config={config}
          entries={entries}
          liveAiText={liveAiText}
          liveUserText={liveUserText}
          hasStarted={hasStarted}
          isConnecting={isConnecting}
          isLiveConnected={isLiveConnected}
          isAiSpeaking={isAiSpeaking}
          micLevel={micLevel}
          isMuted={isMuted}
          isEvaluating={isEvaluating}
          errorMessage={roomError}
          retryLabel={failedAction === "evaluate" ? "Retry scorecard" : "Resume interview"}
          onRetry={failedAction ? handleRetry : null}
          onBeginInterview={() => void handleBeginInterview()}
          onToggleMute={handleToggleMute}
          onSendTextMessage={handleSendTextMessage}
          onEndAndScore={() => void handleEndAndScore()}
          onOpenHistory={() => {
            resetRoomState();
            setView("history");
          }}
        />
      )}

      {view === "report" && selectedSession && (
        <ReportView
          session={selectedSession}
          onBackToHistory={() => {
            stopPreviewVoice();
            setView("history");
          }}
          onRetakeInterview={(retakeConfig) => {
            resetRoomState();
            setSelectedSession(null);
            setConfig({ ...retakeConfig });
            setView("interview");
          }}
          onSpeakText={(text, lang, key) => void speakPreviewText(text, lang, key)}
          onStopVoice={stopPreviewVoice}
          isVoiceLoading={isVoiceLoading}
          isVoicePlaying={isVoicePlaying}
          playingKey={playingKey}
        />
      )}

      {view === "history" && (
        <HistoryView
          sessions={sessions}
          onOpenSession={(session) => {
            resetRoomState();
            setSelectedSession(session);
            setView("report");
          }}
          onRetakeInterview={(retakeConfig) => {
            resetRoomState();
            setSelectedSession(null);
            setConfig({ ...retakeConfig });
            setView("interview");
          }}
          onDeleteSession={(id) =>
            setSessions((prev) => prev.filter((item) => item.id !== id))
          }
          onStartNew={() => {
            resetRoomState();
            setSelectedSession(null);
            setView("setup");
          }}
        />
      )}
    </div>
  );
}
