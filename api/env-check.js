// api/env-check.js
export default async function handler(req, res) {
  const key = process.env.OPENAI_API_KEY || "";
  res.status(200).json({
    hasKey: key.length > 0,
    length: key.length,           // should be ~51-56 chars typically
    startsWith: key ? key.slice(0, 3) : null // e.g., "sk-"
  });
}
