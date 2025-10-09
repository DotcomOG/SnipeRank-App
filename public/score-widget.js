// public/score-widget.js
// Minimal UI widget for AI Visibility score
// Usage (next step): renderAiVisibilityWidget('#ai-vis', inputObject)

import { computeAiVisibilityScore } from '/aiVisibilityScorer.js';

function $(root, sel){ return (root || document).querySelector(sel); }

export function renderAiVisibilityWidget(containerSelector, inputs){
  const host = document.querySelector(containerSelector);
  if (!host){
    console.error('renderAiVisibilityWidget: container not found', containerSelector);
    return;
  }

  // Compute score
  const result = computeAiVisibilityScore(inputs || {
    engines: [],
    citations: [],
    answerability: { hasFAQBlock:false, hasFAQSchema:false, hasOtherSchema:false, entitiesInHeadings:false },
    technical: { indexable:false, hasCanonical:false, hasTitleAndH1:false, performanceOk:false },
  });

  // Basic styles (scoped)
  host.innerHTML = `
    <style>
      .ai-vis-card{ background:#fff; border:1px solid #e7e4dd; border-radius:16px; padding:14px; font-family:ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Inter, Arial, sans-serif; }
      .ai-vis-grid{ display:grid; grid-template-columns:repeat(2,1fr); gap:10px; }
      .ai-vis-pill{ display:inline-block; background:#eef2ff; padding:2px 8px; border-radius:999px; font-weight:700; }
      .ai-vis-notes{ margin:8px 0 0 18px; }
      @media (max-width:640px){ .ai-vis-grid{ grid-template-columns:1fr; } }
    </style>
    <div class="ai-vis-card">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
        <strong>AI Visibility Score</strong><span class="ai-vis-pill">${result.band}/10</span>
        <span style="color:#666;font-size:12px;">(raw ${result.raw})</span>
      </div>
      <div class="ai-vis-grid">
        <div><strong>Presence</strong><div>${result.subscores.presence}</div></div>
        <div><strong>Citations</strong><div>${result.subscores.citations}</div></div>
        <div><strong>Answerability</strong><div>${result.subscores.answerability}</div></div>
        <div><strong>Technical</strong><div>${result.subscores.technical}</div></div>
      </div>
      <div style="margin-top:10px;"><strong>Notes</strong></div>
      <ul class="ai-vis-notes">
        ${ (result.notes || []).map(n => `<li>${n}</li>`).join('') || '<li>No notes</li>' }
      </ul>
    </div>
  `;

  return result; // in case caller wants the object
}
