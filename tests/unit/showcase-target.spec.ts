import { test, expect } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { SHAREABLE_SLUGS } from "@/app/lib/resource-links";
import { showcaseTarget, showcaseKindLabel } from "@/app/lib/showcaseShare";
import { showcaseToolSlug } from "@/app/lib/showcaseKind";
import { V2_TOOLS } from "@/app/lib/tools";

/*
 * Which Library rows and tool results can be offered for the homepage's
 * "Made with Jooma" row, and against which id.
 *
 * The rule is the same as for share links: classroom resources only, because
 * the homepage is public and shows the teacher's full name. Anything that can
 * hold a pupil's, parent's or colleague's details never goes on it.
 *
 * Edge cases: every allowlisted slug has a target; the three older kinds keep
 * their kind and their id (a deck by presentation, the others by run); a deck
 * with no usable presentation id, an empty one or a non string one has
 * nothing; every private tool, a removed tool, nonsense and a wrong case are
 * all null; the TS list and the database's cannot drift.
 */

const PRIVATE = [
  "report-writer",
  "one-page-profile",
  "behaviour-support-plan",
  "targeted-intervention",
  "pupil-premium-planner",
  "risk-assessment",
  "smart-targets",
  "ect-report-writer",
  "letter-writer",
  "newsletter-writer",
  "meeting-planner",
  "lesson-observation-report",
  "learning-walk-report",
  "performance-management",
  "school-improvement-plan",
  "inspection-prep",
  "policy-generator",
  "eyfs-action-plan",
  "cpd-slideshow",
  // A removed tool and nonsense.
  "lesson-slideshow",
  "",
  "SLIDESHOW",
  "Lesson-Planner",
  "lesson-planner ",
];

test("every shareable slug has a target, and it points at the right id", () => {
  for (const slug of SHAREABLE_SLUGS) {
    const target = showcaseTarget({ id: "run-1", tool_slug: slug, input: { presentationId: "pres-1" } });
    expect(target, slug).not.toBeNull();
    if (slug === "slideshow") {
      expect(target, slug).toEqual({ kind: "slides", resourceId: "pres-1" });
    } else if (slug === "comprehension-generator") {
      expect(target, slug).toEqual({ kind: "comprehension", resourceId: "run-1" });
    } else if (slug === "worksheet-generator") {
      expect(target, slug).toEqual({ kind: "worksheet", resourceId: "run-1" });
    } else {
      expect(target, slug).toEqual({ kind: "resource", resourceId: "run-1" });
    }
  }
});

test("the new kind covers exactly the classroom tools that had no kind before", () => {
  const resource = SHAREABLE_SLUGS.filter(
    (slug) => showcaseTarget({ id: "r", tool_slug: slug, input: {} })?.kind === "resource",
  );
  expect(resource.sort()).toEqual(
    SHAREABLE_SLUGS.filter((s) => !["slideshow", "comprehension-generator", "worksheet-generator"].includes(s)).sort(),
  );
  // And it is not a short list by accident.
  expect(resource.length).toBe(13);
});

test("anything that can hold pupil, parent or staff details has no target", () => {
  for (const slug of PRIVATE) {
    // A presentation id must not rescue a private slug either.
    expect(showcaseTarget({ id: "run-1", tool_slug: slug, input: { presentationId: "pres-1" } }), slug).toBeNull();
  }
});

test("every real tool is either offered or deliberately private", () => {
  const slugs = V2_TOOLS.map((t) => t.href.replace("/tools/", ""));
  for (const slug of slugs) {
    const offered = showcaseTarget({ id: "r", tool_slug: slug, input: { presentationId: "p" } }) !== null;
    expect(offered, slug).toBe(SHAREABLE_SLUGS.includes(slug));
  }
});

