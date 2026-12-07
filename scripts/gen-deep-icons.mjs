// Draws the "deep" icon drafts (D, E, F) from one glyph set, so every tool
// shares geometry and only the palette changes. Run: node scripts/gen-deep-icons.mjs
import fs from "node:fs";

// Dashboard palette (app/admin/ui.tsx C): ink #1D1730, purple #5B2ED6,
// tint #F1ECFC, orange #C2551F.
const STYLES = {
  "deep-ink": { tile: "#1D1730", rim: "#FFFFFF", rimOp: 0.1, sheen: 0, line: "#E4DDFA", accent: "#8E6CF7", warn: "#E0773D", cut: "#1D1730" },
  "deep-purple": { tile: "#4520B0", rim: "#FFFFFF", rimOp: 0.16, sheen: 0, line: "#FFFFFF", accent: "#C9B8FC", warn: "#F2A46C", cut: "#4520B0" },
  "ink-lavender": { tile: "#F1ECFC", rim: "#5B2ED6", rimOp: 0.14, sheen: 0, line: "#1D1730", accent: "#5B2ED6", warn: "#C2551F", cut: "#F1ECFC" },
};

const S = 'stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"';
const GLYPHS = {
  "lesson-plan": (c) => `
  <path d="M17.5 9v5M27.5 9v5" stroke="${c.line}" ${S}/>
  <rect x="12.5" y="11.5" width="20" height="25" rx="3" stroke="${c.line}" ${S}/>
  <path d="M12.5 18h20M16.5 24h10M16.5 29h6" stroke="${c.line}" ${S}/>
  <circle cx="31" cy="33" r="5.5" fill="${c.accent}"/>
  <path d="M28.6 33.1l1.6 1.6 3.1-3.2" stroke="${c.cut}" ${S}/>`,
  quizzes: (c) => `
  <circle cx="22" cy="24" r="11.5" stroke="${c.line}" ${S}/>
  <path d="M18.6 21a3.6 3.6 0 1 1 4.4 3.5v1.8" stroke="${c.line}" ${S}/>
  <circle cx="23" cy="30" r="1.25" fill="${c.line}"/>
  <path d="M34.5 9.5l1.25 2.75 3 .35-2.2 2.05.6 2.95-2.65-1.5-2.65 1.5.6-2.95-2.2-2.05 3-.35z" fill="${c.accent}"/>`,
  slides: (c) => `
  <rect x="10" y="11.5" width="28" height="19" rx="3" stroke="${c.line}" ${S}/>
  <path d="M24 30.5v4.5M18 38l6-3 6 3" stroke="${c.line}" ${S}/>
  <path d="M21 16.8v8.4c0 .6.6.9 1.1.6l6.6-4.2a.7.7 0 0 0 0-1.2l-6.6-4.2c-.5-.3-1.1 0-1.1.6z" fill="${c.accent}"/>`,
  worksheets: (c) => `
  <rect x="12.5" y="10.5" width="19" height="27" rx="3" stroke="${c.line}" ${S}/>
  <path d="M23.5 18.5h4.5M16.5 27h3.5M23.5 27h4.5M16.5 32.5h11.5" stroke="${c.line}" ${S}/>
  <rect x="15.5" y="15.5" width="5.5" height="5.5" rx="1.5" fill="${c.accent}"/>
  <path d="M16.9 18.3l1 1 1.8-1.9" stroke="${c.cut}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M30.5 22.5l6.6-6.6a1.8 1.8 0 0 1 2.5 2.5L33 25l-3.4.9z" fill="${c.accent}"/>`,
  reports: (c) => `
  <path d="M15.5 9.5h13l5 5v21a3 3 0 0 1-3 3h-15a3 3 0 0 1-3-3v-23a3 3 0 0 1 3-3z" stroke="${c.line}" ${S}/>
  <path d="M28.5 9.5v5h5" stroke="${c.line}" ${S}/>
  <path d="M17 32v-4M22 32v-7M27 32v-10" stroke="${c.accent}" stroke-width="2.5" stroke-linecap="round"/>
  <path d="M17 17.5h7" stroke="${c.line}" ${S}/>`,
  "risk-assessment": (c) => `
  <rect x="18" y="8.5" width="7" height="5" rx="1.5" stroke="${c.line}" ${S}/>
  <path d="M18 11h-3a3 3 0 0 0-3 3v20.5a3 3 0 0 0 3 3h6M25 11h3a3 3 0 0 1 3 3v4" stroke="${c.line}" ${S}/>
  <path d="M16 20h8M16 25h5" stroke="${c.line}" ${S}/>
  <path d="M30.4 22.6a1.6 1.6 0 0 1 2.8 0l7.1 12.4a1.6 1.6 0 0 1-1.4 2.4H24.7a1.6 1.6 0 0 1-1.4-2.4z" fill="${c.warn}"/>
  <path d="M31.8 27.5v4.2" stroke="${c.cut}" stroke-width="1.8" stroke-linecap="round"/>
  <circle cx="31.8" cy="34.4" r="1.05" fill="${c.cut}"/>`,
};

function icon(c, glyph) {
  const sheen = c.sheen ? `\n  <path d="M15 1h18a14 14 0 0 1 14 14v4H1v-4A14 14 0 0 1 15 1z" fill="#FFFFFF" opacity="${c.sheen}"/>` : "";
  return `<svg width="48" height="48" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="1" y="1" width="46" height="46" rx="14" fill="${c.tile}"/>${sheen}
  <rect x="1.5" y="1.5" width="45" height="45" rx="13.5" stroke="${c.rim}" stroke-opacity="${c.rimOp}"/>${glyph(c)}
</svg>
`;
}

for (const [dir, c] of Object.entries(STYLES)) {
  fs.mkdirSync(`public/icons/drafts/${dir}`, { recursive: true });
  for (const [slug, g] of Object.entries(GLYPHS)) fs.writeFileSync(`public/icons/drafts/${dir}/${slug}.svg`, icon(c, g));
}
console.log("wrote", Object.keys(STYLES).length * Object.keys(GLYPHS).length, "icons");
