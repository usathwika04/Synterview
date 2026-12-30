import "dotenv/config";
import crypto from "crypto";
import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, LiveServerMessage, Modality } from "@google/genai";
import { WebSocketServer, WebSocket } from "ws";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const SCORECARD_MODEL = "gemini-3.5-flash-lite";
const SCORECARD_FALLBACK_MODEL = "gemini-helium";
const TTS_MODEL = "gemini-3.8-flash-lite-tts";
const LIVE_MODEL = "gemini-4-live";

// Shared Gemini client for fast scorecard evaluation & model checks
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated v1beta client for Gemini Live API and Gemini 3.8 TTS
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const LANGUAGE_TO_BCP47: Record<string, string> = {
  English: "en-US",
  Hindi: "hi-IN",
  Telugu: "te-IN",
};

const BOLD_CLASSY_FEMALE_STYLE =
  "Bold, classy, poised executive female interviewer. Deep, resonant alto voice, crisp diction, calm authority, unhurried elegance, and subtle warmth.";

interface ParsedGeminiError {
  status: number;
  code: string;
  isRateLimited: boolean;
  isHardQuota: boolean;
  retryable: boolean;
  retryAfterMs: number | null;
  message: string;
  userMessage: string;
}

function parseGeminiError(err: unknown): ParsedGeminiError {
  const anyErr = err as {
    status?: number;
    code?: number | string;
    message?: string;
    headers?: Record<string, string>;
  } | undefined;
  const rawMessage = String(anyErr?.message || "Unexpected server error.");
  const lower = rawMessage.toLowerCase();

  const numericStatus =
    typeof anyErr?.status === "number"
      ? anyErr.status
      : typeof anyErr?.code === "number"
        ? anyErr.code
        : rawMessage.includes("429") || rawMessage.includes("RESOURCE_EXHAUSTED")
          ? 429
          : rawMessage.includes("404") || rawMessage.includes("NOT_FOUND")
            ? 404
            : rawMessage.includes("403") || rawMessage.includes("PERMISSION_DENIED")
              ? 403
              : rawMessage.includes("401") || rawMessage.includes("API_KEY_INVALID")
                ? 401
                : 500;

  const isRateLimited =
    numericStatus === 429 ||
    rawMessage.includes("RESOURCE_EXHAUSTED") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests");

  const isHardQuota =
    isRateLimited &&
    (lower.includes("limit: 0") ||
      lower.includes("billing") ||
      lower.includes("daily") ||
      lower.includes("quota exceeded for metric"));

  const isInvalidKey =
    numericStatus === 401 ||
    numericStatus === 403 ||
    rawMessage.includes("API_KEY_INVALID") ||
    rawMessage.includes("PERMISSION_DENIED");

  let retryAfterMs: number | null = null;
  const retryHeader = anyErr?.headers?.["retry-after"];
  if (retryHeader) {
    const secs = Number(retryHeader);
    if (!Number.isNaN(secs) && secs > 0 && secs <= 30) {
      retryAfterMs = secs * 1000;
    }
  }
  const delayMatch = rawMessage.match(/retry(?:\s+in|\s+after)?\s+([\d.]+)\s*s/i);
  if (!retryAfterMs && delayMatch) {
    const secs = Number(delayMatch[1]);
    if (!Number.isNaN(secs) && secs > 0 && secs <= 30) {
      retryAfterMs = Math.ceil(secs * 1000);
    }
  }

  // Only retry temporary 429 rate limits (not hard quota/billing limits) or 5xx transient failures
  const retryable =
    (isRateLimited && !isHardQuota) ||
    numericStatus === 500 ||
    numericStatus === 502 ||
    numericStatus === 503 ||
    numericStatus === 504;

  let userMessage =
    "The AI service is temporarily unavailable. Your interview progress is saved—please retry in a moment.";
  let code = "AI_UNAVAILABLE";

  if (isInvalidKey) {
    code = "API_KEY_INVALID";
    userMessage =
      "The AI service could not be reached. Please verify GEMINI_API_KEY in Settings > Secrets.";
  } else if (isHardQuota) {
    code = "QUOTA_EXCEEDED";
    userMessage =
      "The project's current AI quota has been reached. Your progress is saved—check billing/quota in Settings > Secrets or retry later.";
  } else if (isRateLimited) {
    code = "RATE_LIMITED";
    userMessage =
      "The AI service is temporarily busy (rate limit reached). Your interview progress and transcript are saved—wait a few seconds and tap Retry.";
  } else if (numericStatus === 404) {
    code = "MODEL_UNAVAILABLE";
    userMessage =
      "The selected AI model is currently unavailable under this project's quota. Please retry shortly.";
  }

  return {
    status: numericStatus >= 400 && numericStatus < 600 ? numericStatus : 500,
    code,
    isRateLimited,
    isHardQuota,
    retryable,
    retryAfterMs,
    message: rawMessage,
    userMessage,
  };
}