test("a deck with no usable presentation has nothing to offer", () => {
  for (const input of [{}, { presentationId: "" }, { presentationId: 7 }, { presentationId: null }, { presentationId: ["a"] }]) {
    expect(showcaseTarget({ id: "run-1", tool_slug: "slideshow", input }), JSON.stringify(input)).toBeNull();
  }
  // Not even a missing input object.
  expect(
    showcaseTarget({ id: "run-1", tool_slug: "slideshow", input: undefined as unknown as Record<string, unknown> }),
  ).toBeNull();
});

test("a text tool does not need anything in its input", () => {
  expect(showcaseTarget({ id: "run-9", tool_slug: "lesson-planner", input: {} })).toEqual({
    kind: "resource",
    resourceId: "run-9",
  });
});

test("the label is the tool's own name for a resource, the old names for the rest", () => {
  expect(showcaseKindLabel("resource", "lesson-planner")).toBe("Lesson Plan");
  expect(showcaseKindLabel("slides", "slideshow")).toBe("Slides");
  expect(showcaseKindLabel("comprehension", null)).toBe("Comprehension");
  expect(showcaseKindLabel("worksheet", null)).toBe("Worksheet");
  // A resource whose tool is unknown still reads as something.
  expect(showcaseKindLabel("resource", "not-a-tool")).toBe("Resource");
  expect(showcaseKindLabel("resource", null)).toBe("Resource");
});

test("a showcase item's tool: the database's word, else named by its kind", () => {
  expect(showcaseToolSlug("resource", "quiz-generator")).toBe("quiz-generator");
  expect(showcaseToolSlug("slides", null)).toBe("slideshow");
  expect(showcaseToolSlug("comprehension", undefined)).toBe("comprehension-generator");
  expect(showcaseToolSlug("worksheet", null)).toBe("worksheet-generator");
  // The database's word wins over the kind.
  expect(showcaseToolSlug("worksheet", "lesson-planner")).toBe("lesson-planner");
});

/*
 * The database keeps its own copy of the list, in resource_link_slugs(), and
 * the showcase migration reuses it rather than keeping a third. The latest
 * definition of that function (the last migration file by name that defines
 * it) must equal SHAREABLE_SLUGS, and the showcase migration must call it
 * rather than carry a list of its own.
 */
const MIGRATIONS = path.join(process.cwd(), "supabase", "migrations");

function latestDefinitionOfSlugs(): string[] {
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
  let found: string[] | null = null;
  for (const f of files) {
    const sql = readFileSync(path.join(MIGRATIONS, f), "utf8");
    const m = sql.match(/function\s+(?:public\.)?resource_link_slugs\(\)[\s\S]*?array\[([\s\S]*?)\]/);
    if (m) found = [...m[1].matchAll(/'([a-z0-9-]+)'/g)].map((x) => x[1]);
  }
  if (!found) throw new Error("no migration defines resource_link_slugs()");
  return found;
}

function showcaseMigration(): string {
  const file = readdirSync(MIGRATIONS).find((f) => f.endsWith("_showcase_any_classroom_tool.sql"));
  expect(file, "showcase migration present").toBeTruthy();
  return readFileSync(path.join(MIGRATIONS, file!), "utf8");
}

test("the database's allowlist equals the TypeScript one", () => {
  expect(latestDefinitionOfSlugs().sort()).toEqual([...SHAREABLE_SLUGS].sort());
});

test("the showcase migration uses that one list and carries no second copy", () => {
  const sql = showcaseMigration();
  expect(sql).toContain("resource_link_slugs()");
  // No slug of its own: a copied list is the drift this test exists to stop.
  expect(sql).not.toMatch(/array\s*\[[^\]]*'lesson-planner'/);
});

test("the migration allows the new kind and keeps the three old ones", () => {
  const sql = showcaseMigration();
  const check = sql.match(/check\s*\(\s*kind\s+in\s*\(([^)]*)\)/i);
  expect(check, "kind check found").toBeTruthy();
  const kinds = [...check![1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]).sort();
  expect(kinds).toEqual(["comprehension", "resource", "slides", "worksheet"]);
});

test("no em or en dashes in the migration", () => {
  expect(showcaseMigration()).not.toMatch(/[–—]/);
});
