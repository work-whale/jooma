// "Deep glass" icon drafts: the live v2 artwork (public/icons/v2) on a glass
// gradient tile deepened toward the dashboard ink. The glyph is untouched apart
// from its navy details, which move to the dashboard ink.
// Run: node scripts/gen-glass-icons.mjs
import fs from "node:fs";

const SRC = "public/icons/v2";
const OUT = "public/icons/drafts/glass-deep";
export const INK = "#1D1730"; // app/admin/ui.tsx C.ink

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (rgb) => "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
export const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));

export function deepGlass(svg, key) {
  const tile = svg.match(/<rect width="48" height="48" rx="12" fill="(#[0-9A-Fa-f]{6})"\/>/)[1];
  const top = mix(tile, "#FFFFFF", 0.1);
  const bottom = mix(tile, INK, 0.5);
  const deep = mix(tile, INK, 0.62);
  // Everything inside the v2 clip group, minus its tile and long shadow.
  // Inner groups (a tilted pencil) stay as they are.
  const inner = svg.slice(svg.indexOf(">", svg.indexOf("<g clip-path")) + 1, svg.lastIndexOf("</g>"));
  const glyph = inner
    .split("\n")
    .filter((l) => l.trim())
    .filter((l) => !/rx="12" fill="#/.test(l)) // old flat tile
    .filter((l) => !/fill="#000" opacity/.test(l)) // old long shadow
    .join("\n")
    .replaceAll("#1E3C54", INK);
  return `<svg width="48" height="48" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="gd-${key}" x1="4" y1="2" x2="44" y2="46" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${top}"/>
      <stop offset="1" stop-color="${bottom}"/>
    </linearGradient>
    <linearGradient id="gs-${key}" x1="24" y1="0" x2="24" y2="26" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.18"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="cd-${key}"><rect width="48" height="48" rx="14"/></clipPath>
  </defs>
  <g clip-path="url(#cd-${key})">
    <rect width="48" height="48" rx="14" fill="url(#gd-${key})"/>
    <rect width="48" height="26" fill="url(#gs-${key})"/>
${glyph}
    <rect x="0.5" y="0.5" width="47" height="47" rx="13.5" stroke="#FFFFFF" stroke-opacity="0.1"/>
  </g>
</svg>
`;
}

if (import.meta.url === `file:///${process.argv[1].replaceAll("\\", "/")}`) {
  fs.mkdirSync(OUT, { recursive: true });
  let n = 0;
  for (const f of fs.readdirSync(SRC).filter((f) => f.endsWith(".svg"))) {
    fs.writeFileSync(`${OUT}/${f}`, deepGlass(fs.readFileSync(`${SRC}/${f}`, "utf8"), f.replace(".svg", "")));
    n++;
  }
  console.log("wrote", n);
}
