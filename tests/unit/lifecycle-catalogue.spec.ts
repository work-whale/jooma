import { test, expect } from "@playwright/test";
import { PROMPT_ORDER } from "@/app/lib/admin-v45-reports";
import { LIFECYCLE_IDS } from "@/app/lib/lifecycle-emails";
import { catalogueEntry, EMAIL_CATALOGUE, PROMPT_CATALOGUE } from "@/app/lib/admin/lifecycle-catalogue";

/*
 * Every id the "Plans results" page can show needs a plain English hover
 * card: what it is and what triggers it (Tidy phase 2). LIFECYCLE_IDS (E1 to
 * E14) is the cron's own list, read straight from the code so this cannot
 * drift from it. E16 is NOT in that list: it is sent by hand from Admin,
 * Plans (app/api/admin/launch-notice/route.ts), not by the lifecycle cron, so
 * there is no constant for it and it is hardcoded here deliberately.
 */

const EMAIL_IDS_THE_CODE_CAN_SEND = [...LIFECYCLE_IDS, "E16"];

const DASH_RE = /[–—]/; // en dash, em dash

test.describe("prompt catalogue", () => {
  for (const id of PROMPT_ORDER) {
    test(`${id} has a catalogue entry`, () => {
      const entry = catalogueEntry(id);
      expect(entry).toBeTruthy();
      expect(entry!.id).toBe(id);
    });
  }

  test("has no extra ids beyond PROMPT_ORDER", () => {
    expect(PROMPT_CATALOGUE.map((e) => e.id).sort()).toEqual([...PROMPT_ORDER].sort());
  });
});

test.describe("email catalogue", () => {
  for (const id of EMAIL_IDS_THE_CODE_CAN_SEND) {
    test(`${id} has a catalogue entry`, () => {
      const entry = catalogueEntry(id);
      expect(entry).toBeTruthy();
      expect(entry!.id).toBe(id);
    });
  }

  test("has no extra ids beyond the ones the code can send", () => {
    expect(EMAIL_CATALOGUE.map((e) => e.id).sort()).toEqual([...EMAIL_IDS_THE_CODE_CAN_SEND].sort());
  });
});

test.describe("every entry", () => {
  const all = [...PROMPT_CATALOGUE, ...EMAIL_CATALOGUE];

  test("has a non-empty name, what and trigger", () => {
    for (const e of all) {
      expect(e.name.trim().length, `${e.id} name`).toBeGreaterThan(0);
      expect(e.what.trim().length, `${e.id} what`).toBeGreaterThan(0);
      expect(e.trigger.trim().length, `${e.id} trigger`).toBeGreaterThan(0);
    }
  });

  test("has no em dash or en dash", () => {
    for (const e of all) {
      expect(DASH_RE.test(e.name), `${e.id} name`).toBe(false);
      expect(DASH_RE.test(e.what), `${e.id} what`).toBe(false);
      expect(DASH_RE.test(e.trigger), `${e.id} trigger`).toBe(false);
    }
  });

  test("has no duplicate ids across prompts and emails", () => {
    const ids = all.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
