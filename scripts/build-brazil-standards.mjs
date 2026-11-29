#!/usr/bin/env node
/**
 * Builds the statements the "Align to curriculum" card offers to teachers in
 * Brazil, from the Base Nacional Comum Curricular (BNCC), Educação Infantil
 * and Ensino Fundamental.
 *
 *   node scripts/build-brazil-standards.mjs [--debug=<component>]
 *
 * Reads the fixed copy in docs/standards/brazil/ and writes
 * app/lib/standards/data/br-bncc.json, plus a count report on stdout. The
 * JSON is committed; run this again only when the source changes. Never
 * hand-edit the JSON: fix this script. Source, sha256 and decisions are in
 * docs/curricula-open-statements-build.md (Brazil).
 *
 * Owner decisions (2026-11-29): official text only, in MEC's Portuguese;
 * the core four subjects of the Ensino Fundamental (Língua Portuguesa,
 * Matemática, Ciências, Língua Inglesa from the 6º ano); in the Educação
 * Infantil, Pré-escola only (the "crianças pequenas" objectives, EI03), and
 * only two campos de experiências: "Escuta, fala, pensamento e imaginação"
 * (listed as Portuguese) and "Espaços, tempos, quantidades, relações e
 * transformações" (listed under its own name, its objectives mixing maths
 * and science). A statement is one habilidade (or objetivo), word for word,
 * its code kept as the code.
 *
 * Licence: none stated anywhere (the BNCC site has no terms; MEC's terms page
 * is a 404). Resolução CNE/CP nº 2/2017, Art. 1º: "A presente Resolução e seu
 * Anexo instituem a Base Nacional Comum Curricular (BNCC), como documento de
 * caráter normativo"; Lei 9.610/1998, Art. 8, IV leaves official acts out of
 * copyright. Built on that route (owner, 2026-11-29).
 *
 * The BNCC sets each table as a spread: the even page holds the thematic
 * units (or práticas de linguagem) and objetos de conhecimento, the facing
 * odd page the habilidades, row for row. A habilidade starts with its code
 * at the column's edge; its wrapped lines follow until the next code. Its
 * strand is the unit (and, for Portuguese, the campo de atuação and the
 * prática) whose row starts level with or above it on the facing page.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { getDocumentProxy } from "unpdf";

const FILE = "docs/standards/brazil/bncc-ei-ef.pdf";
const OUT = "app/lib/standards/data/br-bncc.json";
const arg = (name) => (process.argv.find((a) => a.startsWith(`--${name}=`)) ?? "").slice(name.length + 3);
const debug = arg("debug");

// The en and em dash are built from their code points: the brand rule keeps
// them out of every file, this one included.
const DASH = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`, "g");
const ENDASH = String.fromCharCode(0x2013);

export const BR_CREDIT =
  "Base Nacional Comum Curricular (BNCC), Educação Infantil and Ensino Fundamental, Ministry of Education (MEC), Brazil, instituted with its annex by Resolução CNE/CP nº 2 of 22 December 2017 (Diário Oficial da União, 22 December 2017, Seção 1), https://basenacionalcomum.mec.gov.br/. Statements are excerpts from the official Portuguese text, edited by Jooma into a list. Official acts are not protected by copyright in Brazil (Lei 9.610/1998, Art. 8, IV).";
const BR_LICENCE =
  "No reuse terms are published (basenacionalcomum.mec.gov.br has none; MEC's terms page answers 404, checked 2026-11-29). Resolução CNE/CP nº 2/2017, Art. 1º, makes the BNCC the Resolution's annex; Lei 9.610/1998, Art. 8, IV excludes official acts from copyright.";

/** The components built, by the two letters of their code. */
const COMPONENTS = {
  LP: { subject: "Portuguese", name: "Língua Portuguesa" },
  MA: { subject: "Mathematics", name: "Matemática" },
  CI: { subject: "Science", name: "Ciências" },
  LI: { subject: "English", name: "Língua Inglesa" },
};
/** Educação Infantil: the two campos kept, by code. */
const CAMPOS = {
  EF: { subject: "Portuguese", name: "Escuta, fala, pensamento e imaginação" },
  ET: { subject: "Spaces, times, quantities", name: "Espaços, tempos, quantidades, relações e transformações" },
};
/** Pré-escola 1 and 2 (the profile's ages 4 and 5) take the EI03 objectives. */
const EI03_AGES = [4, 5];

