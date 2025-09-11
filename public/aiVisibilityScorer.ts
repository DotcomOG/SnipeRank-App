/**
 * SnipeRank vNext — AI Visibility Scoring (Drop-in)
 * --------------------------------------------------
 * Deterministic scoring for AI-driven visibility.
 *
 * Outputs:
 *  - band (1–10)      → public badge
 *  - raw (0–100)      → internal/tooltip
 *  - subscores        → presence / citations / answerability / technical
 *  - notes            → human-readable hints on why score looks like this
 *
 * Core rules:
 *  - Presence across engines = 55 pts
 *  - Citation quality        = 20 pts
 *  - Answerability           = 15 pts
 *  - Technical baseline      = 10 pts
 *
 * Caps:
 *  - No mentions in ANY engine → cap final at 49
 *  - Mentioned in EXACTLY 1 engine AND no external citations → cap at 59
 *
 * Bonus:
 *  - If any high-authority external citation (authority_score ≥ 0.85) WITH tld bonus → +5 (max 100)
 *
 * Self-citations (same domain as audited) count at 25% of external value.
 *
 * Non-linear mapping raw→band:
 *   0–29:1, 30–39:2, 40–44:3, 45–49:4, 50–54:5, 55–59:6, 60–69:7, 70–79:8, 80–89:9, 90–100:10
 */

export type EngineId = "chatgpt" | "perplexity" | "gemini" | "claude" | "other";

export interface EnginePresence {
  engine: EngineId;
  /** Whether the site/domain was mentioned by this engine for the tested prompts */
  mentioned: boolean;
  /** Optional count of distinct mentions across prompts (not required for scoring v1) */
  mentionCount?: number;
}

export interface Citation {
  /** Full URL cited by the engine or included by the LLM */
  url: string;
  /** Root domain extracted from the URL, e.g., example.com */
  domain: string;
  /** Is this citation external vs. the audited domain? */
  isExternal: boolean;
  /**
   * 0–1 rough authority score (you can derive via heuristics:
   *  - domain age/DR proxy
   *  - editorial sites/media/gov/edu boost
   *  - or keep a static mapping during MVP)
   */
  authority_score: number; // 0..1
  /**
   * TLD bonus category:
   *  - "none" → 0
   *  - "edu"|"gov"|"media" → adds 5–10% boost on the per-cite base before compress
   */
  tld_bonus?: "none" | "edu" | "gov" | "media";
}

export interface AnswerabilityChecks {
  has_faq_block: boolean;
  has_faq_schema: boolean; // FAQPage schema in ld+json
  has_explicit_entities: boolean; // named entities aligned to target topic appear in H1/H2/intro
  h1_h2_present: boolean; // presence/quality of H1/H2 (baseline structure)
}

export interface TechnicalChecks {
  indexable_ok: boolean;     // robots/meta allow indexing
  canonical_ok: boolean;     // self-referencing or correct canonical
  title_h1_present: boolean; // title + H1 exist
  basic_perf_ok: boolean;    // coarse grade (e.g., Lighthouse "OK")
}

export interface ScoreInput {
  /** The audited domain (used to detect self-citations) */
  auditedDomain: string;

  /** Presence by engine (at least one engine entry recommended) */
  engines: EnginePresence[];

  /** Citations gathered (Perplexity natively; other engines via prompted inclusion) */
  citations: Citation[];

  /** On-page answerability checks */
  answerability: AnswerabilityChecks;

  /** Technical baseline checks */
  technical: TechnicalChecks;

  /**
   * Optional engine weights that sum to ~1.0. If omitted, defaults used.
   * Example:
   * {
   *   chatgpt: 0.40,
   *   perplexity: 0.35,
   *   gemini: 0.15,
   *   claude: 0.10
   * }
   */
  engineWeights?: Partial<Record<EngineId, number>>;
}

export interface ScoreOutput {
  band: number; // 1..10
  raw: number;  // 0..100
  subscores: {
    presence: number;      // 0..55
    citations: number;     // 0..20
    answerability: number; // 0..15
    technical: number;     // 0..10
  };
  notes: string[];
}

// ------------------------- Configuration -------------------------

const DEFAULT_ENGINE_WEIGHTS: Record<EngineId, number> = {
  chatgpt: 0.40,
  perplexity: 0.35,
  gemini: 0.15,
  claude: 0.10,
  other: 0.00, // can extend later; don't count "other" by default
};

const MAX_PRESENCE = 55;
const MAX_CITATIONS = 20;
const MAX_ANSWERABILITY = 15;
const MAX_TECH = 10;

