import { formatTimeMMSS } from "../constants";
import { SavedSession } from "../types";

interface ExportDimension {
  key: "communication" | "domainKnowledge" | "confidence" | "relevance" | "clarity";
  label: string;
  score: number;
  note: string;
}

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getScoreHex(score: number): string {
  if (score < 45) return "#B43B32";
  if (score < 72) return "#9E6E3B";
  return "#1F7A4C";
}

function getPriorityHex(priority: string): string {
  const lower = priority.toLowerCase();
  if (lower.includes("high")) return "#B43B32";
  if (lower.includes("medium")) return "#9E6E3B";
  return "#1F7A4C";
}

function buildRadarSvg(dimensions: ExportDimension[]): string {
  const size = 290;
  const cx = size / 2;
  const cy = size / 2 + 4;
  const radius = 88;
  const levels = [25, 50, 75, 100];
  const angleStep = (Math.PI * 2) / dimensions.length;

  const getPoint = (index: number, value: number) => {
    const angle = -Math.PI / 2 + index * angleStep;
    const r = (Math.max(0, Math.min(100, value)) / 100) * radius;
    return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
  };

  const gridPolygons = levels
    .map((lvl) => {
      const pts = dimensions
        .map((_, i) => {
          const p = getPoint(i, lvl);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        })
        .join(" ");
      return `<polygon points="${pts}" fill="none" stroke="#DCD3C7" stroke-width="1" />`;
    })
    .join("");

  const axisLines = dimensions
    .map((_, i) => {
      const outer = getPoint(i, 100);
      return `<line x1="${cx}" y1="${cy}" x2="${outer.x.toFixed(1)}" y2="${outer.y.toFixed(1)}" stroke="#DCD3C7" stroke-width="1" />`;
    })
    .join("");

  const ticks = [0, 25, 50, 75, 100]
    .map((tick) => {
      const y = cy - (tick / 100) * radius;
      return `<text x="${cx + 5}" y="${(y + 3).toFixed(1)}" fill="#7A7065" font-size="9" font-family="IBM Plex Mono, monospace">${tick}</text>`;
    })
    .join("");

  const dataPoints = dimensions.map((d, i) => getPoint(i, d.score));
  const polygonStr = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const dots = dataPoints
    .map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2" fill="#B37D43" />`)
    .join("");

  const labels = dimensions
    .map((d, i) => {
      const angle = -Math.PI / 2 + i * angleStep;
      const labelR = radius + 24;
      const lx = cx + labelR * Math.cos(angle);
      const ly = cy + labelR * Math.sin(angle);
      const anchor =
        Math.abs(Math.cos(angle)) < 0.2
          ? "middle"
          : Math.cos(angle) > 0
            ? "start"
            : "end";
      return `<text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${anchor}" fill="#2E251E" font-size="10.5" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(d.label)}</text>`;
    })
    .join("");

  return `<svg viewBox="0 0 ${size} ${size}" width="300" height="300" role="img" aria-label="Competency Profile Radar Chart" style="max-width:100%;height:auto;display:block;margin:0 auto;">
    ${gridPolygons}
    ${axisLines}
    ${ticks}
    <polygon points="${polygonStr}" fill="rgba(196,143,82,0.22)" stroke="#B37D43" stroke-width="2" stroke-linejoin="round" />
    ${dots}
    ${labels}
  </svg>`;
}

export function buildReportFilename(session: SavedSession): string {
  const rawRole = session.config.role || `${session.config.type}-interview`;
  const slug = rawRole
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "interview";
  const datePart = new Date(session.createdAt).toISOString().slice(0, 10);
  return `synterview-report-${slug}-${datePart}.html`;
}

