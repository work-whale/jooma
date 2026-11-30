import { test, expect, type Page } from "@playwright/test";
import Stripe from "stripe";
import { admin, createTeacher, deleteTeacher, signIn, type TestTeacher } from "../support/users";
import { CYBER_MONDAY, cyberMondayActive } from "@/app/lib/cyber-monday";

/*
 * Cyber Monday 2026, end to end, against the staging app and the Stripe
 * SANDBOX (never live: the key is checked below).
 *
 * What this pins:
 *   1. A yearly checkout gets CYBERMONDAY applied by the server and charges
 *      half (Pro £35.99); a monthly checkout gets nothing applied.
 *   2. A live monthly subscriber switching to yearly is quoted and charged
 *      half the year less the unused month, and the coupon is spent on that
 *      invoice (not carried to next year).
 *   3. During a Stripe trial the coupon attaches on the way to yearly and is
 *      taken off again on the way back to monthly (it must never halve a
 *      monthly bill).
 *   4. The offer endpoint tells each teacher the right thing.
 *   5. The landing bar: countdown, copy, dismiss that survives a reload, gone
 *      at zero, never under the cookie banner; the price cards show the offer.
 *   6. Today: the card and nudge per audience, and Not now hides both.
 *
 * Skipped wholesale once the offer is over: every assertion here is about the
 * window. The deadline itself is pinned in tests/unit/cyber-monday.spec.ts.
 */

const KEY = process.env.STRIPE_SECRET_KEY ?? "";
const stripe = new Stripe(KEY);
const PRO_MONTHLY = process.env.STRIPE_PRICE_PRO_MONTHLY!;
const PRO_YEARLY = process.env.STRIPE_PRICE_PRO_YEARLY!;

test.skip(!cyberMondayActive(), "The Cyber Monday window is over");
test.skip(!KEY.startsWith("sk_test_"), "Sandbox key only");

const sessionId = (url: string) => url.match(/cs_test_[A-Za-z0-9]+/)?.[0] ?? null;

