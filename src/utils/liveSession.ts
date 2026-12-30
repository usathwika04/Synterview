import { InterviewConfig } from "../types";

export interface LiveCallbacks {
  onReady: (resumed?: boolean) => void;
  onUserTranscript: (text: string) => void;
  onAiTranscript: (text: string) => void;
  onTurnComplete: () => void;
  onInterrupted: () => void;
  onSpeakingChange: (speaking: boolean) => void;
  onMicLevel: (level: number) => void;
  onError: (message: string, code?: string) => void;
  onClosed: () => void;
}

function float32ToInt16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function downsampleTo16k(input: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate === 16000) return input;
  const ratio = sourceRate / 16000;
  const newLength = Math.max(1, Math.floor(input.length / ratio));
  const result = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    result[i] = count > 0 ? sum / count : input[start] || 0;
  }
  return result;
}

export class LiveInterviewClient {
  private ws: WebSocket | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private micStream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private activeSources: AudioBufferSourceNode[] = [];
  private nextPlayTime = 0;
  private muted = false;
  private speaking = false;
  private connecting = false;
  private lastVoiceActivityAt = 0;
  private callbacks: LiveCallbacks | null = null;
  private endTimer: number | null = null;

  getNormalizedOutputEnergy(): number {
    if (!this.analyser || !this.speaking) return 0;
    const bins = new Uint8Array(new ArrayBuffer(64));
    this.analyser.getByteFrequencyData(bins);
    let sum = 0;
    const count = 24;
    for (let i = 0; i < count; i++) sum += bins[i];
    return Math.min(1, sum / (count * 150));
  }

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  isBusyOrConnected(): boolean {
    return (
      this.connecting ||
      Boolean(this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING))
    );
  }

  private setSpeaking(next: boolean) {
    if (this.speaking !== next) {
      this.speaking = next;
      this.callbacks?.onSpeakingChange(next);
    }
  }

  private clearPlaybackQueue() {
    if (this.endTimer !== null) {
      window.clearTimeout(this.endTimer);
      this.endTimer = null;
    }
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore already stopped
      }
    }
    this.activeSources = [];
    if (this.outputCtx) {
      this.nextPlayTime = this.outputCtx.currentTime;
    }
    this.setSpeaking(false);
  }

  private schedulePcm24k(base64: string) {
    if (!this.outputCtx || !this.analyser) return;
    if (this.outputCtx.state === "suspended") {
      void this.outputCtx.resume().catch(() => {});
    }

    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
    const evenLen = len - (len % 2);
    if (evenLen === 0) return;

    const sampleCount = evenLen / 2;
    const view = new DataView(bytes.buffer, 0, evenLen);
    const floatBuf = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      floatBuf[i] = view.getInt16(i * 2, true) / 32768;
    }

    const audioBuf = this.outputCtx.createBuffer(1, sampleCount, 24000);
    audioBuf.getChannelData(0).set(floatBuf);

    const src = this.outputCtx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(this.analyser);

    const startAt = Math.max(this.outputCtx.currentTime + 0.02, this.nextPlayTime);
    src.start(startAt);
    this.nextPlayTime = startAt + audioBuf.duration;
    this.activeSources.push(src);
    this.setSpeaking(true);

    src.onended = () => {
      this.activeSources = this.activeSources.filter((s) => s !== src);
    };

    if (this.endTimer !== null) {
      window.clearTimeout(this.endTimer);
    }
    const remainingMs = Math.max(60, (this.nextPlayTime - this.outputCtx.currentTime) * 1000 + 80);
    this.endTimer = window.setTimeout(() => {
      if (this.activeSources.length === 0) {
        this.setSpeaking(false);
      }
    }, remainingMs);
  }

  async connect(
    config: InterviewConfig,
    callbacks: LiveCallbacks,
    resumeHistory?: Array<{ question: string; answer: string }>,
  ): Promise<void> {
    // Guard against duplicate simultaneous connection attempts on rapid clicks
    if (this.connecting) return;
    this.disconnect();
    this.connecting = true;
    this.callbacks = callbacks;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    this.outputCtx = new AudioCtx({ sampleRate: 24000 });
    this.analyser = this.outputCtx.createAnalyser();
    this.analyser.fftSize = 128;
    this.analyser.smoothingTimeConstant = 0.78;
    this.analyser.connect(this.outputCtx.destination);
    this.nextPlayTime = this.outputCtx.currentTime;
    if (this.outputCtx.state === "suspended") {
      await this.outputCtx.resume().catch(() => {});
    }

    if (config.mode === "voice") {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        this.micStream = stream;
        this.inputCtx = new AudioCtx({ sampleRate: 16000 });
        if (this.inputCtx.state === "suspended") {
          await this.inputCtx.resume().catch(() => {});
        }
        const src = this.inputCtx.createMediaStreamSource(stream);
        const proc = this.inputCtx.createScriptProcessor(2048, 1, 1);
        src.connect(proc);
        proc.connect(this.inputCtx.destination);
        this.processor = proc;
        this.lastVoiceActivityAt = 0;

        proc.onaudioprocess = (ev) => {
          if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
          const raw = ev.inputBuffer.getChannelData(0);
          let sumSq = 0;
          for (let i = 0; i < raw.length; i++) sumSq += raw[i] * raw[i];
          const rms = Math.sqrt(sumSq / raw.length);
          this.callbacks?.onMicLevel(this.muted ? 0 : rms);

          if (this.muted) return;

          // Lightweight silence gate: avoids streaming dead silence to Gemini Live API
          // while preserving natural speech tail (~1.2s hangover so end-of-turn fires cleanly).
          const now = Date.now();
          if (rms > 0.011) {
            this.lastVoiceActivityAt = now;
          }
          if (this.lastVoiceActivityAt === 0 || now - this.lastVoiceActivityAt > 1200) {
            return;
          }

          const pcm16k = downsampleTo16k(raw, ev.inputBuffer.sampleRate);
          const base64 = float32ToInt16Base64(pcm16k);
          this.ws.send(JSON.stringify({ type: "audio", data: base64 }));
        };
      } catch {
        this.connecting = false;
        callbacks.onError("Allow microphone access in your browser to start live voice conversation.");
        this.disconnect();
        return;
      }
    }

    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/live`);
    this.ws = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: "start",
          config,
          resumeHistory: resumeHistory && resumeHistory.length > 0 ? resumeHistory : undefined,
        }),
      );
    };

    ws.onmessage = (ev) => {
      let msg: {
        type?: string;
        data?: string;
        text?: string;
        message?: string;
        code?: string;
        resumed?: boolean;
      };
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }

      if (msg.type === "ready") {
        this.connecting = false;
        this.callbacks?.onReady(Boolean(msg.resumed));
      } else if (msg.type === "audio" && msg.data) {
        this.schedulePcm24k(msg.data);
      } else if (msg.type === "userTranscript" && msg.text) {
        this.callbacks?.onUserTranscript(msg.text);
      } else if (msg.type === "aiTranscript" && msg.text) {
        this.callbacks?.onAiTranscript(msg.text);
      } else if (msg.type === "interrupted") {
        this.clearPlaybackQueue();
        this.callbacks?.onInterrupted();
      } else if (msg.type === "turnComplete") {
        this.callbacks?.onTurnComplete();
      } else if (msg.type === "error") {
        this.connecting = false;
        this.callbacks?.onError(
          msg.message ||
            "The AI service is temporarily unavailable. Your progress is saved—please retry in a moment.",
          msg.code,
        );
      } else if (msg.type === "closed") {
        this.connecting = false;
        this.callbacks?.onClosed();
      }
    };

    ws.onerror = () => {
      this.connecting = false;
      this.callbacks?.onError(
        "The AI service is temporarily unavailable. Your progress is saved—please retry in a moment.",
      );
    };

    ws.onclose = () => {
      this.connecting = false;
      this.callbacks?.onClosed();
    };
  }

  sendText(text: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !text.trim()) return;
    this.clearPlaybackQueue();
    this.ws.send(JSON.stringify({ type: "text", text: text.trim() }));
  }

  disconnect() {
    this.connecting = false;
    this.clearPlaybackQueue();
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: "end" }));
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    if (this.processor) {
      try {
        this.processor.disconnect();
      } catch {
        // ignore
      }
      this.processor.onaudioprocess = null;
      this.processor = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.inputCtx && this.inputCtx.state !== "closed") {
      void this.inputCtx.close().catch(() => {});
    }
    this.inputCtx = null;
    if (this.outputCtx && this.outputCtx.state !== "closed") {
      void this.outputCtx.close().catch(() => {});
    }
    this.outputCtx = null;
    this.analyser = null;
    this.callbacks = null;
    this.muted = false;
  }
}

export const liveClient = new LiveInterviewClient();