const HIGH_AUTHORITY_THRESHOLD = 0.85; // 0..1
const TLD_BONUS_MAP: Record<NonNullable<Citation["tld_bonus"]>, number> = {
  none: 0,
  edu: 0.10,   // +10% of base
  gov: 0.10,   // +10% of base
  media: 0.05, // +5% of base (adjust as you learn)
};

// ------------------------- Helpers -------------------------

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function round(n: number, decimals = 0): number {
  const p = Math.pow(10, decimals);
  return Math.round(n * p) / p;
}

function normalizeEngineWeights(weights?: Partial<Record<EngineId, number>>): Record<EngineId, number> {
  const merged: Record<EngineId, number> = { ...DEFAULT_ENGINE_WEIGHTS, ...(weights || {}) } as any;
  const sum = Object.values(merged).reduce((a, b) => a + b, 0);
  if (sum <= 0) return DEFAULT_ENGINE_WEIGHTS;
  const normalized: Record<EngineId, number> = { chatgpt: 0, perplexity: 0, gemini: 0, claude: 0, other: 0 };
  (Object.keys(merged) as EngineId[]).forEach(k => {
    normalized[k] = merged[k] / sum;
  });
  return normalized;
}

function isHighAuthorityExternal(c: Citation): boolean {
  const bonus = TLD_BONUS_MAP[c.tld_bonus ?? "none"] || 0;
  return c.isExternal && c.authority_score >= HIGH_AUTHORITY_THRESHOLD && bonus > 0;
}

function mapRawToBand(raw: number): number {
  // Non-linear bands to spread the middle and keep invisibles low.
  if (raw <= 29) return 1;
  if (raw <= 39) return 2;
  if (raw <= 44) return 3;
  if (raw <= 49) return 4;
  if (raw <= 54) return 5;
  if (raw <= 59) return 6;
  if (raw <= 69) return 7;
  if (raw <= 79) return 8;
  if (raw <= 89) return 9;
  return 10; // 90–100
}

// ------------------------- Subscore Calculations -------------------------

function computePresencePoints(engines: EnginePresence[], weights: Record<EngineId, number>): { points: number; notes: string[]; mentionedCount: number } {
  let presenceRaw = 0;
  let mentionEngines = 0;
  const notes: string[] = [];

  engines.forEach(e => {
    const w = weights[e.engine] ?? 0;
    if (e.mentioned) {
      presenceRaw += 1 * w;
      mentionEngines += 1;
    }
  });

  const points = Math.round(presenceRaw * MAX_PRESENCE);
  if (mentionEngines === 0) notes.push("No mentions detected across AI engines");
  else notes.push(`Mentioned in ${mentionEngines} engine(s)`);

  return { points, notes, mentionedCount: mentionEngines };
}

function computeCitationPoints(auditedDomain: string, citations: Citation[]): { points: number; notes: string[]; externalCount: number; hasHighAuthorityBonus: boolean } {
  const notes: string[] = [];
  // Score external citations first; self-cites at 25% weight.
  const perCiteScores: number[] = [];
  const perSelfCiteScores: number[] = [];

  for (const c of citations) {
    // Base = 60 * authority_score (0..60)
    const base = 60 * clamp(c.authority_score, 0, 1);
    const tldBonusPct = TLD_BONUS_MAP[c.tld_bonus ?? "none"] || 0;
    const boosted = base + base * tldBonusPct; // small lift for edu/gov/media

    // Compress to per-cite max via /6 → theoretical max ~10
    const perCite = clamp(boosted / 6, 0, 20);

    if (c.isExternal && c.domain !== auditedDomain) {
      perCiteScores.push(perCite);
    } else {
      perSelfCiteScores.push(perCite * 0.25);
    }
  }

  // Take top 5 external to avoid farming low-value cites
  perCiteScores.sort((a, b) => b - a);
  const topExternal = perCiteScores.slice(0, 5);
  const externalSum = topExternal.reduce((a, b) => a + b, 0);

  // Add self-cites (already discounted)
  const selfSum = perSelfCiteScores.reduce((a, b) => a + b, 0);

  const raw = externalSum + selfSum;
  const points = Math.min(MAX_CITATIONS, Math.round(raw));
  const externalCount = topExternal.length;

  if (externalCount === 0) notes.push("No external citations detected");
  else notes.push(`External citations considered: ${externalCount}`);

  const hasHighAuthorityBonus = citations.some(isHighAuthorityExternal);
  if (hasHighAuthorityBonus) notes.push("High-authority external citation found");

  return { points, notes, externalCount, hasHighAuthorityBonus };
}

