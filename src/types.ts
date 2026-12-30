export type ViewMode = "setup" | "interview" | "report" | "history";

export type InterviewType = "HR" | "Technical" | "Managerial" | "Academic";

export type ExperienceLevel = "Entry-level" | "Intermediate" | "Senior";

export type InterviewLanguage = "English" | "Hindi" | "Telugu";

export type InteractionMode = "voice" | "text";

export interface InterviewConfig {
  type: InterviewType;
  level: ExperienceLevel;
  language: InterviewLanguage;
  mode: InteractionMode;
  role: string;
  candidateName: string;
  background: string;
  totalQuestions: number;
}

export interface TranscriptEntry {
  id: string;
  questionNumber: number;
  greetingOrAck: string;
  question: string;
  focusArea: string;
  answer: string;
  skipped: boolean;
  askedAtSeconds: number;
  answeredAtSeconds: number | null;
}

export interface RubricScores {
  communication: number;
  domainKnowledge: number;
  confidence: number;
  relevance: number;
  clarity: number;
  // Optional legacy keys for older locally saved sessions
  depth?: number;
  structure?: number;
  presence?: number;
  conciseness?: number;
}

export interface DimensionNotes {
  communication: string;
  domainKnowledge: string;
  confidence: string;
  relevance: string;
  clarity: string;
}

export interface RecommendedTopic {
  topic: string;
  priority: "High" | "Medium" | "Low";
  rationale: string;
}

export interface QuestionReview {
  questionIndex: number;
  score: number;
  critique: string;
  improvedAnswer: string;
}

export interface EvaluationReport {
  overallScore: number;
  verdict: string;
  executiveSummary: string;
  rubric: RubricScores;
  dimensionNotes?: DimensionNotes;
  strengths: string[];
  improvements: string[];
  questionReviews: QuestionReview[];
  recommendedTopics?: RecommendedTopic[];
}

export interface SavedSession {
  id: string;
  createdAt: string;
  durationSeconds: number;
  config: InterviewConfig;
  transcript: TranscriptEntry[];
  report: EvaluationReport | null;
}