test.describe("Cyber Monday: Stripe", () => {
  let teacher: TestTeacher;
  const customers: string[] = [];

  test.beforeEach(async () => {
    teacher = await createTeacher("Cyrus");
  });
  test.afterEach(async () => {
    for (const id of customers.splice(0)) await stripe.customers.del(id).catch(() => {});
    await deleteTeacher(teacher);
  });

  async function subscribe(opts: { price: string; trialDays?: number }): Promise<Stripe.Subscription> {
    const customer = await stripe.customers.create({
      email: teacher.email,
      payment_method: "pm_card_visa",
      invoice_settings: { default_payment_method: "pm_card_visa" },
    });
    customers.push(customer.id);
    const sub = await stripe.subscriptions.create({
      customer: customer.id,
      items: [{ price: opts.price }],
      metadata: { userId: teacher.id },
      ...(opts.trialDays ? { trial_period_days: opts.trialDays } : {}),
    });
    const { error } = await admin
      .from("profiles")
      .update({
        plan: "pro",
        subscription_status: sub.status,
        stripe_customer_id: customer.id,
        stripe_subscription_id: sub.id,
        cancel_at_period_end: false,
        current_period_end: new Date(sub.items.data[0].current_period_end * 1000).toISOString(),
      })
      .eq("id", teacher.id);
    if (error) throw error;
    return sub;
  }

  const couponsOn = (s: Stripe.Subscription) =>
    (s.discounts ?? []).map((d) => {
      const raw = d as unknown as { source?: { coupon?: string | { id: string } }; coupon?: { id: string } };
      const c = raw.source?.coupon ?? raw.coupon;
      return typeof c === "string" ? c : c?.id;
    });

  test("a yearly checkout is half price, applied by the server", async ({ page }) => {
    await signIn(page, teacher);
    const res = await page.request.post("/api/stripe/checkout", { data: { plan: "pro", interval: "year" } });
    expect(res.ok()).toBe(true);
    const id = sessionId((await res.json()).url);
    expect(id).not.toBeNull();
    const session = await stripe.checkout.sessions.retrieve(id!, { expand: ["discounts.promotion_code"] });
    expect(session.amount_subtotal).toBe(7199);
    expect(session.amount_total).toBe(3599);
    const promo = session.discounts?.[0]?.promotion_code as Stripe.PromotionCode | undefined;
    expect(promo?.code).toBe(CYBER_MONDAY.code);
    await stripe.checkout.sessions.expire(id!);
  });

  test("a monthly checkout is full price, with the code box as before", async ({ page }) => {
    await signIn(page, teacher);
    const res = await page.request.post("/api/stripe/checkout", { data: { plan: "pro", interval: "month" } });
    const id = sessionId((await res.json()).url)!;
    const session = await stripe.checkout.sessions.retrieve(id);
    expect(session.amount_total).toBe(799);
    expect(session.discounts ?? []).toHaveLength(0);
    await stripe.checkout.sessions.expire(id);
  });

  test("monthly to yearly is quoted and charged half the year less the unused month", async ({ page }) => {
    const sub = await subscribe({ price: PRO_MONTHLY });
    await signIn(page, teacher);

    const preview = await page.request.get("/api/stripe/switch-interval?interval=year");
    const quoted = (await preview.json()) as { amountDuePence: number; prorationDate: number; kind: string };
    expect(quoted.kind).toBe("now");
    // £35.99 less (almost all of) the £7.99 month just paid.
    expect(quoted.amountDuePence).toBeGreaterThanOrEqual(2800);
    expect(quoted.amountDuePence).toBeLessThan(2900);

    const res = await page.request.post("/api/stripe/switch-interval", {
      data: { interval: "year", prorationDate: quoted.prorationDate },
    });
    expect(res.ok()).toBe(true);

    const after = await stripe.subscriptions.retrieve(sub.id, { expand: ["latest_invoice", "discounts"] });
    expect(after.items.data[0].price.id).toBe(PRO_YEARLY);
    const invoice = after.latest_invoice as Stripe.Invoice;
    expect(invoice.status).toBe("paid");
    expect(invoice.amount_paid).toBe(quoted.amountDuePence);
    // Duration once: spent on this invoice, so next year renews at £71.99.
    expect(couponsOn(after)).not.toContain(CYBER_MONDAY.couponId);
  });

  test("in a trial the coupon goes on with yearly and comes off with monthly", async ({ page }) => {
    const sub = await subscribe({ price: PRO_MONTHLY, trialDays: 3 });
    await signIn(page, teacher);

    let res = await page.request.post("/api/stripe/switch-interval", { data: { interval: "year" } });
    expect(res.ok()).toBe(true);
    let after = await stripe.subscriptions.retrieve(sub.id, { expand: ["discounts"] });
    expect(after.items.data[0].price.id).toBe(PRO_YEARLY);
    expect(couponsOn(after)).toContain(CYBER_MONDAY.couponId);

    res = await page.request.post("/api/stripe/switch-interval", { data: { interval: "month" } });
    expect(res.ok()).toBe(true);
    after = await stripe.subscriptions.retrieve(sub.id, { expand: ["discounts"] });
    expect(after.items.data[0].price.id).toBe(PRO_MONTHLY);
    expect(couponsOn(after)).not.toContain(CYBER_MONDAY.couponId);
  });

  test("the offer endpoint: a teacher with no plan is a buyer, a monthly payer is monthly", async ({ page }) => {
    await signIn(page, teacher);
    let body = await (await page.request.get("/api/offers/cyber-monday")).json();
    expect(body).toMatchObject({ active: true, audience: "buyer", plan: "pro", figures: { now: 35.99 } });

    await subscribe({ price: PRO_MONTHLY });
    body = await (await page.request.get("/api/offers/cyber-monday")).json();
    expect(body).toMatchObject({ audience: "monthly", plan: "pro" });
  });

  test("the offer endpoint: already yearly is annual", async ({ page }) => {
    await subscribe({ price: PRO_YEARLY });
    await signIn(page, teacher);
    const body = await (await page.request.get("/api/offers/cyber-monday")).json();
    expect(body).toMatchObject({ audience: "annual" });
  });

  test("the offer endpoint refuses someone signed out", async ({ request }) => {
    const res = await request.get("/api/offers/cyber-monday");
    expect(res.status()).toBe(401);
  });
});

test.describe("Cyber Monday: landing page", () => {
  test("the bar counts down, copies the code, and a dismissal survives a reload", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/");
    const bar = page.getByTestId("cm-bar");
    await expect(bar).toBeVisible();
    await expect(bar).toContainText("50% off every yearly plan");

    const sec = bar.getByTestId("cm-bar-countdown");
    const first = await sec.textContent();
    await expect.poll(async () => sec.textContent(), { timeout: 4000 }).not.toBe(first);

    await bar.getByTestId("cm-bar-copy").click();
    await expect(bar.getByTestId("cm-bar-copy")).toContainText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("CYBERMONDAY");

    await expect(bar.getByTestId("cm-bar-claim")).toHaveAttribute("href", "#pricing");

    await bar.getByTestId("cm-bar-close").click();
    await expect(bar).toBeHidden();
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("cm-bar")).toBeHidden();
  });

  test("the cookie banner sits above the bar, never on it", async ({ page }) => {
    // The suite pre-accepts cookies (consent-state.json); #cookie-settings
    // opens the banner anyway, exactly as the footer link does.
    await page.goto("/#cookie-settings");
    const bar = page.getByTestId("cm-bar");
    const banner = page.getByTestId("cookie-banner");
    await expect(bar).toBeVisible();
    await expect(banner).toBeVisible();
    // The bar measures itself after paint; let the lift settle.
    await expect
      .poll(async () => {
        const b = (await bar.boundingBox())!;
        const c = (await banner.boundingBox())!;
        return c.y + c.height <= b.y + 1;
      })
      .toBe(true);
  });

  test("the bar takes itself away when the countdown reaches zero", async ({ page }) => {
    // A minute before the deadline in the browser, then two minutes on: the
    // interval fires past zero and the bar removes itself.
    await page.clock.install({ time: Date.parse(CYBER_MONDAY.endsAt) - 60_000 });
    await page.goto("/");
    await expect(page.getByTestId("cm-bar")).toBeVisible();
    await page.clock.fastForward(120_000);
    await expect(page.getByTestId("cm-bar")).toBeHidden();
  });

  test("the price cards open on yearly with the offer price and the normal price struck", async ({ page }) => {
    await page.goto("/#pricing");
    const pro = page.getByTestId("pricing-pro");
    await expect(pro.getByTestId("pricing-pro-price")).toContainText("£35.99");
    await expect(pro.getByTestId("pricing-pro-price")).toContainText("for your first year");
    await expect(pro.getByTestId("pricing-pro-was")).toContainText("£71.99");
    await expect(page.getByTestId("pricing-standard-price")).toContainText("£23.99");
    await expect(page.getByTestId("pricing-max-price")).toContainText("£71.99");

    await page.getByText("Monthly", { exact: true }).first().click();
    await expect(pro.getByTestId("pricing-pro-price")).toContainText("£7.99");
    await expect(pro.getByTestId("pricing-pro-was")).toHaveCount(0);
  });
});

