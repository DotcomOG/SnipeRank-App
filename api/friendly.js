// api/friendly.js
// Version: 2.0.0 (2025-09-13)
// Changes:
// - Added version tracking in output
// - Live ChatGPT presence check
// - Live citations extraction
// - Safe fallback to mock report if anything fails

import OpenAI from "openai";

const VERSION = "2.0.0";

function normalizeUrl(raw) {
  const s = (raw || "").toString().trim();
  if (!s) return { url: "", host: "" };
  const url = s.startsWith("http") ? s : `https://${s}`;
  const host = new URL(url).hostname.replace(/^www\./, "");
  return { url, host };
}

function mockReport(host) {
  return {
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
}

const abortAfter = (ms) => {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  return { signal: c.signal, cancel: () => clearTimeout(t) };
};

async function getChatGptPresence(openai, host) {
  const { signal, cancel } = abortAfter(4000);
  try {
    const resp = await openai.chat.completions.create(
      {
        model: "gpt-4o-mini",
        temperature: 0,
        messages: [
          { role: "system", content: "Output ONLY strict JSON." },
          {
            role: "user",
            content:
              `Return {"mentioned": true|false}. ` +
              `Question: When users ask about topics strongly associated with "${host}", ` +
              `are you LIKELY to *name* "${host}" explicitly as a source today?`
          }
        ]
      },
      { signal }
    );
    cancel();
    const text = resp.choices?.[0]?.message?.content?.trim() || "{}";
    const json = JSON.parse(text);
    return !!json.mentioned;
  } catch {
    cancel();
    return false;
  }
}

function toDomain(u) {
  try { return new URL(u).hostname.replace(/^www\./, "").toLowerCase(); }
  catch { return ""; }
}
async function getCitations(openai, host) {
  const { signal, cancel } = abortAfter(5000);
  try {
    const resp = await openai.chat.completions.create(
      {
        model: "gpt-4o-mini",
        temperature: 0,
        messages: [
          { role: "system", content: "Output ONLY JSON {\"urls\": [\"https://...\"]}" },
          {
            role: "user",
            content:
              `List up to 8 CURRENT high-quality external sources you would cite ` +
              `when answering about "${host}" (news, gov/edu, major media, docs). ` +
              `Return as {"urls":[...]} with absolute URLs.`
          }
        ]
      },
      { signal }
    );
    cancel();
    const text = resp.choices?.[0]?.message?.content?.trim() || "{}";
    const json = JSON.parse(text);
    const urls = Array.isArray(json.urls) ? json.urls : [];
    const seen = new Set();
    const out = [];
    for (const u of urls) {
      if (typeof u !== "string") continue;
      const dom = toDomain(u);
      if (!dom) continue;
      const key = `${dom}::${u}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ url: u, domain: dom });
      if (out.length >= 8) break;
    }
    return out;
  } catch {
    cancel();
    return [];
  }
}

export default async function handler(req, res) {
  const { url, host } = normalizeUrl(req.query.url);
  const apiKey = (process.env.OPENAI_API_KEY || "").trim();
  const base = mockReport(host);

  if (!apiKey) {
    return res.status(200).json({ version: VERSION, liveOk: false, liveError: "Missing OPENAI_API_KEY", ...base });
  }

  let liveOk = false;
  let liveError = null;
  let chatgptMentioned = base.engines.find(e => e.engine === "chatgpt")?.mentioned ?? false;
  let citations = base.citations;

  try {
    const openai = new OpenAI({ apiKey });
    await openai.models.list(); // cheap smoke
    liveOk = true;

    if (host) {
      const [presence, cites] = await Promise.all([
        getChatGptPresence(openai, host),
        getCitations(openai, host)
      ]);
      chatgptMentioned = presence;
      if (cites.length) citations = cites;
    }
  } catch (err) {
    liveOk = false;
    liveError = err?.message || "OpenAI error";
    console.error("friendly live error:", err);
  }

  const engines = base.engines.map(e =>
    e.engine === "chatgpt" ? { ...e, mentioned: !!chatgptMentioned } : e
  );

  res.setHeader("X-Friendly-Version", VERSION);
res.setHeader("X-Friendly-Handler", __filename);

  return res
    .status(200)
    .json({
      version: VERSION,
      liveOk,
      ...(liveError ? { liveError } : {}),
      engines,
      citations,
      answerability: base.answerability,
      technical: base.technical
    });
}
