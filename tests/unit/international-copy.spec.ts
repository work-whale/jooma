import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

import { SITE_DESCRIPTION, BRAND_DEFINITION } from "@/app/lib/seo/brand";
import { organization } from "@/app/lib/seo/jsonld";
import { TOOL_PAGES } from "@/app/lib/seo/tool-pages";
import { TOOL_SCOPE } from "@/app/lib/curricula/tool-scope";
import { faqQuestions } from "@/app/lib/landing/faq";

/*
 * Jooma serves teachers in about 80 countries, so the marketing copy must not
 * say it is "for UK teachers". Copy only: facts stay (data is stored in the UK,
 * the five UK-only tools keep their UK wording, UK curricula are still listed).
 *
 * Files that cannot be imported here (copy.ts carries `server-only`, and the
 * layouts and pages pull in React and Next) are read as text.
 */

const root = path.resolve(__dirname, "../..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

const NEW_TITLE = "Jooma: teaching resources for teachers, built around your curriculum";
const DASH = /[–—]/;

/** Every string value in a value, however deeply nested. */
function strings(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(strings);
  if (v && typeof v === "object") return Object.values(v).flatMap(strings);
  return [];
}

test.describe("home copy defaults (app/lib/copy.ts)", () => {
  const src = read("app/lib/copy.ts");
  const eyebrow = src.match(/"home\.hero\.eyebrow":\s*"([^"]*)"/)?.[1];
  const sub = src.match(/"home\.hero\.sub":\s*"([^"]*)"/)?.[1];

  test("the eyebrow says the product is built around the teacher's curriculum", () => {
    expect(eyebrow).toBe("Built for your curriculum, wherever you teach");
  });

  test("the hero sub line is for teachers everywhere, and keeps the rest of the sentence", () => {
    expect(sub).toBeDefined();
    expect(sub).not.toMatch(/UK teachers/);
    expect(sub).toMatch(/^Teaching resources for teachers, wherever you teach\. Type a topic and year group/);
    expect(sub).toContain("Try it free here, no sign up.");
  });
});

