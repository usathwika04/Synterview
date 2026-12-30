import { InterviewLanguage } from "../types";

/**
 * Low-latency audio playback engine supporting:
 * 1) Instant pre-cached WAV playback (e.g., prefetched Question 1)
 * 2) Progressive 24kHz Int16 LE raw PCM streaming via /api/tts/stream (starts on first chunk!)
 * 3) Real-time AnalyserNode energy for the Synterview luminous orb
 */
class SpeechAudioEngine {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private activeSources: AudioBufferSourceNode[] = [];
  private wavCache = new Map<string, string>(); // key -> base64 wav
  private pcmCache = new Map<string, Float32Array>(); // key -> assembled 24kHz float samples
  private abortCtrl: AbortController | null = null;
  private onStateChange: ((playing: boolean, key: string | null) => void) | null = null;
  private activeKey: string | null = null;
  private inFlightCacheKey: string | null = null;
  private requestCounter = 0;
  private endTimer: number | null = null;

  setListener(cb: ((playing: boolean, key: string | null) => void) | null) {
    this.onStateChange = cb;
  }

  private ensureContext(): AudioContext {
    if (!this.audioCtx || this.audioCtx.state === "closed") {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioCtx();
      this.analyser = null;
    }
    if (!this.analyser) {
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.78;
      this.analyser.connect(this.audioCtx.destination);
    }
    return this.audioCtx;
  }

  getNormalizedEnergy(): number {
    if (!this.analyser || this.activeSources.length === 0) return 0;
    const bins = new Uint8Array(new ArrayBuffer(64));
    this.analyser.getByteFrequencyData(bins);
    let sum = 0;
    const count = 24;
    for (let i = 0; i < count; i++) sum += bins[i];
    return Math.min(1, sum / (count * 155));
  }

  primeWavCache(language: InterviewLanguage, text: string, base64Wav: string) {
    const cacheKey = `${language}|${text.trim()}`;
    if (this.wavCache.size >= 24) {
      const first = this.wavCache.keys().next().value;
      if (first) this.wavCache.delete(first);
    }
    this.wavCache.set(cacheKey, base64Wav);
  }

  stop() {
    this.requestCounter += 1;
    if (this.abortCtrl) {
      this.abortCtrl.abort();
      this.abortCtrl = null;
    }
    if (this.endTimer !== null) {
      window.clearTimeout(this.endTimer);
      this.endTimer = null;
    }
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeSources = [];
    this.activeKey = null;
    this.onStateChange?.(false, null);
  }

