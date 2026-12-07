import { test, expect } from "@playwright/test";
import { admin, createAdminWithRole, createTeacher, deleteTeacher, signIn, type TestTeacher } from "../support/users";
import { buildInvoiceDetail } from "@/app/lib/admin/invoice-detail";

/*
 * Payments & Invoices: clicking a reference opens the payment drawer.
 *
 * The detail route reads Stripe live, so it is mocked here (page.route) with
 * output from the real buildInvoiceDetail; the rules behind it are in
 * tests/unit/admin-invoice-detail.spec.ts. One real call proves the route
 * itself refuses a teacher who is not staff: it reads with the service role,
 * so its own see_money check is the only thing in the way.
 */

let owner: TestTeacher | null = null;
let teacher: TestTeacher | null = null;
let invoiceId: string | null = null;
const REF = `E2E-DRAWER-${Date.now()}`;

test.beforeAll(async () => {
  owner = await createAdminWithRole("Olive", "super_admin");
  teacher = await createTeacher("Tess");
  const { data, error } = await admin
    .from("invoices")
    .insert({ reference: REF, user_id: teacher.id, type: "card", amount_gbp: 11.99, status: "paid", paid_at: new Date(Date.now() + 60_000).toISOString(), method: "Card" })
    .select("id")
    .single();
  if (error) throw error;
  invoiceId = data.id as string;
});

test.afterAll(async () => {
  if (invoiceId) await admin.from("invoices").delete().eq("id", invoiceId);
  await deleteTeacher(owner);
  await deleteTeacher(teacher);
});

test("clicking a reference shows dates, card, refund and Stripe links", async ({ page }) => {
  const S = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);
  const detail = buildInvoiceDetail(
    {
      id: invoiceId!, reference: REF, type: "card", status: "paid", amount_gbp: 11.99, due_at: null,
      paid_at: "2026-12-01T09:05:00Z", method: "Card", po_number: null, attempt_count: 1, failure_reason: null,
      created_at: "2026-12-01T08:00:00Z", updated_at: "2026-12-01T09:05:00Z", stripe_invoice_id: "in_test",
      stripe_charge_id: "ch_test", school_name: null, email: teacher!.email,
    },
    null,
    {
      id: "ch_test", livemode: false, created: S("2026-12-01T09:05:00Z"), amount: 1199, amount_refunded: 500,
      receipt_url: "https://pay.stripe.com/receipts/x", card: { brand: "visa", last4: "4242" },
      refunds: [{ amount: 500, created: S("2026-12-03T12:00:00Z"), reason: "requested_by_customer", status: "succeeded" }],
    },
    null,
  );
  await page.route(`**/api/admin/invoices/${invoiceId}`, (route) => route.fulfill({ json: detail }));

  await signIn(page, owner!);
  await page.goto("/admin/revenue");
  await page.getByRole("button", { name: REF }).first().click();

  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("heading", { name: REF })).toBeVisible();
  await expect(drawer).toContainText("Raised");
  await expect(drawer).toContainText("Paid");
  await expect(drawer).toContainText("Visa ending 4242");
  await expect(drawer).toContainText("Refunds (part)");
  await expect(drawer).toContainText("Requested by customer");
  await expect(drawer.getByRole("link", { name: "Receipt" })).toHaveAttribute("href", "https://pay.stripe.com/receipts/x");
  await expect(drawer.getByRole("link", { name: "Open in Stripe" })).toHaveAttribute(
    "href",
    "https://dashboard.stripe.com/test/invoices/in_test",
  );
});

test("the real route answers staff with our own row when there is no Stripe link", async ({ page }) => {
  await signIn(page, owner!);
  const res = await page.request.get(`/api/admin/invoices/${invoiceId}`);
  expect(res.status()).toBe(200);
  const d = await res.json();
  expect(d.reference).toBe(REF);
  expect(d.payer).toBe(teacher!.email);
  expect(d.stripeError).toBeNull();
  expect(d.dates.map((x: { label: string }) => x.label)).toEqual(["Raised", "Paid"]);
});

test("the detail route refuses a teacher who is not staff", async ({ page }) => {
  await signIn(page, teacher!);
  const res = await page.request.get(`/api/admin/invoices/${invoiceId}`);
  expect(res.status()).toBe(403);
  expect(JSON.stringify(await res.json())).not.toContain(REF);
});
