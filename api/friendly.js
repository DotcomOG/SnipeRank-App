// api/friendly.js
// Staging-safe stub to unblock 500s and let the AI Visibility scorer run.
// After we verify the flow, we’ll swap this back to the real OpenAI logic.

export default async function handler(req, res) {
  try {
    const raw = (req.query.url || "").toString().trim();
    const url = raw ? (raw.startsWith("http") ? raw : `https://${raw}`) : "";
    const host = url ? new URL(url).hostname.replace(/^www\./, "") : null;

    // Ensure the key is present (explicit check, so logs are clear)
    const apiKey = (process.env.OPENAI_API_KEY || "").trim();
    if (!apiKey) {
      return res.status(500).json({ error: "Missing OPENAI_API_KEY" });
    }

    // ---------- MOCKED REPORT (staging only) ----------
    // This shape matches what our ai-score.html mapper expects.
    const report = {
      engines: [
        { engine: "chatgpt", mentioned: true },
        { engine: "claude", mentioned: false },
        { engine: "gemini", mentioned: true },
        { engine: "perplexity", mentioned: false }
      ],
      citations: [
        { url: "https://www.nytimes.com/some-article", domain: "nytimes.com" },
        host ? { url: `https://${host}/about`, domain: host } : null
      ].filter(Boolean),
      answerability: {
        hasFAQBlock: false,
        hasFAQSchema: false,
        hasOtherSchema: true,
        entitiesInHeadings: true
      },
      technical: {
        indexable: true,
        hasCanonical: true,
        hasTitleAndH1: true,
        performanceOk: true
      }
    };

    return res.status(200).json(report);
  } catch (err) {
    console.error("friendly stub error:", err);
    return res.status(500).json({ error: "Internal error in friendly stub" });
  }
}