  private async playDecodedFloatSamples(
    samples: Float32Array,
    sampleRate: number,
    reqId: number,
    targetKey: string,
  ) {
    const ctx = this.ensureContext();
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => {});
    }
    if (reqId !== this.requestCounter) return;

    const buffer = ctx.createBuffer(1, samples.length, sampleRate);
    buffer.getChannelData(0).set(samples);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.analyser!);
    this.activeSources.push(src);
    this.activeKey = targetKey;
    this.onStateChange?.(true, targetKey);

    src.onended = () => {
      if (reqId !== this.requestCounter) return;
      this.activeSources = this.activeSources.filter((s) => s !== src);
      if (this.activeSources.length === 0) {
        this.activeKey = null;
        this.onStateChange?.(false, null);
      }
    };
    src.start();
  }

  private async playWavBase64(base64Wav: string, reqId: number, targetKey: string) {
    const ctx = this.ensureContext();
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => {});
    }
    const bytes = Uint8Array.from(atob(base64Wav), (c) => c.charCodeAt(0));
    const audioBuf = await ctx.decodeAudioData(bytes.buffer.slice(0));
    if (reqId !== this.requestCounter) return;

    const src = ctx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(this.analyser!);
    this.activeSources.push(src);
    this.activeKey = targetKey;
    this.onStateChange?.(true, targetKey);

    src.onended = () => {
      if (reqId !== this.requestCounter) return;
      this.activeSources = this.activeSources.filter((s) => s !== src);
      if (this.activeSources.length === 0) {
        this.activeKey = null;
        this.onStateChange?.(false, null);
      }
    };
    src.start();
  }

  async playSynthesized(params: {
    text: string;
    language: InterviewLanguage;
    key?: string;
    preloadedWavBase64?: string | null;
  }): Promise<void> {
    const trimmed = params.text.trim();
    if (!trimmed) return;
    const cacheKey = `${params.language}|${trimmed}`;
    const targetKey = params.key ?? cacheKey;

    if (this.inFlightCacheKey === cacheKey) {
      return;
    }

    this.stop();
    const reqId = this.requestCounter;

    if (params.preloadedWavBase64) {
      this.primeWavCache(params.language, trimmed, params.preloadedWavBase64);
    }

    // 1. Instant hit: pre-cached WAV
    const cachedWav = this.wavCache.get(cacheKey);
    if (cachedWav) {
      await this.playWavBase64(cachedWav, reqId, targetKey);
      return;
    }

    // 2. Instant hit: pre-cached streamed PCM
    const cachedPcm = this.pcmCache.get(cacheKey);
    if (cachedPcm) {
      await this.playDecodedFloatSamples(cachedPcm, 24000, reqId, targetKey);
      return;
    }

    // 3. Progressive streaming PCM via /api/tts/stream (speaks immediately on first chunk!)
    const abortCtrl = new AbortController();
    this.abortCtrl = abortCtrl;
    this.inFlightCacheKey = cacheKey;

    let response: Response;
    try {
      response = await fetch("/api/tts/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed, language: params.language }),
        signal: abortCtrl.signal,
      });
    } finally {
      if (this.inFlightCacheKey === cacheKey) {
        this.inFlightCacheKey = null;
      }
    }

    if (!response.ok || !response.body) {
      const errJson = await response.json().catch(() => ({}));
      throw new Error(
        errJson.error ||
          "The AI voice service is temporarily unavailable. Please retry in a moment.",
      );
    }

    const sampleRate = Number(response.headers.get("X-Audio-Sample-Rate")) || 24000;
    const ctx = this.ensureContext();
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => {});
    }

    const reader = response.body.getReader();
    let leftover = new Uint8Array(0);
    let nextStartTime = ctx.currentTime + 0.04;
    let startedPlayback = false;
    const collectedChunks: Float32Array[] = [];
    let totalSamples = 0;

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (reqId !== this.requestCounter) return;
        if (done) break;
        if (!value || value.length === 0) continue;

        // Combine any odd trailing byte from previous chunk
        const combined = new Uint8Array(leftover.length + value.length);
        combined.set(leftover, 0);
        combined.set(value, leftover.length);

        const evenLength = combined.length - (combined.length % 2);
        leftover = combined.slice(evenLength);
        if (evenLength === 0) continue;

        const sampleCount = evenLength / 2;
        const view = new DataView(combined.buffer, combined.byteOffset, evenLength);
        const floatBuf = new Float32Array(sampleCount);
        for (let i = 0; i < sampleCount; i++) {
          floatBuf[i] = view.getInt16(i * 2, true) / 32768;
        }

        collectedChunks.push(floatBuf);
        totalSamples += sampleCount;

        const audioBuf = ctx.createBuffer(1, sampleCount, sampleRate);
        audioBuf.getChannelData(0).set(floatBuf);

        const src = ctx.createBufferSource();
        src.buffer = audioBuf;
        src.connect(this.analyser!);
        this.activeSources.push(src);

        const startAt = Math.max(ctx.currentTime + 0.01, nextStartTime);
        src.start(startAt);
        nextStartTime = startAt + audioBuf.duration;

        if (!startedPlayback) {
          startedPlayback = true;
          this.activeKey = targetKey;
          this.onStateChange?.(true, targetKey);
        }

        src.onended = () => {
          if (reqId !== this.requestCounter) return;
          this.activeSources = this.activeSources.filter((s) => s !== src);
        };
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      throw err;
    }

    if (reqId !== this.requestCounter) return;

    // Store assembled PCM in cache for instant replays
    if (totalSamples > 0) {
      const merged = new Float32Array(totalSamples);
      let offset = 0;
      for (const c of collectedChunks) {
        merged.set(c, offset);
        offset += c.length;
      }
      if (this.pcmCache.size >= 24) {
        const first = this.pcmCache.keys().next().value;
        if (first) this.pcmCache.delete(first);
      }
      this.pcmCache.set(cacheKey, merged);
    }

    const remainingMs = Math.max(0, (nextStartTime - ctx.currentTime) * 1000 + 60);
    this.endTimer = window.setTimeout(() => {
      if (reqId !== this.requestCounter) return;
      this.activeSources = [];
      this.activeKey = null;
      this.onStateChange?.(false, null);
    }, remainingMs);
  }
}

export const speechEngine = new SpeechAudioEngine();