/**
 * Exponential backoff with a strict cap of 3 retry attempts (1s -> 2s -> 4s + small jitter).
 * Never retries non-retryable errors (400/401/403/404 or hard quota exhaustion).
 */
async function withExponentialBackoff<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const parsed = parseGeminiError(err);
      if (!parsed.retryable || attempt === maxRetries) {
        throw err;
      }
      const baseDelay = parsed.retryAfterMs ?? 1000 * Math.pow(2, attempt);
      const jitter = Math.floor(Math.random() * 250);
      const cappedDelay = Math.min(baseDelay + jitter, 8000);
      await new Promise((resolve) => setTimeout(resolve, cappedDelay));
    }
  }
  throw lastError;
}

// Cached model availability check (60s TTL so it never adds quota pressure)
let cachedModelCheck: {
  checkedAt: number;
  data: {
    hasApiKey: boolean;
    models: Record<string, { available: boolean; reason?: string }>;
  };
} | null = null;

async function checkModelAvailability() {
  const now = Date.now();
  if (cachedModelCheck && now - cachedModelCheck.checkedAt < 60_000) {
    return cachedModelCheck.data;
  }

  const hasApiKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
  const targetModels = [SCORECARD_MODEL, SCORECARD_FALLBACK_MODEL, TTS_MODEL, LIVE_MODEL];
  const models: Record<string, { available: boolean; reason?: string }> = {};

  if (!hasApiKey) {
    for (const m of targetModels) {
      models[m] = { available: false, reason: "Missing GEMINI_API_KEY" };
    }
    const data = { hasApiKey: false, models };
    cachedModelCheck = { checkedAt: now, data };
    return data;
  }

  await Promise.all(
    targetModels.map(async (modelId) => {
      try {
        await ai.models.get({ model: modelId });
        models[modelId] = { available: true };
      } catch (err) {
        const parsed = parseGeminiError(err);
        if (parsed.status === 404) {
          // Live/TTS models may only list under v1beta; verify gently
          try {
            await liveAi.models.get({ model: modelId });
            models[modelId] = { available: true };
          } catch (innerErr) {
            const innerParsed = parseGeminiError(innerErr);
            models[modelId] = { available: false, reason: innerParsed.code };
          }
        } else {
          models[modelId] = {
            available: !parsed.isHardQuota && parsed.status !== 403,
            reason: parsed.code,
          };
        }
      }
    }),
  );

  const data = { hasApiKey: true, models };
  cachedModelCheck = { checkedAt: now, data };
  return data;
}

// In-flight deduplication for identical evaluation requests
const inFlightEvaluations = new Map<string, Promise<unknown>>();