/** Habilidades the BNCC prints without a final full stop (checked on the page). */
const NO_STOP = new Set(["EF67LP27"]);

const CODE = /^\((E[FI])(\d)(\d)([A-Z]{2})(\d{2})\)/;
/** Ages from an Ensino Fundamental code: "01" is the 1º ano, "15" the 1º to
 *  5º, "69" the 6º to 9º. The 1º ano is age 6. */
function agesOf(a, b) {
  const from = a === "0" ? +b : +a;
  const to = +b;
  const out = [];
  for (let y = from; y <= to; y++) out.push(y + 5);
  return out;
}

// ── Reading a page ──────────────────────────────────────────────────────────

async function pageLines(pdf, p) {
  const page = await pdf.getPage(p);
  await page.getOperatorList();
  const tc = await page.getTextContent();
  const fontName = (id) => {
    try {
      return page.commonObjs.get(id)?.name ?? "";
    } catch {
      return "";
    }
  };
  // Running headers and page numbers (7 pt, or digits alone at the foot)
  // are not text.
  const items = tc.items
    .filter((i) => i.str.trim() && i.height >= 8 && !(/^\d{1,3}$/.test(i.str.trim()) && i.transform[5] < 40))
    .map((i) => {
      const name = fontName(i.fontName);
      return { str: i.str.normalize("NFC"), x: i.transform[4], y: i.transform[5], w: i.width, h: i.height, bold: /Bold|Medium|Black/i.test(name) };
    })
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of items) {
    const line = lines.find((l) => Math.abs(l.y - it.y) < 1.6);
    if (line) line.items.push(it);
    else lines.push({ y: it.y, page: p, items: [it] });
  }
  for (const l of lines) l.items.sort((a, b) => a.x - b.x);
  return lines.sort((a, b) => b.y - a.y);
}

/** Text of some items of a line: a space where runs stand apart or carry
 *  one at the join. */
function join(items) {
  let out = "";
  let prev = null;
  for (const r of items) {
    if (prev) {
      const gap = r.x - (prev.x + prev.w);
      if (/\s$/.test(out) || /^\s/.test(r.str) || gap > 1.2) out = out.replace(/\s+$/, "") + " ";
    }
    out += prev ? r.str : r.str.trimStart();
    prev = r;
  }
  return out;
}
let dashes = 0;
function tidy(s) {
  let t = s.replace(/[\u0000-\u001f­]/g, " ").replace(/\s+/g, " ").trim();
  // A hyphen split from the next word by the line end ("gráfico- visuais").
  // Portuguese typesetting repeats the hyphen of a compound broken at it on
  // the next line ("fonema-" / "-grafema"): one hyphen.
  t = t.replace(/(\p{L})- -(\p{L})/gu, "$1-$2");
  t = t.replace(/(\p{L})- (\p{L})/gu, "$1-$2");
  // So is a slash ("linguística/ semiótica", "e/ ou").
  t = t.replace(/(\p{L})\/ (\p{L})/gu, "$1/$2");
  // A doubled full stop in the source ("comunidade..") is kept as printed.
  const n = (t.match(DASH) ?? []).length;
  dashes += n;
  return n ? t.replace(DASH, "-") : t;
}
const plain = (l) => join(l.items).replace(/\s+/g, " ").trim();

// ── Strands on the facing page ──────────────────────────────────────────────

/**
 * The row headings of a left-hand page: units (or práticas) are runs at the
 * left column's edge (x 71), joined over consecutive lines; a campo de
 * atuação (Portuguese) or an eixo (English) is a line across the table
 * starting "CAMPO", "TODOS OS CAMPOS" or "EIXO", named up to its dash.
 */
