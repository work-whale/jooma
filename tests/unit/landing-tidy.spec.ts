import { test, expect } from "@playwright/test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/*
 * The landing tidy, held in place.
 *
 * Landing copy lives in components as well as in app/lib, so these read the
 * source text. Each check fails against the old code: the invented colleagues,
 * the repeated tool count, the price in the value band, the dead demo files,
 * the narrow language check and the picture settings are all things that came
 * back easily before and would again without a guard.
 */

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

function walk(rel: string, out: string[] = []): string[] {
  const abs = join(ROOT, rel);
  if (statSync(abs).isFile()) {
    if (/\.(tsx?|css)$/.test(rel)) out.push(rel);
    return out;
  }
  for (const entry of readdirSync(abs)) walk(`${rel}/${entry}`, out);
  return out;
}

const LANDING_FILES = [
  "app/page.tsx",
  ...walk("app/components/landing"),
  ...walk("app/lib/landing"),
  "app/lib/copy.ts",
];

test.describe("invented people", () => {
  test("no made-up colleague appears anywhere on the landing page", () => {
    const banned = ["Sarah M", "Danny O", "Mark L", "Year 3, London", "Deputy Head"];
    for (const file of LANDING_FILES) {
      const text = read(file);
      for (const name of banned) {
        expect(text.includes(name), `${file} still contains "${name}"`).toBe(false);
      }
    }
  });
});

test.describe("repeated claims", () => {
  // The tool count is said where a visitor expects it: the hero, the tools
  // grid and the FAQ. Anywhere else it is the same sentence three more times.
  const MAY_STATE_TOOL_COUNT = new Set([
    "app/components/landing/v2/HeroV3.tsx",
    "app/components/landing/v2/ToolsGrid.tsx",
    "app/lib/landing/faq.ts",
  ]);

  test("the tool count is only stated in the hero, tools grid and FAQ", () => {
    const count = /thirty[- ]five|\b35\s+tools|toolCount\s*=\s*35/i;
    for (const file of LANDING_FILES.filter((f) => /\.tsx?$/.test(f))) {
      if (MAY_STATE_TOOL_COUNT.has(file)) continue;
      expect(count.test(read(file)), `${file} states the tool count`).toBe(false);
    }
  });

  test("the hero, tools grid and FAQ still say it", () => {
    for (const file of MAY_STATE_TOOL_COUNT) {
      expect(/thirty[- ]five|\b35\b/i.test(read(file)), `${file} lost the tool count`).toBe(true);
    }
  });

  test("the value band does not quote a price", () => {
    const band = read("app/components/landing/v2/ValueBand.tsx");
    expect(band).not.toMatch(/priceMonthly|priceYearly|planCardPrice/);
    expect(band).not.toContain("£");
    // The pricing section and the FAQ keep it.
    expect(read("app/components/landing/v2/Pricing.tsx").length).toBeGreaterThan(0);
    expect(read("app/lib/landing/faq.ts")).toContain("planCardPrice");
  });

  test("the value band no longer claims free refining, which the Free plan caps", () => {
    const band = read("app/components/landing/v2/ValueBand.tsx");
    expect(band).not.toMatch(/Free to refine/i);
    expect(band).not.toMatch(/>\s*Free\s*</);
  });
});

