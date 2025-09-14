// public/aiVisibilityScorer.js
// Version: 2.0.0 - AI Visibility Scoring System

function calculateAIVisibilityScore(data) {
  // Initialize scores
  let presenceScore = 0;
  let citationsScore = 0;
  let answerabilityScore = 0;
  let technicalScore = 0;
  
  // 1. PRESENCE SCORING (55 points max)
  const mentionedEngines = data.engines.filter(e => e.mentioned).length;
  const totalEngines = data.engines.length;
  
  if (mentionedEngines === 0) {
    presenceScore = 0;
  } else if (mentionedEngines === 1) {
    presenceScore = 25;
  } else if (mentionedEngines === 2) {
    presenceScore = 40;
  } else if (mentionedEngines >= 3) {
    presenceScore = 55;
  }
  
  // 2. CITATIONS SCORING (20 points max)
  const citations = data.citations || [];
  const highAuthorityCitations = citations.filter(c => 
    c.domain.endsWith('.gov') || 
    c.domain.endsWith('.edu') || 
    ['nytimes.com', 'washingtonpost.com', 'reuters.com', 'npr.org', 'bbc.com', 'cnn.com'].includes(c.domain)
  );
  
  const selfCitations = citations.filter(c => 
    data.host && c.domain === data.host
  );
  
  const externalCitations = citations.filter(c => 
    !data.host || c.domain !== data.host
  );
  
  // Base citations score
  if (externalCitations.length >= 5) {
    citationsScore = 15;
  } else if (externalCitations.length >= 3) {
    citationsScore = 10;
  } else if (externalCitations.length >= 1) {
    citationsScore = 5;
  }
  
  // Self-citations count at 25% value
  citationsScore += Math.min(5, selfCitations.length * 1.25);
  
  // High-authority bonus (up to 5 points)
  if (highAuthorityCitations.length >= 3) {
    citationsScore = Math.min(20, citationsScore + 5);
  } else if (highAuthorityCitations.length >= 1) {
    citationsScore = Math.min(20, citationsScore + 2);
  }
  
  // 3. ANSWERABILITY SCORING (15 points max)
  const answerability = data.answerability || {};
  
  if (answerability.hasFAQBlock) answerabilityScore += 5;
  if (answerability.hasFAQSchema) answerabilityScore += 5;
  if (answerability.hasOtherSchema) answerabilityScore += 3;
  if (answerability.entitiesInHeadings) answerabilityScore += 2;
  
  // 4. TECHNICAL SCORING (10 points max)
  const technical = data.technical || {};
  
  if (technical.indexable) technicalScore += 3;
  if (technical.hasCanonical) technicalScore += 2;
  if (technical.hasTitleAndH1) technicalScore += 3;
  if (technical.performanceOk) technicalScore += 2;
  
  // Calculate raw score
  let rawScore = presenceScore + citationsScore + answerabilityScore + technicalScore;
  
  // Apply caps based on mentions
  if (mentionedEngines === 0) {
    rawScore = Math.min(rawScore, 49);
  } else if (mentionedEngines === 1 && externalCitations.length === 0) {
    rawScore = Math.min(rawScore, 59);
  }
  
  // Convert to 1-10 banded score (non-linear)
  let bandedScore;
  if (rawScore <= 20) bandedScore = 1;
  else if (rawScore <= 30) bandedScore = 2;
  else if (rawScore <= 40) bandedScore = 3;
  else if (rawScore <= 49) bandedScore = 4;
  else if (rawScore <= 59) bandedScore = 5;
  else if (rawScore <= 69) bandedScore = 6;
  else if (rawScore <= 79) bandedScore = 7;
  else if (rawScore <= 89) bandedScore = 8;
  else if (rawScore <= 95) bandedScore = 9;
  else bandedScore = 10;
  
  return {
    rawScore: Math.round(rawScore),
    bandedScore: bandedScore,
    breakdown: {
      presence: Math.round(presenceScore),
      citations: Math.round(citationsScore),
      answerability: Math.round(answerabilityScore),
      technical: Math.round(technicalScore)
    },
    insights: {
      mentionedEngines: mentionedEngines,
      totalCitations: citations.length,
      highAuthorityCitations: highAuthorityCitations.length,
      cappedReason: mentionedEngines === 0 ? "No AI engine mentions" : 
                    (mentionedEngines === 1 && externalCitations.length === 0) ? "Single engine, no external citations" : 
                    null
    }
  };
}

// Export for use in other files
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { calculateAIVisibilityScore };
}