function rowHeads(lines) {
  const header = lines.find((l) => /^(UNIDADES TEMÁTICAS|PRÁTICAS DE LINGUAGEM|EIXO)/.test(plain(l)) && l.items[0].x > 60 && l.items[0].x < 80);
  if (!header) return null;
  const edge = header.items[0].x;
  const objX = header.items.find((it, k) => k > 0 && /^OBJETOS/.test(it.str.trim()))?.x ?? 300;
  const units = [];
  const fields = [];
  let lastUnit = null;
  for (const l of lines) {
    if (l.y >= header.y - 1) continue;
    const first = l.items[0];
    if (Math.abs(first.x - edge) > 2) continue;
    const t = plain(l);
    const across = /^(CAMPO|TODOS OS CAMPOS|EIXO)\b/.test(t);
    if (across) {
      fields.push({ y: l.y, name: tidy(t.split(new RegExp(`\\s[${ENDASH}-]\\s`))[0]) });
      lastUnit = null;
      continue;
    }
    // The unit is the part of the line left of the objects column.
    const left = l.items.filter((it) => it.x < objX - 5);
    // A footnote under the table ("*Considerar todas as habilidades ...").
    if (!left.length || /^\*/.test(left[0].str.trim())) continue;
    const text = tidy(join(left));
    if (lastUnit && lastUnit.y - l.y < 16 && /^[\p{Ll}(]/u.test(text)) {
      lastUnit.name = tidy(`${lastUnit.name} ${text}`);
      lastUnit.y = l.y;
      continue;
    }
    // A unit whose name sits on two lines, the second starting a capital
    // (rare): kept as two units; the first is above the row it heads.
    lastUnit = { top: l.y, y: l.y, name: text };
    units.push(lastUnit);
  }
  return { units, fields };
}

// ── Reading the habilidades ─────────────────────────────────────────────────

async function readFundamental(pdf, problems) {
  const out = [];
  let carryUnit = null;
  let carryField = null;
  let component = null;
  let open = new Map(); // column x -> a habilidade running over a page break
  let heads = null;
  for (let p = 1; p <= pdf.numPages; p++) {
    const lines = await pageLines(pdf, p);
    // A table's title ("MATEMÁTICA – 1º ANO") names its component: the
    // carried unit and field start again with a new one.
    const title = lines.find((l) => l.items[0].h >= 16 && /ANO/.test(plain(l)));
    if (title) {
      const comp = plain(title).split(new RegExp(`\s[${ENDASH}-]\s`))[0];
      if (comp !== component) carryUnit = carryField = null;
      component = comp;
    }
    const facing = rowHeads(lines);
    if (facing) {
      heads = facing;
      continue;
    }
    if (!lines.some((l) => /^HABILIDADES$/.test(plain(l)))) {
      open = new Map();
      continue;
    }
    // Columns: each x where a code starts (Portuguese 6º to 9º sets two
    // years side by side).
    const starts = [];
    for (const l of lines) for (const it of l.items) if (CODE.test(it.str.trim())) starts.push(it.x);
    const cols = [];
    for (const x of starts.sort((m, n) => m - n)) if (!cols.length || x - cols[cols.length - 1] > 30) cols.push(x);
    if (!cols.length) continue;
    const stateFor = (y) => {
      const unitsAbove = (heads?.units ?? []).filter((u) => u.top >= y - 2);
      const fieldsAbove = (heads?.fields ?? []).filter((f) => f.y >= y - 2);
      return {
        unit: unitsAbove.length ? unitsAbove[unitsAbove.length - 1].name : carryUnit,
        field: fieldsAbove.length ? fieldsAbove[fieldsAbove.length - 1].name : carryField,
      };
    };
    // One pass down the page. A line whose codes start at two x (8º | 9º)
    // opens a two-column row: its lines split at the second column until
    // every habilidade in it has ended; otherwise a line is one habilidade's,
    // across the whole width.
    const curs = new Map(open); // column x -> habilidade
    // The x where each column after the first starts (3º | 4º | 5º has two).
    let splits = curs.size > 1 ? [...curs.keys()].sort((m, n) => m - n).slice(1) : [];
    const start = (t, l) => {
      const m = CODE.exec(t);
      const [, stage, a, b, comp] = m;
      if (stage !== "EF" || !COMPONENTS[comp]) return null;
      const { unit, field } = stateFor(l.y);
      return { code: m[0].slice(1, -1), comp, ages: agesOf(a, b), strand: [field, unit].filter(Boolean).join(" : "), text: tidy(t.slice(m[0].length)), where: `p${p} y${Math.round(l.y)}` };
    };
    const closeAll = () => {
      for (const c of curs.values()) if (c) out.push(c);
      curs.clear();
    };
    for (const l of lines) {
      // Prose set left of the columns (Portuguese 6º to 9º: notes on a
      // campo) ends whatever was open.
      if (l.items[0].x < cols[0] - 3) {
        if ([...curs.values()].every((c) => !c || /[.!?”]$/.test(c.text))) closeAll();
        splits = [];
        continue;
      }
      const whole = tidy(join(l.items));
      if (/^HABILIDADES$/.test(whole) || /^\d+º ?ANO(\s+\d+º ?ANO)*$/.test(whole)) continue;
      const codeXs = l.items.filter((it) => CODE.test(it.str.trim())).map((it) => it.x);
      if (codeXs.length > 1) {
        closeAll();
        splits = codeXs.slice(1);
      } else if (codeXs.length === 1 && splits.length && Math.abs(codeXs[0] - cols[0]) < 4 && [...curs.values()].every((c) => !c || /[.!?”]$/.test(c.text))) {
        // A full-width habilidade after a row of columns.
        splits = [];
      }
      const edges = [cols[0], ...splits];
      const parts = edges.map((x, k) => [x, l.items.filter((it) => (k === 0 || it.x >= x - 3) && (k === edges.length - 1 || it.x < edges[k + 1] - 3))]);
      for (const [x, seg] of parts) {
        if (!seg.length) continue;
        const key = Math.round(x);
        const t = tidy(join(seg));
        if (CODE.test(t)) {
          const prev = curs.get(key);
          if (prev) out.push(prev);
          if (!splits.length) closeAll();
          curs.set(key, start(t, l));
          continue;
        }
        const cur = curs.get(key);
        if (cur) cur.text = tidy(`${cur.text} ${t}`);
      }
    }
    // A habilidade cut by the page carries on at the top of the next page.
    const nextOpen = new Map();
    for (const [x, c] of curs) {
      if (!c) continue;
      if (/[.!?”]$/.test(c.text)) out.push(c);
      else nextOpen.set(x, c);
    }
    open = nextOpen;
    if (heads?.units.length) carryUnit = heads.units[heads.units.length - 1].name;
    if (heads?.fields.length) carryField = heads.fields[heads.fields.length - 1].name;
    heads = null;
  }
  for (const c of open.values()) out.push(c);
  for (const s of out) if (!s.strand) problems.push(`${s.code} ${s.where}: no strand`);
  return out;
}

/**
 * Educação Infantil: each campo's table has three columns (bebês, crianças
 * bem pequenas, crianças pequenas); a row of codes, then each objective's
 * text under its code. The EI03 column is kept.
 */
async function readInfantil(pdf, problems) {
  const out = [];
  let campo = null;
  for (let p = 1; p <= pdf.numPages; p++) {
    const lines = await pageLines(pdf, p);
    const title = lines.filter((l) => l.items[0].h >= 16).map(plain).join(" ");
    const tm = /CAMPO DE EXPERIÊNCIAS “([^”]+)”/.exec(title.replace(/\s+/g, " "));
    if (tm) campo = tm[1];
    else if (/^[A-ZÇÃÕÉÍÓÚÂÊÔ ,]+”/.test(title)) campo = `${campo ?? ""} ${title.split("”")[0]}`.trim();
    if (!lines.some((l) => /^OBJETIVOS DE APRENDIZAGEM E DESENVOLVIMENTO$/.test(plain(l)))) continue;
    let cur = null;
    let col = null;
    for (const l of lines) {
      const ei3 = l.items.find((it) => /^\(EI03[A-Z]{2}\d{2}\)/.test(it.str.trim()));
      const anyCode = l.items.some((it) => /^\(EI0\d/.test(it.str.trim()));
      if (ei3) {
        if (cur) out.push(cur);
        const code = /^\((EI03[A-Z]{2}\d{2})\)/.exec(ei3.str.trim())[1];
        col = ei3.x;
        cur = CAMPOS[code.slice(4, 6)] ? { code, comp: code.slice(4, 6), text: "", where: `p${p} y${Math.round(l.y)}` } : null;
        continue;
      }
      if (anyCode || /^\d{1,3}$/.test(plain(l))) continue;
      if (cur && col !== null) {
        const right = l.items.filter((it) => it.x >= col - 3);
        if (right.length) cur.text = tidy(`${cur.text} ${join(right)}`);
      }
    }
    if (cur) out.push(cur);
  }
  for (const s of out) {
    const c = CAMPOS[s.comp];
    s.strand = `Campo de experiências : ${c.name}`;
    s.ages = EI03_AGES;
    if (!s.text) problems.push(`${s.code}: empty`);
  }
  return out;
}

// ── Building ────────────────────────────────────────────────────────────────

async function main() {
  const problems = [];
  const pdf = await getDocumentProxy(new Uint8Array(readFileSync(FILE)));
  const ef = await readFundamental(pdf, problems);
  const ei = await readInfantil(pdf, problems);
  const found = [...ei, ...ef];
  if (debug) {
    for (const s of found.filter((x) => x.comp === debug || debug === "all")) console.log(`${s.code}\t${s.ages.join(",")}\t${s.strand}\t${s.text}`);
  }
  const seen = new Map();
  const statements = [];
  // Listed by subject (Portuguese, maths, science, English), then by code.
  const order = ["EF", "ET", "LP", "MA", "CI", "LI"];
  found.sort((a, b) => order.indexOf(a.comp) - order.indexOf(b.comp) || a.code.localeCompare(b.code));
  for (const s of found) {
    if (seen.has(s.code)) {
      // The BNCC restates some habilidades on a later page: one statement.
      if (seen.get(s.code).text !== s.text) problems.push(`${s.code}: printed twice with different text`);
      continue;
    }
    if (!/^[\p{Lu}(]/u.test(s.text)) problems.push(`${s.code} ${s.where}: does not start with a capital: ${s.text}`);
    if (!/[.!?]”?$/.test(s.text) && !NO_STOP.has(s.code)) problems.push(`${s.code} ${s.where}: no full stop: ${s.text}`);
    if (s.text.length < 15) problems.push(`${s.code} ${s.where}: too short: ${s.text}`);
    const subject = (COMPONENTS[s.comp] ?? CAMPOS[s.comp]).subject;
    const st = { id: `br-bncc-${s.code.toLowerCase()}`, code: s.code, subject, strand: s.strand, ages: s.ages, text: s.text };
    seen.set(s.code, st);
    statements.push(st);
  }
  if (debug) {
    console.log(problems.join("\n"));
    console.log(`${statements.length} statements`);
    return;
  }
  if (problems.length) {
    console.error(problems.join("\n"));
    throw new Error(`${problems.length} problems: nothing written`);
  }
  writeFileSync(
    OUT,
    JSON.stringify(
      {
        source: {
          title: "Base Nacional Comum Curricular (MEC): Educação Infantil (Pré-escola, two campos de experiências) and Ensino Fundamental (Língua Portuguesa, Matemática, Ciências, Língua Inglesa)",
          file: FILE,
          url: "https://basenacionalcomum.mec.gov.br/",
          licence: BR_LICENCE,
          credit: BR_CREDIT,
        },
        statements,
      },
      null,
      1,
    ) + "\n",
  );
  const count = {};
  for (const s of statements) for (const a of s.ages) count[`${s.subject} ${a}`] = (count[`${s.subject} ${a}`] ?? 0) + 1;
  console.log(`br-bncc: ${statements.length} statements`);
  console.log(Object.entries(count).map(([k, v]) => `  ${k}: ${v}`).join("\n"));
  console.log(`dashes replaced ${dashes}`);
}

await main();
