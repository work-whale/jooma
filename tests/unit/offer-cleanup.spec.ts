import { test, expect } from "@playwright/test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/*
 * Cyber Monday 2026 ended at 2026-12-07T00:00Z and its code was removed.
 *
 * One reference is allowed to stay: the switch-interval route still strips the
 * offer's Stripe coupon from a subscription that carries it, so a teacher who
 * took the offer and then moves to monthly never gets half off a month. That
 * guard names the coupon id and nothing else.
 */

const ROOT = process.cwd();
const ALLOWED = new Set(["app/api/stripe/switch-interval/route.ts"]);

function walk(rel: string, out: string[]) {
  const abs = join(ROOT, rel);
  if (statSync(abs).isDirectory()) {
    for (const entry of readdirSync(abs)) walk(`${rel}/${entry}`, out);
  } else if (/\.(ts|tsx|css)$/.test(rel)) {
    out.push(rel);
  }
  return out;
}

test("the offer's files are gone", () => {
  for (const rel of [
    "app/lib/cyber-monday.ts",
    "app/lib/useCyberMonday.ts",
    "app/api/offers/cyber-monday/route.ts",
    "app/components/landing/v2/CyberMondayBar.tsx",
    "app/components/landing/v2/CyberMondayBar.module.css",
    "app/components/v2/CyberMondayCard.tsx",
  ]) {
    expect(existsSync(join(ROOT, rel)), `${rel} is back`).toBe(false);
  }
});

test("nothing in app/ mentions the offer", () => {
  for (const file of walk("app", [])) {
    if (ALLOWED.has(file)) continue;
    const text = readFileSync(join(ROOT, file), "utf8");
    expect(text, file).not.toMatch(/cyber.?monday|CYBERMONDAY/i);
  }
});

test("switch-interval keeps only the coupon guard", () => {
  const text = readFileSync(join(ROOT, "app/api/stripe/switch-interval/route.ts"), "utf8");
  expect(text).not.toMatch(/from "@\/app\/lib\/cyber-monday"/);
  expect(text).toContain('"CYBERMONDAY-2026"');
});