function buildLiveSystemInstruction(
  config: {
    type?: string;
    level?: string;
    language?: string;
    role?: string;
    candidateName?: string;
    background?: string;
    totalQuestions?: number;
  },
  resumeHistory?: Array<{ question: string; answer: string }>,
): string {
  const safeType = config?.type || "Technical";
  const safeLevel = config?.level || "Entry-level";
  const safeLang =
    typeof config?.language === "string" && LANGUAGE_TO_BCP47[config.language]
      ? config.language
      : "English";
  const safeRole = config?.role?.trim() || "Software Engineer";
  const safeName = config?.candidateName?.trim() || "";
  const safeBg = config?.background?.trim() || "";
  const safeTotal = Math.min(Math.max(Number(config?.totalQuestions) || 5, 2), 10);

  const base = [
    `You are the lead interviewer at Synterview—a bold, classy, poised, charismatic female executive interviewer.`,
    `Vocal persona: calm, resonant, refined, confident, articulate, warm yet incisive. Never bubbly, rushed, or robotic.`,
    `Language: Conduct this entire live voice interview strictly in ${safeLang}.`,
    `Interview format: ${safeTotal}-question adaptive ${safeLevel} ${safeType} mock interview for the role of ${safeRole}.`,
    safeName ? `Address the candidate naturally as ${safeName} occasionally.` : "",
    safeBg ? `Candidate background/resume context: ${safeBg.slice(0, 700)}` : "",
    ``,
    `Live conversation rules:`,
    `1. Keep every turn tight, crisp, and natural—like a real live conversation. One brief, specific reaction (under 14 words) followed by ONE sharp question (under 24 words).`,
    `2. Adapt every follow-up directly to what the candidate just said. Press gently for depth, numbers, or trade-offs if an answer is vague.`,
    `3. Track progress across ${safeTotal} main questions. After the candidate answers question ${safeTotal}, give a gracious, poised 1-sentence closing thanking them and letting them know their scorecard is ready when they tap End & score.`,
    `4. Never read out markdown, numbers like "1.", asterisks, or meta-instructions.`,
  ].filter(Boolean);

  if (Array.isArray(resumeHistory) && resumeHistory.length > 0) {
    const historyBlock = resumeHistory
      .slice(-8)
      .map(
        (h, i) =>
          `Turn ${i + 1} - Interviewer: ${h.question}\nCandidate: ${h.answer || "(Waiting for reply)"}`,
      )
      .join("\n");
    base.push(
      ``,
      `IMPORTANT: This is a RESUMED interview after a brief temporary connection interruption.`,
      `DO NOT restart the interview, DO NOT repeat prior questions, and DO NOT give a new opening welcome.`,
      `Continue seamlessly from the exact transcript below:`,
      historyBlock,
    );
  }

  return base.join("\n");
}

function safeSend(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function generateScorecard(
  config: { type?: string; level?: string; language?: string; role?: string },
  history: Array<{ question: string; answer: string }>,
) {
  const safeType = config?.type || "Technical";
  const safeLevel = config?.level || "Entry-level";
  const safeLang =
    typeof config?.language === "string" && LANGUAGE_TO_BCP47[config.language]
      ? config.language
      : "English";
  const safeRole = config?.role?.trim() || "Software Engineer";

  // Keep transcript compact for blazing-fast scorecard scoring
  const transcriptText = history
    .map(
      (entry, idx) =>
        `Q${idx + 1}: ${entry.question.slice(0, 260)}\nA: ${(entry.answer?.trim() || "(Skipped)").slice(0, 500)}`,
    )
    .join("\n\n");

  const prompt = [
    `Score this ${safeLevel} ${safeType} interview for ${safeRole}. Respond concisely in ${safeLang}.`,
    `Be candid and honest (0-100). Verdict: "Strong Hire" | "Hire" | "Leaning Hire" | "Developing" | "Not Ready".`,
    `Dimensions: communication, domainKnowledge, confidence, relevance, clarity (0-100 integers + 1 short evidence sentence each in dimensionNotes).`,
    `Keep executiveSummary to 2 sentences, strengths & improvements to 2-3 crisp items each, critique to 1 sentence, improvedAnswer to 1-2 crisp sentences.`,
    `Include 2-4 recommendedTopics with topic, priority ("High" | "Medium" | "Low"), and 1 short rationale sentence.`,
    `Transcript:\n${transcriptText}`,
  ].join("\n");

  const schema = {
    type: "object",
    properties: {
      overallScore: { type: "integer" },
      verdict: { type: "string" },
      executiveSummary: { type: "string" },
      rubric: {
        type: "object",
        properties: {
          communication: { type: "integer" },
          domainKnowledge: { type: "integer" },
          confidence: { type: "integer" },
          relevance: { type: "integer" },
          clarity: { type: "integer" },
        },
        required: ["communication", "domainKnowledge", "confidence", "relevance", "clarity"],
      },
      dimensionNotes: {
        type: "object",
        properties: {
          communication: { type: "string" },
          domainKnowledge: { type: "string" },
          confidence: { type: "string" },
          relevance: { type: "string" },
          clarity: { type: "string" },
        },
        required: ["communication", "domainKnowledge", "confidence", "relevance", "clarity"],
      },
      strengths: { type: "array", items: { type: "string" } },
      improvements: { type: "array", items: { type: "string" } },
      recommendedTopics: {
        type: "array",
        items: {
          type: "object",
          properties: {
            topic: { type: "string" },
            priority: { type: "string" },
            rationale: { type: "string" },
          },
          required: ["topic", "priority", "rationale"],
        },
      },
      questionReviews: {
        type: "array",
        items: {
          type: "object",
          properties: {
            questionIndex: { type: "integer" },
            score: { type: "integer" },
            critique: { type: "string" },
            improvedAnswer: { type: "string" },
          },
          required: ["questionIndex", "score", "critique", "improvedAnswer"],
        },
      },
    },
    required: [
      "overallScore",
      "verdict",
      "executiveSummary",
      "rubric",
      "dimensionNotes",
      "strengths",
      "improvements",
      "recommendedTopics",
      "questionReviews",
    ],
  };

  const runWithModel = (model: string) =>
    ai.interactions.create({
      model,
      system_instruction:
        "You are Synterview's lead interviewer producing a concise, rapid, accurate scorecard JSON.",
      input: prompt,
      generation_config: { thinking_level: "minimal" },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema,
      },
      store: false,
    });

  try {
    const interaction = await withExponentialBackoff(() => runWithModel(SCORECARD_MODEL), 3);
    return JSON.parse(interaction.output_text?.trim() || "{}");
  } catch (err) {
    const parsed = parseGeminiError(err);
    // Only fall back to secondary model if primary model is 404 (not available under this project)
    if (parsed.status === 404) {
      const fallback = await withExponentialBackoff(
        () => runWithModel(SCORECARD_FALLBACK_MODEL),
        2,
      );
      return JSON.parse(fallback.output_text?.trim() || "{}");
    }
    throw err;
  }
}

