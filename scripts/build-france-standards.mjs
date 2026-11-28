#!/usr/bin/env node
/**
 * Builds the statements the "Align to curriculum" card offers to teachers in
 * France, from the Ministry of National Education's programmes.
 *
 *   node scripts/build-france-standards.mjs [--debug=<source id>]
 *
 * Reads the fixed source copies in docs/standards/france/ and writes
 * app/lib/standards/data/fr-prog.json, plus a count report on stdout. The
 * JSON is committed; run this again only when a source changes. Never
 * hand-edit the JSON: fix this script. Sources, sha256 and decisions are in
 * docs/curricula-open-statements-build.md (France).
 *
 * Official text only (owner, 2026-11-28): a statement is the programme's own
 * French words, never a translation by Jooma. `subject` is an English label
 * (the matcher reads it); `strand` is the programme's own headings.
 *
 * Scope (owner, 2026-11-28): the NEW programmes (2024 to 2026), for the years
 * where each is in force in 2026-27. The 2020 and 2019 programmes still in
 * force elsewhere (CE1, CE2 and CM2 languages and science, 6e science, 4e,
 * 3e, the lycee) are a later build. A statement is one learning objective
 * (Objectifs d'apprentissage), word for word, without its examples.
 *
 * Licence: education.gouv.fr's legal notice says official documents,
 * "les circulaires, directives et autres documents règlementaires", are
 * freely reusable, with the source named ("© www.education.gouv.fr - MEN").
 * The programmes are annexes to ministerial orders (arrêtés).
 *
 * Two layouts, one reader:
 *   - Two columns (PS to CE2, and the CP and CM1 science and language
 *     programmes): "Objectifs d'apprentissage" left, examples right. A "-"
 *     at the left column's edge starts an objective; a sub-bullet joins it.
 *   - One column (cycle 3 and cycle 4 French and maths): one objective per
 *     line, wrapped lines closer together than the gap between objectives.
 * Context comes from the headings: a line at the page's text margin, all in
 * bold (or larger, or a year heading). Year headings ("Cours préparatoire",
 * "À partir de 4 ans ...") set the ages; other headings make the strand.
 */

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { getDocumentProxy } from "unpdf";

const DIR = "docs/standards/france";
const OUT = "app/lib/standards/data/fr-prog.json";
const arg = (name) => (process.argv.find((a) => a.startsWith(`--${name}=`)) ?? "").slice(name.length + 3);
const debug = arg("debug");
const sha1 = (s) => createHash("sha1").update(s).digest("hex");