test.describe("brand lines (app/lib/seo/brand.ts)", () => {
  for (const [name, line] of [["SITE_DESCRIPTION", SITE_DESCRIPTION], ["BRAND_DEFINITION", BRAND_DEFINITION]] as const) {
    test(`${name} is not UK only`, () => {
      expect(line).not.toMatch(/UK teachers/);
      expect(line).not.toMatch(/UK curriculum/);
      expect(line).toMatch(/slides/);
      expect(line).not.toMatch(DASH);
    });
  }

  test("the definition is matched to the teacher's own curriculum", () => {
    expect(BRAND_DEFINITION).toContain("matched to your curriculum");
  });

  test("the meta description still fits where Google cuts it", () => {
    expect(SITE_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });
});

test.describe("landing FAQ (app/lib/landing/faq.ts)", () => {
  const faq = faqQuestions();

  test("no question says UK curriculum", () => {
    for (const f of faq) expect(f.q).not.toMatch(/UK curriculum/);
  });

  test("the curriculum question is about the teacher's own curriculum", () => {
    const item = faq.find((f) => f.q === "Is it aligned to my curriculum?");
    expect(item).toBeDefined();
    // UK curricula are still supported, so the answer still says so ...
    expect(item!.a).toContain("Scotland");
    expect(item!.a).toContain("Northern Ireland");
    // ... and it now says the rest of the world is too.
    expect(item!.a).toContain("international programmes");
    expect(item!.a).toMatch(/Europe, the Americas, Africa, Asia, the Middle East and Australasia/);
    expect(item!.a).not.toMatch(DASH);
  });

  test("the data fact is untouched: stored in the UK, UK GDPR", () => {
    const text = faq.map((f) => f.a).join(" ");
    expect(text).toContain("stored in the UK, in London");
    expect(text).toContain("UK GDPR");
  });
});

test.describe("organization JSON-LD (app/lib/seo/jsonld.ts)", () => {
  test("it does not claim to serve only one country", () => {
    const org = organization();
    expect(org).not.toHaveProperty("areaServed");
    // The support contact point must not claim a single country either.
    expect(JSON.stringify(org)).not.toContain("areaServed");
    // Still a real organisation node.
    expect(org["@type"]).toBe("Organization");
  });
});

test.describe("tool pages (app/lib/seo/tool-pages.ts)", () => {
  const slugOf = (href: string) => href.replace(/^\/tools\//, "");
  const ukOnly = TOOL_PAGES.filter((p) => TOOL_SCOPE[slugOf(p.href)] === "uk-only");
  const rest = TOOL_PAGES.filter((p) => TOOL_SCOPE[slugOf(p.href)] !== "uk-only");

  test("there are both kinds of page to check", () => {
    expect(ukOnly.length).toBe(5);
    expect(rest.length).toBeGreaterThan(25);
  });

  test("every page's tool has a scope", () => {
    for (const p of TOOL_PAGES) expect(TOOL_SCOPE[slugOf(p.href)], p.href).toBeDefined();
  });

  test("a page for a tool every teacher can use never says UK in its title, h1, description, intro or heading", () => {
    for (const p of rest) {
      expect(p.title, p.href).not.toMatch(/\bUK\b/);
      expect(p.h1, p.href).not.toMatch(/\bUK\b/);
      expect(p.description, p.href).not.toMatch(/\bUK\b/);
      expect(p.intro, p.href).not.toMatch(/\bUK\b/);
      expect(p.uk.heading, p.href).not.toMatch(/\bUK\b/);
    }
  });

  test("no page for a shared tool is positioned at UK teachers anywhere in its text", () => {
    for (const p of rest) {
      for (const s of strings(p)) {
        expect(s, `${p.href}: ${s}`).not.toMatch(/\bfor UK\b|\bUK (teachers|classrooms|families|school leaders|staff|exam|exams|reports|schools write|schools already)\b/i);
        expect(s, `${p.href}: ${s}`).not.toMatch(/Built for UK teachers/);
      }
    }
  });

  test("the headline pages read the way the owner decided", () => {
    const by = (slug: string) => TOOL_PAGES.find((p) => p.slug === slug)!;
    expect(by("report-writer").title).toBe("AI Report Writer for Teachers");
    expect(by("lesson-planner").title).toBe("AI Lesson Planner for Teachers");
    expect(by("lesson-planner").h1).toBe("AI lesson planner for teachers");
    expect(by("lesson-planner").description).toContain("Built around your curriculum.");
    expect(by("lesson-planner").uk.heading).toBe("Planned for your curriculum");
    expect(by("worksheet-generator").title).toBe("AI Worksheet Generator for Teachers");
    expect(by("policy-generator").title).toBe("AI School Policy Generator");
  });

  test("a genuinely UK fact is kept, but said to be for schools in the UK", () => {
    const ws = TOOL_PAGES.find((p) => p.slug === "worksheet-generator")!;
    expect(ws.uk.body).toContain("Working Towards, Expected and Greater Depth");
    expect(ws.uk.body).toMatch(/in the UK/);
    expect(ws.uk.body).toMatch(/your school system's own terms/);

    const policy = TOOL_PAGES.find((p) => p.slug === "policy-generator")!;
    expect(policy.uk.body).toMatch(/in the UK/);
    expect(policy.uk.body).toContain("DfE");
    expect(policy.uk.body).not.toMatch(/\bfor UK\b/);

    const risk = TOOL_PAGES.find((p) => p.slug === "risk-assessment-generator")!;
    expect(risk.uk.body).toContain("Health and Safety at Work Act");
    expect(risk.uk.body).toMatch(/in the UK/);
  });

  test("the five UK-only tools keep their UK page wording exactly", () => {
    const titles = Object.fromEntries(ukOnly.map((p) => [slugOf(p.href), p.title]));
    expect(titles).toEqual({
      "eyfs-planner": "AI EYFS Planner for Early Years Teachers",
      "ect-report-writer": "AI ECT Report Writer for Mentors and Induction Tutors",
      "pupil-premium-planner": "AI Pupil Premium Strategy Planner for Schools",
      "inspection-prep": "AI Ofsted Inspection Prep Questions for Schools",
      "eyfs-action-plan": "AI EYFS Action Plan Generator",
    });
  });

  test("the data-storage fact is not over-edited", () => {
    const all = TOOL_PAGES.flatMap((p) => strings(p)).join("\n");
    expect(all).toContain("stored in the UK");
    expect((all.match(/stored in the UK/g) ?? []).length).toBeGreaterThanOrEqual(5);
  });

  test("no em or en dashes, and the meta description still fits", () => {
    for (const p of TOOL_PAGES) {
      for (const s of strings(p)) expect(s, p.href).not.toMatch(DASH);
      expect(p.description.length, p.href).toBeLessThanOrEqual(160);
    }
  });
});

test.describe("pages and components read as text", () => {
  test("the site titles name the curriculum, not the country", () => {
    const layout = read("app/layout.tsx");
    expect((layout.match(new RegExp(NEW_TITLE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) ?? []).length).toBe(3);
    expect(layout).not.toMatch(/UK teachers/);

    const page = read("app/page.tsx");
    expect(page).toContain('title: "Jooma: teaching resources, made in about a minute"');
    expect(page).not.toMatch(/UK teaching resources/);
  });

  test("the share image says teachers, with no UK", () => {
    const og = read("app/opengraph-image.tsx");
    expect(og).toContain("Teaching resources for teachers, made in about a minute.");
    expect(og).not.toMatch(/UK teachers/);
  });

  test("the footer says your curriculum but keeps Made in the UK", () => {
    const footer = read("app/components/landing/v2/SiteFooter.tsx");
    expect(footer).toContain("Teaching resources built around your curriculum.");
    expect(footer).not.toContain("built around the UK curriculum");
    expect(footer).toContain("Made in the UK");
  });

  test("llms.txt serves teachers everywhere but keeps the London storage fact", () => {
    const llms = read("app/llms.txt/route.ts");
    expect(llms).toContain("a web app for teachers and school leaders. A teacher picks a tool");
    expect(llms).not.toContain("school leaders in the UK. A teacher");
    expect(llms).not.toContain("written around the UK national curricula");
    expect(llms).toContain("around the world");
    expect(llms).toContain("international programmes");
    expect(llms).toContain("stored in the UK (London)");
  });

  test("about, teacher-tools and trust are not UK-only, and about keeps the storage fact", () => {
    const about = read("app/about/page.tsx");
    expect(about).not.toMatch(/UK teachers/);
    expect(about).not.toContain("Built around the UK curriculum");
    expect(about).toContain("Built around your curriculum");
    expect(about).toContain("your work is stored in the UK");

    const tt = read("app/teacher-tools/page.tsx");
    expect(tt).not.toMatch(/UK teachers/);
    expect(tt).toContain("for teachers and school leaders");

    const trust = read("app/trust/page.tsx");
    expect(trust).not.toContain("for UK schools and trusts");
    expect(trust).toContain("for schools and trusts");
    expect(trust).toContain("stored in the UK, in London");
    expect(trust).toContain("UK GDPR");
  });

  test("the locked assistant promises answers grounded in the teacher's curriculum", () => {
    const locked = read("app/components/assistant/AssistantLocked.tsx");
    expect(locked).toContain("Answers grounded in your curriculum and classroom practice");
    expect(locked).not.toContain("UK curriculum");
  });
});