test.describe("Cyber Monday: dashboard", () => {
  let teacher: TestTeacher;
  test.beforeEach(async () => {
    teacher = await createTeacher("Cleo");
  });
  test.afterEach(async () => {
    await deleteTeacher(teacher);
  });

  async function mockAudience(page: Page, audience: string, plan = "pro") {
    const figures =
      plan === "pro"
        ? { normal: 71.99, now: 35.99, perMonth: 2.99, monthly: 7.99, twelveMonthly: 95.88, saveVsYear: 36, saveVsMonthly: 59.89 }
        : { normal: 47.99, now: 23.99, perMonth: 1.99, monthly: 4.99, twelveMonthly: 59.88, saveVsYear: 24, saveVsMonthly: 35.89 };
    await page.route("**/api/offers/cyber-monday", (r) =>
      r.fulfill({ json: { active: true, endsAt: CYBER_MONDAY.endsAt, code: "CYBERMONDAY", audience, plan, figures } }),
    );
  }

  test("a buyer sees a year of Pro, the nudge, and Not now hides both for good", async ({ page }) => {
    // Tall enough for the nudge, which steps aside on short screens.
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, teacher);
    await page.goto("/dashboard");
    const card = page.getByTestId("cm-card");
    await expect(card).toBeVisible();
    await expect(card.getByTestId("cm-card-head")).toHaveText("Get a year of Pro for £35.99");
    // White on the dark card: Today's own heading rules once painted it dark.
    await expect(card.getByTestId("cm-card-head")).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(card.getByTestId("cm-card-claim")).toHaveAttribute(
      "href",
      "/pricing?plan=pro&interval=year&from=cyber-monday",
    );
    await expect(page.getByTestId("cm-nudge")).toBeVisible();

    await card.getByTestId("cm-card-later").click();
    await expect(card).toBeHidden();
    await expect(page.getByTestId("cm-nudge")).toBeHidden();
    await page.reload();
    await expect(page.getByTestId("today-subline")).toBeVisible();
    await expect(page.getByTestId("cm-card")).toBeHidden();
  });

  test("a monthly payer is pitched their own plan, yearly", async ({ page }) => {
    await signIn(page, teacher);
    await mockAudience(page, "monthly", "standard");
    await page.goto("/dashboard");
    await expect(page.getByTestId("cm-card-head")).toHaveText("You are paying £4.99 a month. Pay £1.99 instead.");
    await expect(page.getByTestId("cm-card-claim")).toHaveAttribute(
      "href",
      "/pricing?plan=standard&interval=year&from=cyber-monday",
    );
  });

  test("someone already yearly is sold nothing", async ({ page }) => {
    await signIn(page, teacher);
    await mockAudience(page, "annual");
    await page.goto("/dashboard");
    await expect(page.getByTestId("cm-card-annual")).toBeVisible();
    await expect(page.getByTestId("cm-card")).toHaveCount(0);
    await expect(page.getByTestId("cm-nudge")).toHaveCount(0);
  });

  test("on a short screen the nudge steps aside so the plan block stays below the meter", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await signIn(page, teacher);
    await mockAudience(page, "buyer");
    await page.goto("/dashboard");
    await expect(page.getByTestId("cm-card")).toBeVisible();
    await expect(page.getByTestId("cm-nudge")).toBeHidden();
  });

  test("Claim lands on yearly cards at the offer price", async ({ page }) => {
    await signIn(page, teacher);
    await page.goto("/pricing?plan=pro&interval=year&from=cyber-monday");
    await expect(page.getByTestId("cm-picker-note")).toContainText("50% off your first year");
    await expect(page.getByText("£35.99").first()).toBeVisible();
    await expect(page.getByText("for your first year").first()).toBeVisible();
  });
});