test.describe("dead code stays deleted", () => {
  test("the unused demo components and their content module are gone", () => {
    for (const rel of [
      "app/components/landing/v2/DemoSlides.tsx",
      "app/components/landing/v2/DemoComprehension.tsx",
      "app/components/landing/v2/DemoWorksheet.tsx",
      "app/lib/landing/demo-content.ts",
    ]) {
      expect(existsSync(join(ROOT, rel)), `${rel} is back`).toBe(false);
    }
  });

  test("nothing imports the deleted modules", () => {
    for (const file of LANDING_FILES.filter((f) => /\.tsx?$/.test(f))) {
      const text = read(file);
      expect(text, file).not.toMatch(/landing\/demo-content|\.\/Demo(Slides|Comprehension|Worksheet)["']/);
    }
  });

  test("the Jooma Slides and Comprehension showcases are gone from the landing page", () => {
    const page = read("app/page.tsx");
    expect(page).not.toContain('eyebrow="Jooma Slides"');
    expect(page).not.toContain('eyebrow="Comprehension"');
    expect(page).toContain("AskJoDemo");
  });

  test("the old showcase visuals and their demo CSS are gone", () => {
    for (const rel of [
      "app/components/landing/v2/ShowcaseVisuals.tsx",
      "app/components/landing/v2/DemoSlides.module.css",
      "app/components/landing/v2/DemoComprehension.module.css",
      // Orphaned once DemoWorksheet.tsx went: nothing imported the CSS module
      // on its own.
      "app/components/landing/v2/DemoWorksheet.module.css",
    ]) {
      expect(existsSync(join(ROOT, rel)), `${rel} is back`).toBe(false);
    }
  });

  test("Ask Jo sits between Inside Jooma and the Staffroom", () => {
    const page = read("app/page.tsx");
    const insideJooma = page.indexOf("<InsideJooma");
    const askJo = page.indexOf("<AskJoDemo");
    const staffroom = page.indexOf("<Staffroom");
    expect(insideJooma).toBeGreaterThan(-1);
    expect(askJo).toBeGreaterThan(-1);
    expect(staffroom).toBeGreaterThan(-1);
    expect(insideJooma).toBeLessThan(askJo);
    expect(askJo).toBeLessThan(staffroom);
  });

  test("the unused hero button and reassure copy keys are gone from the code", () => {
    const copy = read("app/lib/copy.ts");
    // Quoted: a comment may still say why they went, a key may not remain.
    expect(copy).not.toContain('"home.hero.cta"');
    expect(copy).not.toContain('"home.hero.reassure"');
    const surfaces = read("app/admin/copy/surfaces.ts");
    expect(surfaces).not.toContain('"home.hero.cta"');
    expect(surfaces).not.toContain('"home.hero.reassure"');
    // The keys that ARE rendered are still there.
    for (const key of ["home.hero.eyebrow", "home.hero.h1", "home.hero.sub", "dash.empty.title", "dash.empty.body"]) {
      expect(copy).toContain(key);
    }
  });
});

test.describe("language check scope", () => {
  test("covers the whole landing directory, not just v2 and NavAuth", () => {
    const script = read("scripts/check-language.mjs");
    expect(script).toContain('"app/components/landing"');
    expect(script).not.toContain('"app/components/landing/v2"');
    expect(script).not.toContain("six V1 components");
  });
});

test.describe("the dashboard picture", () => {
  test("is requested sharp: quality 90 is on the allowlist and on the image", () => {
    const config = read("next.config.ts");
    const m = config.match(/qualities:\s*\[([^\]]*)\]/);
    expect(m, "next.config.ts has no images.qualities").not.toBeNull();
    const allowed = m![1].split(",").map((s) => Number(s.trim()));
    // 75 is the default every other image uses; dropping it would coerce them.
    expect(allowed).toContain(75);
    expect(allowed).toContain(90);

    const image = read("app/components/landing/v2/InsideJooma.tsx");
    expect(image).toContain("quality={90}");
    expect(image).toContain("/landing/inside-jooma.png");
    // The real asset is 2360x1476 (shot at its real width, 88af2cb); the
    // dimensions below are that image halved, nominally 16:10. 2360/1476 is
    // not an exact 1.6, so the ratio check uses a tolerance rather than
    // demanding five-decimal precision against a nominal number.
    const w = Number(image.match(/width=\{(\d+)\}/)![1]);
    const h = Number(image.match(/height=\{(\d+)\}/)![1]);
    expect(w).toBe(1180);
    expect(h).toBe(738);
    expect(w / h).toBeCloseTo(1.6, 2);
  });

  test("every quality used by an Image in the app is on the allowlist", () => {
    const config = read("next.config.ts");
    const allowed = config
      .match(/qualities:\s*\[([^\]]*)\]/)![1]
      .split(",")
      .map((s) => Number(s.trim()));
    for (const file of walk("app").filter((f) => f.endsWith(".tsx"))) {
      for (const m of read(file).matchAll(/quality=\{(\d+)\}/g)) {
        expect(allowed, `${file} uses quality ${m[1]}`).toContain(Number(m[1]));
      }
    }
  });
});
