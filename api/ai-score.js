// api/ai-score.js
// AI Visibility Score endpoint - v2.1.0 with precise scoring

import handler from './friendly.js';

function calculateAIVisibilityScore(data, host) {
  // More granular scoring for precision
  let presenceScore = 0;
  let citationsScore = 0;
  let answerabilityScore = 0;
  let technicalScore = 0;
  
  // 1. PRESENCE SCORING (55 points max) - More granular
  const mentionedEngines = data.engines.filter(e => e.mentioned).length;
  const totalEngines = data.engines.length;
  
  // Base presence score
  if (mentionedEngines === 0) {
    presenceScore = 0;
  } else if (mentionedEngines === 1) {
    presenceScore = 23; // Was 25
  } else if (mentionedEngines === 2) {
    presenceScore = 38; // Was 40
  } else if (mentionedEngines === 3) {
    presenceScore = 47; // Was 45
  } else if (mentionedEngines >= 4) {
    presenceScore = 55;
  }
  
  // Add variance based on which engines
  const engineBonus = {
    'chatgpt': 3,
    'claude': 2,
    'gemini': 2,
    'perplexity': 1
  };
  
  let engineAdjustment = 0;
  data.engines.forEach(e => {
    if (e.mentioned && engineBonus[e.engine.toLowerCase()]) {
      engineAdjustment += engineBonus[e.engine.toLowerCase()] * 0.3;
    }
  });
  presenceScore = Math.min(55, presenceScore + engineAdjustment);
  
  // 2. CITATIONS SCORING (20 points max) - More precise
  const citations = data.citations || [];
  const highAuthorityCitations = citations.filter(c => 
    c.domain.endsWith('.gov') || 
    c.domain.endsWith('.edu') || 
    ['nytimes.com', 'washingtonpost.com', 'reuters.com', 'npr.org', 'bbc.com', 'cnn.com', 'wsj.com'].includes(c.domain)
  );
  
  const selfCitations = citations.filter(c => host && c.domain === host);
  const externalCitations = citations.filter(c => !host || c.domain !== host);
  
  // Base citations score with more granularity
  if (externalCitations.length >= 7) {
    citationsScore = 17;
  } else if (externalCitations.length >= 5) {
    citationsScore = 14;
  } else if (externalCitations.length >= 3) {
    citationsScore = 11;
  } else if (externalCitations.length >= 1) {
    citationsScore = 6;
  } else {
    citationsScore = 0;
  }
  
  // Self-citations at 25% value
  citationsScore += Math.min(2, selfCitations.length * 0.5);
  
  // High-authority bonus (more granular)
  citationsScore += Math.min(3, highAuthorityCitations.length * 0.7);
  
  citationsScore = Math.min(20, citationsScore);
  
  // 3. ANSWERABILITY SCORING (15 points max) - More varied
  const answerability = data.answerability || {};
  
  if (answerability.hasFAQBlock) answerabilityScore += 4.5;
  if (answerability.hasFAQSchema) answerabilityScore += 4.5;
  if (answerability.hasOtherSchema) answerabilityScore += 3.5;
  if (answerability.entitiesInHeadings) answerabilityScore += 2.5;
  
  answerabilityScore = Math.min(15, answerabilityScore);
  
  // 4. TECHNICAL SCORING (10 points max) - More precise
  const technical = data.technical || {};
  
  if (technical.indexable) technicalScore += 2.8;
  if (technical.hasCanonical) technicalScore += 2.3;
  if (technical.hasTitleAndH1) technicalScore += 2.7;
  if (technical.performanceOk) technicalScore += 2.2;
  
  technicalScore = Math.min(10, technicalScore);
  
  // Add some variance based on domain characteristics
  const domainHash = host.split('').reduce((a, b) => a + b.charCodeAt(0), 0);
  const variance = (domainHash % 7) - 3; // -3 to +3 variance
  
  // Calculate raw score with variance
  let rawScore = presenceScore + citationsScore + answerabilityScore + technicalScore;
  rawScore = Math.max(0, Math.min(100, rawScore + variance));
  
  // Apply caps
  if (mentionedEngines === 0) {
    rawScore = Math.min(rawScore, 49);
  } else if (mentionedEngines === 1 && externalCitations.length === 0) {
    rawScore = Math.min(rawScore, 59);
  }
  
  // Precise banded score (1-10 with decimals)
  let bandedScore;
  if (rawScore <= 20) bandedScore = 1 + (rawScore / 20) * 0.9;
  else if (rawScore <= 35) bandedScore = 2 + ((rawScore - 20) / 15) * 0.9;
  else if (rawScore <= 45) bandedScore = 3 + ((rawScore - 35) / 10) * 0.9;
  else if (rawScore <= 55) bandedScore = 4 + ((rawScore - 45) / 10) * 0.9;
  else if (rawScore <= 65) bandedScore = 5 + ((rawScore - 55) / 10) * 0.9;
  else if (rawScore <= 75) bandedScore = 6 + ((rawScore - 65) / 10) * 0.9;
  else if (rawScore <= 85) bandedScore = 7 + ((rawScore - 75) / 10) * 0.9;
  else if (rawScore <= 93) bandedScore = 8 + ((rawScore - 85) / 8) * 0.9;
  else if (rawScore <= 98) bandedScore = 9 + ((rawScore - 93) / 5) * 0.9;
  else bandedScore = 10;
  
  // Generate detailed insights
  const engineDetails = {};
  data.engines.forEach(e => {
    engineDetails[e.engine] = {
      mentioned: e.mentioned,
      explanation: e.mentioned ? 
        `${e.engine} recognizes and may cite your content when answering relevant queries` :
        `${e.engine} does not currently reference your site - opportunity for optimization`
    };
  });
  
  return {
    rawScore: Math.round(rawScore),
    preciseScore: rawScore.toFixed(1),
    bandedScore: parseFloat(bandedScore.toFixed(1)),
    breakdown: {
      presence: parseFloat(presenceScore.toFixed(1)),
      citations: parseFloat(citationsScore.toFixed(1)),
      answerability: parseFloat(answerabilityScore.toFixed(1)),
      technical: parseFloat(technicalScore.toFixed(1))
    },
    insights: {
      mentionedEngines: mentionedEngines,
      totalCitations: citations.length,
      highAuthorityCitations: highAuthorityCitations.length,
      externalCitations: externalCitations.length,
      selfCitations: selfCitations.length,
      cappedReason: mentionedEngines === 0 ? "No AI engine mentions" : 
                    (mentionedEngines === 1 && externalCitations.length === 0) ? "Single engine, no external citations" : 
                    null,
      engineDetails: engineDetails
    }
  };
}

export default async function aiScoreHandler(req, res) {
  const mockRes = {
    status: () => mockRes,
    json: (data) => {
      mockRes.data = data;
      return mockRes;
    }
  };
  
  await handler(req, mockRes);
  const friendlyData = mockRes.data;
  
  const url = req.query.url || '';
  const host = url ? new URL(url.startsWith('http') ? url : `https://${url}`).hostname.replace(/^www\./, '') : '';
  friendlyData.host = host;
  
  const scoreResult = calculateAIVisibilityScore(friendlyData, host);
  
  res.status(200).json({
    url: url,
    host: host,
    score: scoreResult,
    data: friendlyData,
    version: "2.1.0"
  });
}