export function buildReportHtml(session: SavedSession): string {
  const report = session.report;
  if (!report) return "";

  const r = report.rubric;
  const notes = report.dimensionNotes;
  const dimensions: ExportDimension[] = [
    {
      key: "communication",
      label: "Communication",
      score: r.communication ?? r.presence ?? report.overallScore,
      note: notes?.communication || "Assessed from spoken clarity and conversational tone.",
    },
    {
      key: "domainKnowledge",
      label: "Domain Knowledge",
      score: r.domainKnowledge ?? r.depth ?? report.overallScore,
      note: notes?.domainKnowledge || "Assessed from accuracy and depth on role fundamentals.",
    },
    {
      key: "confidence",
      label: "Confidence",
      score: r.confidence ?? r.presence ?? report.overallScore,
      note: notes?.confidence || "Assessed from poise, steadiness, and conviction.",
    },
    {
      key: "relevance",
      label: "Relevance",
      score: r.relevance ?? r.structure ?? report.overallScore,
      note: notes?.relevance || "Assessed from how directly responses addressed each prompt.",
    },
    {
      key: "clarity",
      label: "Clarity",
      score: r.clarity ?? r.conciseness ?? report.overallScore,
      note: notes?.clarity || "Assessed from logical structure and concise phrasing.",
    },
  ];

  const title = session.config.role || `${session.config.type} Interview`;
  const formattedDate = new Date(session.createdAt).toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const candidateLabel = session.config.candidateName.trim() || "You";
  const strengths = report.strengths?.length
    ? report.strengths
    : ["None demonstrated in this session."];
  const improvements = report.improvements?.length
    ? report.improvements
    : ["Continue practicing concise, structured answers."];
  const recommendedTopics = report.recommendedTopics || [];

  const barsHtml = dimensions
    .map((d) => {
      const pct = Math.max(0, Math.min(100, d.score));
      const barWidth = pct > 0 ? Math.max(2, pct) : 0;
      return `
      <div class="bar-row">
        <div class="bar-label">${escapeHtml(d.label)}</div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${barWidth}%;"></div>
        </div>
        <div class="bar-score">${escapeHtml(d.score)}</div>
      </div>`;
    })
    .join("");

  const notesHtml = dimensions
    .map(
      (d) => `
      <div class="note-row">
        <span class="note-label">${escapeHtml(d.label)}</span>
        <span class="note-text">${escapeHtml(d.note)}</span>
      </div>`,
    )
    .join("");

  const strengthsHtml = strengths
    .map(
      (item, idx) => `
      <li class="list-item">
        <span class="list-num green">${String(idx + 1).padStart(2, "0")}.</span>
        <span>${escapeHtml(item)}</span>
      </li>`,
    )
    .join("");

  const improvementsHtml = improvements
    .map(
      (item, idx) => `
      <li class="list-item">
        <span class="list-num bronze">${String(idx + 1).padStart(2, "0")}.</span>
        <span>${escapeHtml(item)}</span>
      </li>`,
    )
    .join("");

  const qaHtml = session.transcript
    .map((entry, idx) => {
      const review = report.questionReviews.find((item) => item.questionIndex === idx);
      const scoreHtml = review
        ? `<span class="qa-score" style="color:${getScoreHex(review.score)};">${escapeHtml(review.score)}/100</span>`
        : "";
      const answerHtml = entry.skipped
        ? `<em class="muted">Skipped</em>`
        : escapeHtml(entry.answer);
      return `
      <div class="qa-item">
        <div class="qa-head">
          <div>
            <div class="mono-meta">Question ${escapeHtml(entry.questionNumber)} · ${escapeHtml(entry.focusArea)}</div>
            <div class="qa-question">${escapeHtml(entry.question)}</div>
          </div>
          ${scoreHtml}
        </div>
        <div class="qa-body">
          <div class="qa-block">
            <div class="qa-label">Your Response</div>
            <p>${answerHtml}</p>
          </div>
          ${
            review?.critique
              ? `<div class="qa-block">
                  <div class="qa-label">Evaluator Feedback</div>
                  <p>${escapeHtml(review.critique)}</p>
                </div>`
              : ""
          }
          ${
            review?.improvedAnswer
              ? `<div class="qa-block">
                  <div class="qa-label bronze">Suggested Improvement</div>
                  <p>${escapeHtml(review.improvedAnswer)}</p>
                </div>`
              : ""
          }
        </div>
      </div>`;
    })
    .join("");

  const topicsSectionHtml = recommendedTopics.length
    ? `
    <section class="card">
      <h2>Recommended Topics to Practice</h2>
      <table>
        <thead>
          <tr>
            <th>Topic</th>
            <th>Priority</th>
            <th>Focus Rationale</th>
          </tr>
        </thead>
        <tbody>
          ${recommendedTopics
            .map(
              (item) => `
            <tr>
              <td class="strong">${escapeHtml(item.topic)}</td>
              <td class="strong" style="color:${getPriorityHex(item.priority)};white-space:nowrap;">${escapeHtml(item.priority)}</td>
              <td class="muted">${escapeHtml(item.rationale)}</td>
            </tr>`,
            )
            .join("")}
        </tbody>
      </table>
    </section>`
    : "";

  const transcriptHtml = session.transcript
    .map(
      (entry) => `
      <div class="bubble interviewer">
        <div class="bubble-head">
          <span class="speaker">Synterview · Interviewer</span>
          <span class="timestamp">${escapeHtml(formatTimeMMSS(entry.askedAtSeconds))}</span>
        </div>
        <p>${escapeHtml(entry.question)}</p>
      </div>
      ${
        entry.answer || entry.skipped
          ? `<div class="bubble candidate">
              <div class="bubble-head">
                <span class="speaker">${escapeHtml(candidateLabel)} · Candidate</span>
                <span class="timestamp">${escapeHtml(formatTimeMMSS(entry.answeredAtSeconds ?? entry.askedAtSeconds))}</span>
              </div>
              <p>${entry.skipped ? '<em class="muted">Skipped</em>' : escapeHtml(entry.answer)}</p>
            </div>`
          : ""
      }`,
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Synterview Report — ${escapeHtml(title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Noto+Sans+Devanagari:wght@400;500;600&family=Noto+Sans+Telugu:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 32px 20px 60px;
      background: #FAF7F2;
      color: #1A1410;
      font-family: "Plus Jakarta Sans", "Noto Sans Telugu", "Noto Sans Devanagari", system-ui, sans-serif;
      line-height: 1.55;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .container { max-width: 960px; margin: 0 auto; }
    .toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 24px;
      padding-bottom: 14px;
      border-bottom: 1px solid #E3DACE;
    }
    .brand { font-weight: 700; font-size: 16px; letter-spacing: -0.02em; color: #1A1410; display: flex; align-items: center; gap: 10px; }
    .brand-dot {
      width: 22px; height: 22px; border-radius: 999px;
      background: radial-gradient(circle at 34% 28%, #FFF1D6 0%, #E6BE8A 35%, #9C6432 82%, #4E2E14 100%);
      display: inline-block;
    }
    .print-btn {
      background: #1A1410; color: #FAF7F2; border: none; border-radius: 999px;
      padding: 8px 18px; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .print-btn:hover { background: #362B22; }
    header.report-head { margin-bottom: 24px; }
    h1 { margin: 0; font-size: 32px; letter-spacing: -0.03em; line-height: 1.15; }
    .meta { margin: 6px 0 0; font-size: 13px; color: #6E6256; }
    .card {
      background: #FFFFFF;
      border: 1px solid #E5DCD0;
      border-radius: 16px;
      padding: 24px;
      margin-bottom: 18px;
      break-inside: avoid;
    }
    h2 { margin: 0 0 4px; font-size: 16px; font-weight: 700; color: #1A1410; }
    .sub { margin: 0 0 16px; font-size: 12px; color: #7A6E61; }
    .eyebrow {
      display: block; font-family: "IBM Plex Mono", monospace;
      font-size: 10px; letter-spacing: 0.16em; text-transform: uppercase; color: #9E6E3B;
      font-weight: 600;
    }
    .hero-grid { display: grid; grid-template-columns: 220px 1fr; gap: 24px; align-items: center; }
    .hero-score-col { border-right: 1px solid #E8DFD4; padding-right: 20px; }
    .score-num { font-size: 48px; font-weight: 700; letter-spacing: -0.04em; line-height: 1; margin-top: 8px; }
    .score-denom { font-family: "IBM Plex Mono", monospace; font-size: 16px; color: #8A7D70; margin-left: 4px; }
    .verdict { margin-top: 6px; font-size: 13px; font-weight: 600; }
    .summary { margin: 8px 0 0; font-size: 14.5px; color: #2E251E; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-bottom: 18px; }
    .grid-2 .card { margin-bottom: 0; }
    .bar-row { display: grid; grid-template-columns: 130px 1fr 32px; gap: 12px; align-items: center; margin-bottom: 12px; }
    .bar-label { font-size: 12px; font-weight: 500; color: #3D3229; text-align: right; }
    .bar-track { height: 14px; background: #F1EBE2; border-radius: 4px; overflow: hidden; }
    .bar-fill { height: 100%; background: #C48F52; border-radius: 4px; }
    .bar-score { font-family: "IBM Plex Mono", monospace; font-size: 11px; color: #5C5045; text-align: right; }
    .notes { margin-top: 16px; padding-top: 14px; border-top: 1px solid #ECE3D8; }
    .note-row { display: flex; justify-content: space-between; gap: 16px; font-size: 12px; margin-bottom: 8px; }
    .note-label { font-weight: 600; color: #1A1410; white-space: nowrap; }
    .note-text { color: #5E5348; text-align: right; }
    .clean-list { list-style: none; padding: 0; margin: 12px 0 0; }
    .list-item { display: flex; gap: 10px; padding: 10px 0; border-top: 1px solid #F0E8DE; font-size: 13.5px; color: #2B221B; }
    .list-item:first-child { border-top: none; }
    .list-num { font-family: "IBM Plex Mono", monospace; font-size: 11.5px; font-weight: 600; padding-top: 2px; flex-shrink: 0; }
    .green { color: #1F7A4C; }
    .bronze { color: #9E6E3B; }
    .muted { color: #6E6256; }
    .strong { font-weight: 600; color: #1A1410; }
    .qa-item { padding: 16px 0; border-top: 1px solid #ECE3D8; break-inside: avoid; }
    .qa-item:first-of-type { border-top: none; padding-top: 8px; }
    .qa-head { display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; }
    .mono-meta { font-family: "IBM Plex Mono", monospace; font-size: 11px; color: #7A6E61; }
    .qa-question { font-size: 14.5px; font-weight: 600; color: #1A1410; margin-top: 4px; }
    .qa-score { font-family: "IBM Plex Mono", monospace; font-size: 12px; font-weight: 700; white-space: nowrap; }
    .qa-body { margin-top: 12px; background: #FAF7F2; border: 1px solid #E9E0D5; border-radius: 10px; padding: 14px 16px; }
    .qa-block { margin-bottom: 10px; }
    .qa-block:last-child { margin-bottom: 0; }
    .qa-label { font-size: 11px; font-weight: 600; color: #6E6256; margin-bottom: 3px; }
    .qa-block p { margin: 0; font-size: 13.5px; color: #261E18; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    th, td { text-align: left; padding: 10px 12px 10px 0; border-bottom: 1px solid #ECE3D8; vertical-align: top; }
    th { font-size: 11.5px; color: #7A6E61; font-weight: 600; }
    .bubble { padding: 12px 14px; border-radius: 10px; margin-bottom: 10px; border: 1px solid #E7DDD1; break-inside: avoid; }
    .bubble.interviewer { background: #FAF7F2; }
    .bubble.candidate { background: #F5ECE0; border-color: #DEC8AC; }
    .bubble-head { display: flex; justify-content: space-between; font-size: 11.5px; margin-bottom: 4px; }
    .speaker { font-weight: 700; color: #8A5D2E; }
    .timestamp { font-family: "IBM Plex Mono", monospace; color: #7A6E61; }
    .bubble p { margin: 0; font-size: 13.5px; color: #221B15; }
    @media (max-width: 720px) {
      .hero-grid, .grid-2 { grid-template-columns: 1fr; }
      .hero-score-col { border-right: none; border-bottom: 1px solid #E8DFD4; padding: 0 0 16px; }
      .note-row { flex-direction: column; gap: 2px; }
      .note-text { text-align: left; }
    }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .no-print { display: none !important; }
      .card { border-color: #D9D0C4; }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="toolbar no-print">
      <div class="brand"><span class="brand-dot"></span>synterview</div>
      <button type="button" class="print-btn" onclick="window.print()">Save as PDF / Print</button>
    </div>

    <header class="report-head">
      <span class="eyebrow">Interview Scorecard</span>
      <h1>${escapeHtml(title)}</h1>
      <p class="meta">
        ${escapeHtml(session.config.type)} · ${escapeHtml(session.config.level)} · ${escapeHtml(session.config.language)} · ${escapeHtml(formatTimeMMSS(session.durationSeconds))} · ${escapeHtml(formattedDate)}
      </p>
    </header>

    <section class="card">
      <div class="hero-grid">
        <div class="hero-score-col">
          <span class="eyebrow">Overall Performance</span>
          <div class="score-num">${escapeHtml(report.overallScore)}<span class="score-denom">/100</span></div>
          <div class="verdict" style="color:${getScoreHex(report.overallScore)};">${escapeHtml(report.verdict)}</div>
        </div>
        <div>
          <span class="eyebrow">Executive Summary</span>
          <p class="summary">${escapeHtml(report.executiveSummary)}</p>
        </div>
      </div>
    </section>

    <div class="grid-2">
      <section class="card">
        <h2>Competency Profile</h2>
        <p class="sub">Balance across core interview dimensions</p>
        ${buildRadarSvg(dimensions)}
      </section>

      <section class="card">
        <h2>Dimension Breakdown</h2>
        <p class="sub">Detailed evidence-based scores (0–100)</p>
        ${barsHtml}
        <div class="notes">${notesHtml}</div>
      </section>
    </div>

    <div class="grid-2">
      <section class="card">
        <h2>Key Strengths</h2>
        <ul class="clean-list">${strengthsHtml}</ul>
      </section>
      <section class="card">
        <h2>Areas Requiring Improvement</h2>
        <ul class="clean-list">${improvementsHtml}</ul>
      </section>
    </div>

    <section class="card">
      <h2>Question-by-Question Feedback</h2>
      <p class="sub">Review individual answers, targeted critiques, and concrete suggestions for improvement.</p>
      ${qaHtml}
    </section>

    ${topicsSectionHtml}

    <section class="card">
      <h2>Full Interview Transcript</h2>
      <p class="sub">Every spoken exchange from this session.</p>
      ${transcriptHtml}
    </section>
  </div>
</body>
</html>`;
}

export function downloadReportHtml(session: SavedSession): boolean {
  if (!session.report) return false;
  const html = buildReportHtml(session);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = buildReportFilename(session);
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}