function computeAnswerabilityPoints(a: AnswerabilityChecks): { points: number; notes: string[] } {
  let pts = 0;
  const notes: string[] = [];

  if (a.has_faq_block) { pts += 8; notes.push("FAQ/Q&A section present"); }
  else notes.push("No FAQ/Q&A section");

  if (a.has_faq_schema) { pts += 4; notes.push("FAQ schema detected"); }
  else notes.push("Missing FAQ schema");

  if (a.has_explicit_entities) { pts += 3; notes.push("Entities explicit in headings/intro"); }
  else notes.push("Entities not explicit in headings/intro");

  if (!a.h1_h2_present) notes.push("Missing or weak H1/H2 structure");

  pts = clamp(pts, 0, MAX_ANSWERABILITY);
  return { points: pts, notes };
}

function computeTechnicalPoints(t: TechnicalChecks): { points: number; notes: string[] } {
  let pts = 0;
  const notes: string[] = [];

  if (t.indexable_ok) { pts += 3; } else notes.push("Indexability issues (robots/meta)");
  if (t.canonical_ok) { pts += 3; } else notes.push("Canonical tag issues");
  if (t.title_h1_present) { pts += 2; } else notes.push("Missing <title> or <h1>");
  if (t.basic_perf_ok) { pts += 2; } else notes.push("Performance below baseline");

  pts = clamp(pts, 0, MAX_TECH);
  return { points: pts, notes };
}

// ------------------------- Main API -------------------------

export function scoreAiVisibility(input: ScoreInput): ScoreOutput {
  const notes: string[] = [];

  const weights = normalizeEngineWeights(input.engineWeights);

  // Presence
  const presence = computePresencePoints(input.engines, weights);
  // Citations
  const citation = computeCitationPoints(input.auditedDomain, input.citations);
  // Answerability
  const answerability = computeAnswerabilityPoints(input.answerability);
  // Technical
  const technical = computeTechnicalPoints(input.technical);

  // Combine
  let rawTotal = presence.points + citation.points + answerability.points + technical.points;
  rawTotal = clamp(rawTotal, 0, 100);

  // Caps based on presence/citations
  if (presence.mentionedCount === 0) {
    rawTotal = Math.min(rawTotal, 49);
    notes.push("Cap applied: no mentions across engines (max 49)");
  } else if (presence.mentionedCount === 1 && citation.externalCount === 0) {
    rawTotal = Math.min(rawTotal, 59);
    notes.push("Cap applied: mentioned in only 1 engine and no external citations (max 59)");
  }

  // Bonus for high-authority external citation with TLD bonus
  if (citation.hasHighAuthorityBonus) {
    const prior = rawTotal;
    rawTotal = Math.min(100, rawTotal + 5);
    if (rawTotal > prior) notes.push("Bonus: +5 for high-authority external citation");
  }

  const rawRounded = round(rawTotal, 0);
  const band = mapRawToBand(rawRounded);

  // Collate notes with subscore notes (prioritize most useful)
  const allNotes = [
    ...presence.notes,
    ...citation.notes,
    ...answerability.notes,
    ...technical.notes,
    ...notes,
  ];

  return {
    band,
    raw: rawRounded,
    subscores: {
      presence: presence.points,
      citations: citation.points,
      answerability: answerability.points,
      technical: technical.points,
    },
    notes: dedupeNotes(allNotes).slice(0, 10), // keep it readable
  };
}

function dedupeNotes(arr: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const n of arr) {
    const key = n.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(n);
    }
  }
  return out;
}

// ------------------------- Example (remove in prod) -------------------------
// Uncomment to quick-test locally:
// (ts-node aiVisibilityScoring.ts)
// if (require.main === module) {
//   const demo = scoreAiVisibility({
//     auditedDomain: "example.com",
//     engines: [
//       { engine: "chatgpt", mentioned: true },
//       { engine: "perplexity", mentioned: false },
//       { engine: "gemini", mentioned: false },
//       { engine: "claude", mentioned: false },
//     ],
//     citations: [
//       { url: "https://nytimes.com/...", domain: "nytimes.com", isExternal: true, authority_score: 0.92, tld_bonus: "media" },
//       { url: "https://example.com/about", domain: "example.com", isExternal: false, authority_score: 0.6, tld_bonus: "none" },
//     ],
//     answerability: {
//       has_faq_block: true,
//       has_faq_schema: false,
//       has_explicit_entities: true,
//       h1_h2_present: true,
//     },
//     technical: {
//       indexable_ok: true,
//       canonical_ok: true,
//       title_h1_present: true,
//       basic_perf_ok: false,
//     },
//   });
//   console.log(demo);
// }
