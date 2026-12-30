import { ExperienceLevel, InterviewConfig, InterviewLanguage, InterviewType } from "./types";

export const INTERVIEW_TYPE_OPTIONS: Array<{
  id: InterviewType;
  title: string;
  description: string;
}> = [
  { id: "HR", title: "HR", description: "Behaviour, motivation, culture fit" },
  { id: "Technical", title: "Technical", description: "Coding, engineering, AI, systems" },
  { id: "Managerial", title: "Managerial", description: "Leadership, conflict, delivery" },
  { id: "Academic", title: "Academic", description: "PhD / Masters admission panels" },
];

export const EXPERIENCE_LEVELS: ExperienceLevel[] = [
  "Entry-level",
  "Intermediate",
  "Senior",
];

export const LANGUAGE_OPTIONS: Array<{
  id: InterviewLanguage;
  label: string;
  bcp47: string;
  previewLine: string;
}> = [
  {
    id: "English",
    label: "English",
    bcp47: "en-US",
    previewLine:
      "Good evening. Settle in and speak to me like a peer. I will ask five sharp, adaptive questions tailored to your role—starting with the problem you are proudest of solving.",
  },
  {
    id: "Hindi",
    label: "हिंदी Hindi",
    bcp47: "hi-IN",
    previewLine:
      "नमस्कार। आराम से बैठिए और पूरे आत्मविश्वास के साथ बात कीजिए। मैं आपके रोल के अनुसार पाँच सटीक सवाल पूछूँगी।",
  },
  {
    id: "Telugu",
    label: "తెలుగు Telugu",
    bcp47: "te-IN",
    previewLine:
      "నమస్కారం. ఆత్మవిశ్వాసంతో, ప్రశాంతంగా సమాధానం ఇవ్వండి. మీ పాత్రకు తగినట్లుగా నేను ఐదు ముఖ్యమైన ప్రశ్నలను అడుగుతాను.",
  },
];

export const DEFAULT_INTERVIEW_CONFIG: InterviewConfig = {
  type: "Technical",
  level: "Entry-level",
  language: "English",
  mode: "voice",
  role: "",
  candidateName: "",
  background: "",
  totalQuestions: 5,
};

export function formatTimeMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