const app = express();
app.use(express.json({ limit: "15mb" }));

// Cached model quota/availability status endpoint
app.get("/api/health/models", async (_req, res) => {
  try {
    const status = await checkModelAvailability();
    return res.json(status);
  } catch (err) {
    const parsed = parseGeminiError(err);
    return res.status(parsed.status).json({
      error: parsed.userMessage,
      code: parsed.code,
    });
  }
});

// Fast deduplicated scorecard evaluation with exponential backoff (max 3 retries)
app.post("/api/interview/evaluate", async (req, res) => {
  try {
    const { config, history } = req.body ?? {};
    const safeHistory = Array.isArray(history) ? history : [];
    if (safeHistory.length === 0) {
      return res.status(400).json({ error: "No responses available to score.", code: "EMPTY_HISTORY" });
    }

    const requestHash = crypto
      .createHash("sha256")
      .update(JSON.stringify({ config, history: safeHistory }))
      .digest("hex");

    let promise = inFlightEvaluations.get(requestHash);
    if (!promise) {
      promise = generateScorecard(config || {}, safeHistory).finally(() => {
        inFlightEvaluations.delete(requestHash);
      });
      inFlightEvaluations.set(requestHash, promise);
    }

    const result = await promise;
    return res.json(result);
  } catch (err) {
    const parsed = parseGeminiError(err);
    if (parsed.retryAfterMs) {
      res.setHeader("Retry-After", String(Math.ceil(parsed.retryAfterMs / 1000)));
    }
    return res.status(parsed.status).json({
      error: parsed.userMessage,
      code: parsed.code,
      retryable: parsed.retryable,
      isRateLimited: parsed.isRateLimited,
      isHardQuota: parsed.isHardQuota,
    });
  }
});

// Low-latency streaming TTS for Setup preview & Scorecard "Hear voice" with 429 backoff
app.post("/api/tts/stream", async (req, res) => {
  try {
    const { text, language } = req.body ?? {};
    if (typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ error: "Text is required for speech synthesis." });
    }
    const langCode = LANGUAGE_TO_BCP47[language] || "en-US";
    const clippedText = text.trim().slice(0, 1400);

    const stream = await withExponentialBackoff(
      () =>
        liveAi.interactions.create({
          model: TTS_MODEL,
          input: [
            {
              type: "text",
              text: clippedText,
              annotations: [
                {
                  type: "speech_metadata",
                  style: BOLD_CLASSY_FEMALE_STYLE,
                },
              ],
            },
          ],
          response_format: { type: "audio" },
          generation_config: {
            speech_config: [
              {
                language: langCode,
                voice: "Kore",
              },
            ],
          },
          stream: true,
          store: false,
        }),
      2,
    );

    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Audio-Sample-Rate", "24000");

    for await (const event of stream) {
      if (event.event_type === "step.delta" && event.delta.type === "audio" && event.delta.data) {
        const chunk = Buffer.from(event.delta.data, "base64");
        if (chunk.length > 0) {
          res.write(chunk);
        }
      }
    }
    res.end();
  } catch (err) {
    const parsed = parseGeminiError(err);
    if (!res.headersSent) {
      return res.status(parsed.status).json({
        error: parsed.userMessage,
        code: parsed.code,
        retryable: parsed.retryable,
      });
    }
    res.end();
  }
});

