// "Simple deep glass" (H) icon drafts: the live v2 artwork recoloured to two
// tones, then put on the deep glass tile from gen-glass-icons.mjs.
//
// Each shape is coloured by what it sits on, worked out in a real browser
// (isPointInFill), so nothing turns into a blob:
//   on white  -> the tile's deep shade (pale detail lines go faint)
//   on colour -> white (the tile, or a detail already made deep)
// Run: node scripts/gen-glass-simple.mjs   (needs @playwright/test's chromium)
import fs from "node:fs";
import { chromium } from "@playwright/test";
import { deepGlass, mix, INK } from "./gen-glass-icons.mjs";

const SRC = "public/icons/v2";
const OUT = "public/icons/drafts/glass-simple";

function recolourInPage({ svgText, deep, faint, soft }) {
  const host = document.createElement("div");
  host.innerHTML = svgText;
  document.body.appendChild(host);
  const svg = host.querySelector("svg");
  const shapes = [...svg.querySelectorAll("rect, circle, ellipse, path, polygon")].filter((e) => !e.closest("defs"));
  const isWhite = (c) => /^#fff(fff)?$/i.test(c || "");
  const light = (c) => {
    const m = /^#([0-9a-f]{6})$/i.exec(c || "");
    if (!m) return false;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
    return (Math.max(r, g, b) + Math.min(r, g, b)) / 2 > 0.72;
  };
  const painted = []; // { el, colour } in paint order, fills only
  const bgAt = (el) => {
    const b = el.getBBox();
    const p = svg.createSVGPoint();
    p.x = b.x + b.width / 2;
    p.y = b.y + b.height / 2;
    const screen = p.matrixTransform(el.getScreenCTM());
    for (let i = painted.length - 1; i >= 0; i--) {
      const q = screen.matrixTransform(painted[i].el.getScreenCTM().inverse());
      const pt = svg.createSVGPoint();
      pt.x = q.x;
      pt.y = q.y;
      if (painted[i].el.isPointInFill(pt)) return painted[i].colour;
    }
    return "tile";
  };
  const pick = (src, bg) => {
    const onWhite = bg === "#FFFFFF" || bg === faint;
    if (onWhite) return isWhite(src) ? "#FFFFFF" : light(src) ? faint : deep;
    return light(src) && !isWhite(src) ? soft : "#FFFFFF";
  };
  // One entry per shape, in document order: its new fill and stroke (null = leave).
  const out = shapes.map((el, i) => {
    const fill = el.getAttribute("fill");
    const stroke = el.getAttribute("stroke");
    if (i === 0 || fill === "#000") return { fill: null, stroke: null }; // tile, long shadow
    const bg = bgAt(el);
    const r = { fill: null, stroke: null };
    if (fill && fill !== "none") {
      r.fill = pick(fill, bg);
      el.setAttribute("fill", r.fill);
      painted.push({ el, colour: r.fill });
    }
    if (stroke && stroke !== "none") r.stroke = pick(stroke, bg);
    return r;
  });
  host.remove();
  return out;
}

const browser = await chromium.launch();
const page = await browser.newPage();
fs.mkdirSync(OUT, { recursive: true });
let n = 0;
for (const f of fs.readdirSync(SRC).filter((f) => f.endsWith(".svg"))) {
  const svgText = fs.readFileSync(`${SRC}/${f}`, "utf8");
  const tile = svgText.match(/rx="12" fill="(#[0-9A-Fa-f]{6})"/)[1];
  const deep = mix(tile, INK, 0.62);
  const colours = await page.evaluate(recolourInPage, {
    svgText,
    deep,
    faint: mix("#FFFFFF", deep, 0.3),
    soft: mix("#FFFFFF", tile, 0.35),
  });
  // Apply the colours to the source text, shape by shape, after </defs>.
  const cut = svgText.indexOf("</defs>");
  let k = 0;
  const body = svgText.slice(cut).replace(/<(rect|circle|ellipse|path|polygon)\b[^>]*>/g, (tag) => {
    const c = colours[k++];
    let t = tag;
    if (c.fill) t = t.replace(/fill="[^"]*"/, `fill="${c.fill}"`);
    if (c.stroke) t = t.replace(/stroke="[^"]*"/, `stroke="${c.stroke}"`);
    return t;
  });
  fs.writeFileSync(`${OUT}/${f}`, deepGlass(svgText.slice(0, cut) + body, "s-" + f.replace(".svg", "")));
  n++;
}
await browser.close();
console.log("wrote", n);
