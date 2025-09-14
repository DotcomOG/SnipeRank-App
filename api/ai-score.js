// api/ai-score.js
// AI Visibility Score endpoint combining friendly data with scoring

import handler from './friendly.js';

function calculateAIVisibilityScore(data, host) {
  // [Include the same scoring function from above]
  // ... (copy the entire calculateAIVisibilityScore function here)
}

export default async function aiScoreHandler(req, res) {
  // First get the friendly data
  const mockRes = {
    status: () => mockRes,
    json: (data) => {
      mockRes.data = data;
      return mockRes;
    }
  };
  
  await handler(req, mockRes);
  const friendlyData = mockRes.data;
  
  // Add host to the data for scoring
  const url = req.query.url || '';
  const host = url ? new URL(url.startsWith('http') ? url : `https://${url}`).hostname.replace(/^www\./, '') : '';
  friendlyData.host = host;
  
  // Calculate the score
  const scoreResult = calculateAIVisibilityScore(friendlyData, host);
  
  // Return combined result
  res.status(200).json({
    url: url,
    host: host,
    score: scoreResult,
    data: friendlyData,
    version: "2.0.0"
  });
}
