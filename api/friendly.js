// api/friendly.js
// Staging-safe endpoint: returns a mock report for the scorer
// AND performs a one-call smoke test to OpenAI to verify the API key.

import OpenAI from "openai";

export default async function handler(req, res) {
  try {
    const raw = (req.query.url || "").toString().trim();
    const url = raw ? (raw.startsWith("http") ? raw : `https://${raw}`) : "";
    const host = url ? new URL(url).hostname.replace(/^www\./, "") : null;

    // --- Read key explicitly so we never rely on implicit env loading
    const apiKey = (process.env.OPENAI_API_KEY || "").trim();
    if (!apiKey) {
      // Keep a 200 with mock so UI still works; include diagnostic flag
      return res.status(200).json({
        liveOk: false,
        liveError: "Missing OPENAI_API_KEY",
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
      });
    }

    // --- Live smoke test (non-blocking for UI)
    let liveOk = false;
    let liveError = null;
    try {
      const client = new OpenAI({ apiKey });
      // cheap call just to verify the key works in this deployment
      // if this throws, we capture the error but still return the mock report
      await client.models.list();
      liveOk = true;
    } catch (err) {
      liveOk = false;
      liveError = err?.message || "OpenAI check failed";
      console.error("OpenAI smoke test failed:", err);
    }

    // --- MOCKED REPORT (kept for now so the scorer renders reliably)
    const report = {
      liveOk,
      ...(liveError ? { liveError } : {}),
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
    console.error("friendly handler error:", err);
    return res.status(500).json({ error: "Internal error in friendly handler" });
  }
}
