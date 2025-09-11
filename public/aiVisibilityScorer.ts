// public/aiVisibilityScorer.js
// Version: 1.0.0 (2025-09-11)

function clamp(n, min, max){ return Math.max(min, Math.min(max, n)); }

function bandFromRaw(raw){
  if (raw <= 29) return 1;
  if (raw <= 39) return 2;
  if (raw <= 44) return 3;
  if (raw <= 49) return 4;
  if (raw <= 54) return 5;
  if (raw <= 59) return 6;
  if (raw <= 69) return 7;
  if (raw <= 79) return 8;
  if (raw <= 89) return 9;
  return 10;
}

function isHighAuthorityDomain(domain, recognizedMedia){
  const d = domain.toLowerCase();
  if (d.endsWith(".gov") || d.endsWith(".edu")) return true;
  if (recognizedMedia.has(d)) return true;
  return false;
}

function scorePresence(engines){
  if (!engines.length) return 0;
  const mentionedCount = engines.filter(e => e.mentioned).length;
  const fraction = mentionedCount / engines.length;
  return Math.round(55 * fraction);
}

function scoreCitations(citations, recognizedMedia){
  const notes = [];
  if (!citations.length){
    notes.push("No citations detected in sampled answers");
    return { base: 0, hasHighAuthorityExternal: false, notes };
  }
  const seen = new Set();
  const uniq = citations.filter(c => {
    const key = `${c.url}::${c.domain}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const authWeight = a => (a === "high" ? 1.0 : a === "medium" ? 0.6 : 0.3);

  let extScore = 0;
  let selfScore = 0;
  let highAuthExternalSeen = false;

  for (const c of uniq){
    const w = authWeight(c.authority || "low");
    if (c.isExternal){
      extScore += w;
      if (isHighAuthorityDomain(c.domain, recognizedMedia)) highAuthExternalSeen = true;
    } else {
      selfScore += w * 0.25;
    }
  }

  const totalWeighted = extScore + selfScore;
  const k = 0.9;
  const base = Math.round(20 * (1 - Math.exp(-k * totalWeighted)));

  if (extScore === 0) notes.push("No external citations detected");
  if (selfScore > 0 && extScore === 0) notes.push("Only self-citations found (discounted at 25%)");
  if (highAuthExternalSeen) notes.push("High-authority external citation detected (.gov/.edu/media)");

  return { base, hasHighAuthorityExternal: highAuthExternalSeen, notes };
}

function scoreAnswerability(a){
  const notes = [];
  let raw = 0;
  if (a.hasFAQBlock) raw += 3.75; else notes.push("Add on-page FAQ/Q&A section");
  if (a.hasFAQSchema) raw += 3.75; else notes.push("Add FAQ schema (FAQPage/QAPage)");
  if (a.hasOtherSchema) raw += 3.75; else notes.push("Add relevant structured data (e.g., Article, Organization, Product)");
  if (a.entitiesInHeadings) raw += 3.75; else notes.push("Include explicit entities in headings (brand, product, org)");
  return { score: Math.round(raw), notes };
}

function scoreTechnical(t){
  const notes = [];
  let raw = 0;
  if (t.indexable) raw += 2.5; else notes.push("Ensure page is indexable (noindex/robots)");
  if (t.hasCanonical) raw += 2.5; else notes.push("Add a proper canonical link");
  if (t.hasTitleAndH1) raw += 2.5; else notes.push("Ensure both a clear <title> and <h1>");
  if (t.performanceOk) raw += 2.5; else notes.push("Improve basic performance (LCP/CLS)");
  return { score: Math.round(raw), notes };
}

export function computeAiVisibilityScore(input){
  const notes = [];
  const recognizedMedia = new Set(
    (input.recognizedMediaDomains ?? [
      "nytimes.com","bbc.com","theguardian.com","wsj.com","washingtonpost.com",
      "reuters.com","apnews.com","cnn.com","foxnews.com","bloomberg.com","forbes.com",
    ]).map(d => d.toLowerCase())
  );

  const presence = scorePresence(input.engines || []);
  const { base: citationsBase, hasHighAuthorityExternal, notes: citationNotes } =
    scoreCitations(input.citations || [], recognizedMedia);
  notes.push(...citationNotes);

  const { score: answerabilityScore, notes: answerabilityNotes } =
    scoreAnswerability(input.answerability || {});
  notes.push(...answerabilityNotes);

  const { score: technicalScore, notes: technicalNotes } =
    scoreTechnical(input.technical || {});
  notes.push(...technicalNotes);

  let baseRaw = clamp(presence + citationsBase + answerabilityScore + technicalScore, 0, 100);

  const bonus = hasHighAuthorityExternal ? 5 : 0;
  let rawWithBonus = clamp(baseRaw + bonus, 0, 100);

  const mentionedCount = (input.engines || []).filter(e => e.mentioned).length;
  const hasExternal = (input.citations || []).some(c => c.isExternal);

  if (mentionedCount === 0){
    rawWithBonus = Math.min(rawWithBonus, 49);
    notes.push("No mentions in tested AI engines (visibility cap applied at 49)");
  } else if (mentionedCount === 1 && !hasExternal){
    rawWithBonus = Math.min(rawWithBonus, 59);
    notes.push("Mentioned in 1 engine with no external citations (cap applied at 59)");
  }

  const rawFinal = Math.round(rawWithBonus);
  const band = bandFromRaw(rawFinal);
  const uniqueNotes = Array.from(new Set(notes));

  return {
    band,
    raw: rawFinal,
    subscores: {
      presence,
      citations: citationsBase,
      answerability: answerabilityScore,
      technical: technicalScore,
    },
    notes: uniqueNotes,
  };
}