// The en and em dash are built from their code points: the brand rule keeps
// them out of every file, this one included.
const DASHES = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`, "g");

export const FR_CREDIT =
  "Programmes d'enseignement of the Ministry of National Education (France), annexes to the arrêtés published in the Bulletin officiel (n° 41 of 31 October 2024, n° 16 of 17 April 2025, n° 10 of 5 March 2026, n° 12 of 19 March 2026, n° 19 of 7 May 2026 and n° 24 of 11 June 2026), https://www.education.gouv.fr/programmes-scolaires-41483. Statements are excerpts from the official French text, edited by Jooma into a list. © www.education.gouv.fr - MEN.";
const FR_LICENCE =
  "education.gouv.fr legal notice (https://www.education.gouv.fr/mentions-legales-du-site-educationgouvfr-4526, checked 2026-11-28): official documents, including regulatory documents, are freely reusable with the source named.";

/** Age of each year heading (the profile's: PS = 3 ... 5e = 12). */
const YEAR_AGE = [
  [/^À aborder avant 4 ans$/, 3],
  [/^À partir de 4 ans ou dès que/, 4],
  [/^À partir de 5 ans ou dès que/, 5],
  [/^Cours préparatoire$/, 6],
  [/^Cours élémentaire première année$/, 7],
  [/^Cours élémentaire deuxième année$/, 8],
  [/^Cours moyen première année$/, 9],
  [/^Cours moyen deuxième année$/, 10],
  [/^Sixième$/, 11],
  [/^Cinquième$/, 12],
  [/^Quatrième$/, 13],
  [/^Troisième$/, 14],
];

/**
 * The sources, and the ages each is in force for in 2026-27 (its arrêté's
 * article on entry into force). `bo` names the Bulletin officiel; `domain`,
 * where set, keeps only the part under that top heading.
 */
export const FR_SOURCES = [
  { id: "c1-lang", file: "men-c1-lang.pdf", subject: "French", ages: [3, 4, 5], bo: "BO n° 41, 31-10-2024 (MENE2415135A), annexe 1", strandRoot: "Langage oral et écrit" },
  { id: "c1-maths", file: "men-c1-maths.pdf", subject: "Mathematics", ages: [3, 4, 5], bo: "BO n° 41, 31-10-2024 (MENE2415135A), annexe 2", strandRoot: "Premiers outils mathématiques" },
  { id: "c1-full", file: "men-c1-full.pdf", subject: "Science", ages: [3, 4, 5], bo: "BO n° 19, 7-5-2026 (MENE2608627A)", domain: /^Découvrir le monde du vivant, de la matière et des objets$/ },
  { id: "c2-fr", file: "men-c2-fr.pdf", subject: "French", ages: [6, 7, 8], bo: "BO n° 41, 31-10-2024 (MENE2415135A), annexe 3" },
  { id: "c2-maths", file: "men-c2-maths.pdf", subject: "Mathematics", ages: [6, 7, 8], bo: "BO n° 41, 31-10-2024 (MENE2415135A), annexe 4" },
  { id: "c2-sci", file: "men-c2-sci.pdf", subject: "Science", ages: [6], bo: "BO n° 24, 11-6-2026 (MENE2611650A), annexe 1" },
  { id: "c2-lv", file: "men-c2-lv.pdf", subject: "English", ages: [6], bo: "BO n° 12, 19-3-2026 (MENE2602911A), annexe 1" },
  { id: "c3-fr", file: "men-c3-fr.pdf", subject: "French", ages: [9, 10, 11], bo: "BO n° 16, 17-4-2025 (MENE2504620A)" },
  { id: "c3-maths", file: "men-c3-maths.pdf", subject: "Mathematics", ages: [9, 10, 11], bo: "BO n° 16, 17-4-2025 (MENE2504620A)" },
  { id: "c3-sci", file: "men-c3-sci.pdf", subject: "Science", ages: [9], bo: "BO n° 24, 11-6-2026 (MENE2611650A), annexe 2" },
  { id: "cm-lv", file: "men-cm-lv.pdf", subject: "English", ages: [9], bo: "BO n° 12, 19-3-2026 (MENE2602911A), annexe 2" },
  { id: "c4-fr", file: "men-c4-fr.pdf", subject: "French", ages: [12], bo: "BO n° 10, 5-3-2026 (MENE2602912A), annexe 1" },
  { id: "c4-maths", file: "men-c4-maths.pdf", subject: "Mathematics", ages: [12], bo: "BO n° 10, 5-3-2026 (MENE2602912A), annexe 2" },
];

/** Headings that never name a strand. */
const NOT_STRAND = /^(Annexe|Programme d|Objectifs|Exemples de réussite|Propositions de démarches|Intention|Introduction|Points de vigilance|Automatismes|Prolongements possibles|Attendus|Sommaire|Repères de progressivité|Connaissances et capacités attendues)/;

/**
 * Hand fixes, read off the rendered pages: a statement with small print in it
 * (a stacked fraction) must be listed here, as read (with each small run shown
 * as [?]) and as printed, or the build stops. Filled during the build.
 */
export const FR_FIX = new Map([]);

// ── Reading a page ──────────────────────────────────────────────────────────

/** Text items with position, size and style; small print kept apart. */
async function pageItems(pdf, p) {
  const page = await pdf.getPage(p);
  await page.getOperatorList(); // loads the fonts, so their real names resolve
  const tc = await page.getTextContent();
  const fontName = (id) => {
    try {
      return page.commonObjs.get(id)?.name ?? "";
    } catch {
      return "";
    }
  };
  return tc.items
    .filter((i) => i.str.trim())
    .map((i) => {
      const name = fontName(i.fontName);
      return {
        str: i.str.normalize("NFC"),
        x: i.transform[4],
        y: i.transform[5],
        w: i.width,
        h: i.height,
        bold: /Bold|Black|Heavy|Semibold/i.test(name),
        italic: /Italic|Oblique/i.test(name),
        symbol: /Symbol|Wingdings|Dingbat/i.test(name),
      };
    });
}

/** Lines, top to bottom. Small print (under 7 pt: superscripts, the parts of
 *  a stacked fraction) is attached to the nearest line as `small`. */
function toLines(items) {
  const normal = items.filter((i) => i.h >= 7).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of normal) {
    const line = lines.find((l) => Math.abs(l.y - it.y) < 1.6);
    if (line) line.items.push(it);
    else lines.push({ y: it.y, items: [it], small: [] });
  }
  // Each small item goes to the nearest line with text close to it across
  // the page (not a line of the other column at the same height).
  for (const s of items.filter((i) => i.h < 7)) {
    let best = null;
    const near = (l) => l.items.some((it) => s.x >= it.x - 10 && s.x <= it.x + it.w + 10);
    for (const l of lines) if (near(l) && (!best || Math.abs(l.y - s.y) < Math.abs(best.y - s.y))) best = l;
    if (best && Math.abs(best.y - s.y) < 8) best.small.push(s);
  }
  for (const l of lines) l.items.sort((a, b) => a.x - b.x);
  return lines.sort((a, b) => b.y - a.y);
}

/** Small print on a line, as runs: items stacked at one x make a group. Two
 *  groups one above the other, of digits or a single letter, are a stacked
 *  fraction, written "1/2" or "a/b";
 *  a lone raised letter group is an ordinal's ending ("e", "er", "re"),
 *  written in plain; anything else is a hole [?] that FR_FIX must fill. */
let fractionsRead = 0;
function smallRuns(small, lineY) {
  const groups = [];
  for (const s of [...small].sort((a, b) => a.x - b.x)) {
    const g = groups.find((gr) => Math.abs(gr.cx - (s.x + s.w / 2)) < 2.5);
    if (g) g.items.push(s);
    else groups.push({ cx: s.x + s.w / 2, items: [s] });
  }
  return groups.map((g) => {
    const its = g.items.sort((a, b) => b.y - a.y);
    const x = Math.min(...its.map((i) => i.x));
    const w = Math.max(...its.map((i) => i.x + i.w)) - x;
    const txt = its.map((i) => i.str.trim());
    let str = "[?]";
    if (its.length === 2 && txt.every((t) => /^([0-9]+|[a-z])$/.test(t)) && its[0].y > lineY && its[1].y < lineY) {
      str = `${txt[0]}/${txt[1]}`;
      fractionsRead++;
    } else if (its.length === 1 && /^(e|er|re|es|ème|nd|nde)$/.test(txt[0]) && its[0].y > lineY) str = txt[0];
    return { str, x, w, h: its[0].h, small: true, ordinal: /^[a-zè]+$/.test(str) };
  });
}

/** One line's text from some of its items. A space goes between two runs when
 *  either has one at the join or they stand apart, never before a comma,
 *  full stop or closing bracket, nor after an opening one, nor before an
 *  ordinal ending. */
function joinRuns(items, small = [], lineY = items[0]?.y ?? 0) {
  const runs = [...items, ...smallRuns(small, lineY)].sort((a, b) => a.x - b.x);
  let out = "";
  let prev = null;
  for (const r of runs) {
    const str = r.str;
    if (prev) {
      const gap = r.x - (prev.x + prev.w);
      const tight = r.ordinal || /^[,.)\]]/.test(str.trimStart()) || /[([]$/.test(out.trimEnd());
      if (tight) out = out.replace(/\s+$/, "");
      else if (/\s$/.test(out) || /^\s/.test(str) || gap > 1.2) out = out.replace(/\s+$/, "") + " ";
    }
    out += tight0(str, prev);
    prev = r;
  }
  return out;
}
const tight0 = (str, prev) => (prev ? str : str.trimStart());

/** A hyphen split from the next word by the page ("grapho- phonémiques",
 *  "sujet- verbe") is joined. A space before a hyphen is the source's own
 *  ("les verbes en -yer", "(s - c - g)"), except after "demi", where runs
 *  are set apart ("demi -droite", "demi - droite"). The dashes the source
 *  sets as punctuation are en or em dashes, not this. */
let hyphensJoined = 0;
let dashesReplaced = 0;
function tidy(s) {
  let t = s.replace(/[\u0000-\u001f\u00ad]/g, " ").replace(/\s+/g, " ").trim();
  t = t.replace(/(\p{L})- (\p{L})|\b(demi) ?- ?(\p{L})/gu, (m, a, b, c, d, at) => {
    hyphensJoined++;
    if (process.env.FR_SHOW_JOINS) console.log(`joined: ${t.slice(Math.max(0, at - 25), at + 25)}`);
    return a ? `${a}-${b}` : `${c}-${d}`;
  });
  const n = (t.match(DASHES) ?? []).length;
  dashesReplaced += n;
  return n ? t.replace(DASHES, "-") : t;
}

// ── Reading a programme ─────────────────────────────────────────────────────

const yearOf = (text) => YEAR_AGE.find(([re]) => re.test(text))?.[1];
const plain = (line) => line.items.map((i) => i.str).join("").replace(/\s+/g, " ").trim();
const isHeader = (line) => /^Objectifs\s*d.\s*apprentissage/.test(plain(line)) && line.items[0].bold;

async function readSource(src, problems) {
  const pdf = await getDocumentProxy(new Uint8Array(readFileSync(`${DIR}/${src.file}`)));
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p++) pages.push(toLines(await pageItems(pdf, p)));
  const all = pages.flatMap((lines, p) => lines.map((l) => ({ ...l, page: p + 1 })));

  // The text margin: the leftmost x that many lines start at (table text
  // can outnumber prose, but sits right of the margin).
  const starts = new Map();
  for (const l of all) {
    const x = Math.round(l.items[0].x);
    starts.set(x, (starts.get(x) ?? 0) + 1);
  }
  const margin = Math.min(...[...starts].filter(([, n]) => n >= Math.max(10, all.length * 0.03)).map(([x]) => x));
  const atMargin = (l) => Math.abs(l.items[0].x - margin) <= 1.5;
  const words = (l) => l.items.filter((i) => /[\p{L}\p{N}]/u.test(i.str));
  const isHeading = (l) => {
    if (!atMargin(l) || isHeader(l)) return false;
    const t = plain(l).replace(/^•\s*/, "");
    if (yearOf(t) !== undefined) return true;
    const w = words(l);
    if (!w.length) return false;
    if (w.every((i) => i.bold) || w.every((i) => i.h >= 10.5)) return true;
    // Italic alone heads a table only right above one ("Mélanges"); a wrapped
    // line of italic examples ("vouloir, prendre)") is not a heading.
    const k = all.indexOf(l);
    return w.every((i) => i.italic || i.bold) && k >= 0 && k + 1 < all.length && isHeader(all[k + 1]);
  };
  const size = (l) => Math.max(...words(l).map((i) => i.h)) + (words(l).every((i) => i.bold) ? 0.5 : 0) - (words(l).every((i) => i.italic && !i.bold) ? 0.25 : 0);

  const out = [];
  let age = null;
  let pastTitle = false;
  let inDomain = !src.domain;
  let stack = []; // [{ size, text }]
  let table = null; // { two, split, bulletX, textX, current, prevY, prevPage }

  const flush = () => {
    if (table?.current) {
      out.push(table.current);
      table.current = null;
    }
  };
  const endTable = () => {
    flush();
    table = null;
  };

  for (let i = 0; i < all.length; i++) {
    const l = all[i];
    // Contents pages: before the first table, a line naming the contents is
    // harmless (the context is set again before each table).
    // The title block, before "Sommaire" on page 1, names no strand.
    if (!pastTitle) {
      if (/^Sommaire/.test(plain(l)) || l.page > 1) pastTitle = true;
      else continue;
    }
    if (isHeading(l)) {
      endTable();
      const t = tidy(joinRuns(l.items, l.small, l.y)).replace(/^•\s*/, "");
      const a = yearOf(t);
      if (a !== undefined) {
        age = a;
        continue;
      }
      if (NOT_STRAND.test(t)) continue;
      const s = size(l);
      // A heading set as two lines: the second joins the first.
      const last = stack.at(-1);
      const prevLine = all[i - 1];
      if (last && last.size === s && prevLine && prevLine.page === l.page && prevLine.y - l.y < s * 1.5 && isHeading(prevLine) && last.lineY === prevLine.y) {
        last.text = tidy(`${last.text} ${t}`);
        last.lineY = l.y;
      } else {
        stack = stack.filter((h) => h.size > s);
        stack.push({ size: s, text: t, lineY: l.y });
      }
      if (src.domain) {
        const top = stack[0]?.text ?? "";
        inDomain = src.domain.test(top);
      }
      continue;
    }
    if (isHeader(l)) {
      endTable();
      const right = l.items.filter((it) => it.bold && it.x > l.items[0].x + 100 && /\p{L}/u.test(it.str));
      table = { two: right.length > 0, split: right.length ? right[0].x : Infinity, current: null, prevY: null, prevPage: l.page };
      if (table.two) {
        // The left column ends where the right column's first bullet or text
        // starts (the header can be centred over it).
        // A run counts only where a column gap comes before it (a line that
        // starts there, or a run 6 pt or more past the one before), and only
        // at an x two or more lines share: the right column's text edge is the
        // commonest, and its bullets sit up to 12 pt left of it.
        const at = new Map();
        for (let j = i + 1; j < all.length && !isHeading(all[j]) && !isHeader(all[j]); j++) {
          const its = all[j].items;
          its.forEach((it, k) => {
            const apart = k === 0 || it.x - (its[k - 1].x + its[k - 1].w) > 6;
            // A bullet counts double: one bullet is enough to place the edge.
            if (apart && it.x > l.items[0].x + 100) at.set(Math.round(it.x), (at.get(Math.round(it.x)) ?? 0) + (it.str.trim() === "-" ? 2 : 1));
          });
        }
        const common = [...at].sort((a, b) => b[1] - a[1])[0]?.[0];
        if (common === undefined) problems.push(`${src.id} p${l.page}: a two-column table with no right column`);
        else table.split = Math.min(...[...at].filter(([x, n]) => n >= 2 && x <= common && x >= common - 12).map(([x]) => x)) - 2;
        // Most tables start each objective with a "-"; one (CE2 data) has
        // none, and its objectives are told apart by the gap between them.
        table.bullets = false;
        for (let j = i + 1; j < all.length && !isHeading(all[j]) && !isHeader(all[j]); j++) {
          const first = all[j].items.find((it) => it.x < table.split);
          if (first?.str.trim() === "-") table.bullets = true;
        }
      }
      continue;
    }
    if (!table) continue;
    if (!inDomain || age === null || !src.ages.includes(age)) {
      if (age === null && inDomain) problems.push(`${src.id} p${l.page}: a table before any year heading`);
      continue;
    }
    const where = `${src.id} p${l.page} y${Math.round(l.y)}`;
    const strand = [src.strandRoot, ...stack.map((h) => h.text), table.label].filter(Boolean).join(" : ");

    if (table.two) {
      const left = l.items.filter((it) => it.x < table.split);
      const small = l.small.filter((it) => it.x < table.split);
      if (!left.length) continue;
      if (atMargin(l)) {
        // Prose at the margin: the table has ended.
        endTable();
        continue;
      }
      const first = left[0];
      // A row label in bold, not an objective ("En fin de période 1",
      // "Lumière", "La longueur"): it joins the strand of what follows.
      const leftWords = left.filter((it) => /[\p{L}\p{N}]/u.test(it.str));
      if (leftWords.length && leftWords.every((it) => it.bold) && first.str.trim() !== "-") {
        flush();
        table.label = tidy(joinRuns(left, small, l.y));
        continue;
      }
      if (!table.bullets) {
        const gap = table.prevPage === l.page && table.prevY !== null ? table.prevY - l.y : null;
        const text = joinRuns(left, small, l.y);
        if (!table.current || (gap === null ? /^[\p{Lu}À-Ý(]/u.test(text.trim()) : gap > first.h * 1.55)) {
          flush();
          table.current = { src, age, strand, text: tidy(text), where };
        } else table.current.text = tidy(`${table.current.text} ${text}`);
        table.prevY = l.y;
        table.prevPage = l.page;
        continue;
      }
      if (table.bulletX === undefined && first.str.trim() === "-") table.bulletX = first.x;
      if (first.str.trim() === "-" && Math.abs(first.x - table.bulletX) < 3) {
        flush();
        table.current = { src, age, strand, text: tidy(joinRuns(left.slice(1), small, l.y)), where };
      } else if (table.current) {
        const sub = first.symbol;
        const rest = sub ? left.slice(1) : left;
        table.current.text = tidy(`${table.current.text} ${joinRuns(rest, small, l.y)}`);
      } else {
        problems.push(`${where}: left-column text before any objective: ${joinRuns(left)}`);
      }
      continue;
    }

    // One column. A "-" line at the margin under an objective that ends with
    // a colon is one of its parts ("Sur une droite graduée : - lire ...").
    if (atMargin(l) && /^-/.test(plain(l)) && table.current && (/:$/.test(table.current.text) || table.current.parts)) {
      const rest = joinRuns(l.items, l.small, l.y).replace(/^-\s*/, "");
      table.current.text = tidy(`${table.current.text} ${rest}`);
      table.current.parts = true;
      table.prevY = l.y;
      table.prevPage = l.page;
      continue;
    }
    if (!atMargin(l) || l.items[0].symbol || /^[−-]\s/.test(plain(l))) {
      endTable();
      continue;
    }
    const gap = table.prevPage === l.page && table.prevY !== null ? table.prevY - l.y : null;
    const text = joinRuns(l.items, l.small, l.y);
    if (gap !== null && gap > 19) {
      endTable();
      continue;
    }
    const startsNew = !table.current || (gap === null ? /^[\p{Lu}À-Ý(]/u.test(text.trim()) : gap > l.items[0].h * 1.55);
    if (startsNew) {
      flush();
      table.current = { src, age, strand, text: tidy(text), where };
    } else {
      table.current.text = tidy(`${table.current.text} ${text}`);
    }
    table.prevY = l.y;
    table.prevPage = l.page;
  }
  endTable();
  return out;
}

// ── Building ────────────────────────────────────────────────────────────────

function fillHoles(text, where, problems) {
  if (!text.includes("[?]")) return text;
  const fix = FR_FIX.get(text);
  if (fix) return fix;
  problems.push(`${where}: small print to fill by hand (add to FR_FIX): ${text}`);
  return text;
}

async function main() {
  const problems = [];
  const byKey = new Map();
  for (const src of FR_SOURCES) {
    if (debug && debug !== src.id) continue;
    const found = await readSource(src, problems);
    if (debug) {
      for (const s of found) console.log(`${s.age}\t${s.strand}\t${s.text}`);
      console.log(problems.join("\n"));
      console.log(`${found.length} objectives`);
      return;
    }
    for (const s of found) {
      const text = fillHoles(s.text, s.where, problems);
      if (!/^[\p{Lu}À-Ý(«]/u.test(text)) problems.push(`${s.where}: does not start with a capital: ${text}`);
      if (text.length < 8) problems.push(`${s.where}: too short: ${text}`);
      // The same objective in the same strand in two years is one statement.
      const key = `${src.id}|${s.strand}|${text}`;
      const known = byKey.get(key);
      if (known) {
        if (!known.ages.includes(s.age)) known.ages.push(s.age);
        continue;
      }
      byKey.set(key, { id: `fr-prog-${sha1(key).slice(0, 10)}`, code: "", subject: src.subject, strand: s.strand, ages: [s.age], text });
    }
  }
  const statements = [...byKey.values()];
  for (const s of statements) s.ages.sort((a, b) => a - b);
  if (new Set(statements.map((s) => s.id)).size !== statements.length) problems.push("duplicate ids");
  if (problems.length) {
    console.error(problems.join("\n"));
    throw new Error(`${problems.length} problems: nothing written`);
  }
  writeFileSync(
    OUT,
    JSON.stringify(
      {
        source: {
          title: "Programmes d'enseignement (Ministère de l'Éducation nationale), the 2024 to 2026 programmes in force in 2026-27",
          file: DIR,
          files: FR_SOURCES.map((s) => `${DIR}/${s.file}`),
          bo: Object.fromEntries(FR_SOURCES.map((s) => [s.file, s.bo])),
          url: "https://www.education.gouv.fr/programmes-scolaires-41483",
          licence: FR_LICENCE,
          credit: FR_CREDIT,
        },
        statements,
      },
      null,
      1,
    ) + "\n",
  );
  const count = {};
  for (const s of statements) for (const a of s.ages) count[`${s.subject} ${a}`] = (count[`${s.subject} ${a}`] ?? 0) + 1;
  console.log(`fr-prog: ${statements.length} statements`);
  console.log(Object.entries(count).map(([k, v]) => `  ${k}: ${v}`).join("\n"));
  console.log(`hyphens joined ${hyphensJoined}, dashes replaced ${dashesReplaced}, fractions read ${fractionsRead}`);
}

await main();