async function startServer() {
  const isProduction = process.env.NODE_ENV === "production";
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: "/ws/live" });

  wss.on("connection", (clientWs) => {
    let sessionPromise: Promise<Awaited<ReturnType<typeof liveAi.live.connect>>> | null = null;
    let closed = false;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (sessionPromise) {
        sessionPromise
          .then((session) => {
            try {
              session.close();
            } catch {
              // ignore close errors
            }
          })
          .catch(() => {});
        sessionPromise = null;
      }
    };

    clientWs.on("message", async (raw) => {
      let msg: {
        type?: string;
        data?: string;
        text?: string;
        config?: Record<string, unknown>;
        resumeHistory?: Array<{ question: string; answer: string }>;
      };
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === "start" && !sessionPromise) {
        const cfg = (msg.config || {}) as {
          type?: string;
          level?: string;
          language?: string;
          role?: string;
          candidateName?: string;
          background?: string;
          totalQuestions?: number;
        };
        const safeLang =
          typeof cfg.language === "string" && LANGUAGE_TO_BCP47[cfg.language]
            ? cfg.language
            : "English";
        const resumeHistory = Array.isArray(msg.resumeHistory) ? msg.resumeHistory : [];
        const isResume = resumeHistory.length > 0;

        sessionPromise = liveAi.live.connect({
          model: LIVE_MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: buildLiveSystemInstruction(cfg, resumeHistory),
          },
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              if (closed) return;
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                safeSend(clientWs, {
                  type: "userTranscript",
                  text: content.inputTranscription.text,
                });
              }
              if (content?.outputTranscription?.text) {
                safeSend(clientWs, {
                  type: "aiTranscript",
                  text: content.outputTranscription.text,
                });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend(clientWs, { type: "audio", data: part.inlineData.data });
                }
              }
              if (content?.interrupted) {
                safeSend(clientWs, { type: "interrupted" });
              }
              if (content?.turnComplete) {
                safeSend(clientWs, { type: "turnComplete" });
              }
            },
            onerror: (err: unknown) => {
              if (closed) return;
              const parsed = parseGeminiError(err);
              safeSend(clientWs, {
                type: "error",
                code: parsed.code,
                retryable: parsed.retryable,
                message: parsed.userMessage,
              });
            },
            onclose: () => {
              if (!closed) {
                safeSend(clientWs, { type: "closed" });
                cleanup();
              }
            },
          },
        });

        try {
          const session = await sessionPromise;
          if (closed) {
            session.close();
            return;
          }
          safeSend(clientWs, { type: "ready", resumed: isResume });

          if (!isResume) {
            session.sendRealtimeInput({
              text: `Begin the interview now in ${safeLang}. Give a crisp, poised 1-sentence welcome and immediately ask Question 1.`,
            });
          } else {
            // Do NOT restart or ask a new question when resuming from a brief failure
            session.sendRealtimeInput({
              text: `The brief connection issue is resolved. Acknowledge briefly in 1 short sentence in ${safeLang} that you are still here, and invite the candidate to continue their current answer—do NOT repeat or invent a new question.`,
            });
          }
        } catch (err) {
          const parsed = parseGeminiError(err);
          safeSend(clientWs, {
            type: "error",
            code: parsed.code,
            retryable: parsed.retryable,
            message: parsed.userMessage,
          });
          cleanup();
        }
        return;
      }

      if (msg.type === "audio" && msg.data && sessionPromise) {
        sessionPromise
          .then((session) => {
            if (!closed) {
              session.sendRealtimeInput({
                audio: { data: msg.data!, mimeType: "audio/pcm;rate=16000" },
              });
            }
          })
          .catch(() => {});
        return;
      }

      if (msg.type === "text" && msg.text && sessionPromise) {
        sessionPromise
          .then((session) => {
            if (!closed) {
              session.sendRealtimeInput({ text: msg.text! });
            }
          })
          .catch(() => {});
        return;
      }

      if (msg.type === "end") {
        cleanup();
      }
    });

    clientWs.on("close", cleanup);
    clientWs.on("error", cleanup);
  });

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Synterview live server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
