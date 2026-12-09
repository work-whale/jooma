import { test, expect, type Page } from "@playwright/test";
import { admin, createAdmin, deleteTeacher, signIn, type TestTeacher } from "../support/users";

/*
 * Removing an ambassador from the admin console.
 *
 * Before: the only way out was "End for inactivity", and only after a review
 * ran out. "Pause code" also failed every time (signed-in users hold no grant
 * on ambassadors), yet the old toast promised nobody new could use the code.
 *
 * Now, per the signed agreement:
 *   - End with 30 days' notice (clause 3): ended now, agreement end 30 days
 *     out, so existing subscribers keep earning commission until then.
 *   - End now, broke clause 9: agreement ends today, unpaid balance forfeited.
 * Ended ambassadors leave the Current list and stay on record under Ended.
 *
 * The fake Stripe promotion code ids make the Stripe call fail, which the
 * route logs and carries on from: the database is what is checked here.
 */

const DAY = 86_400_000;
const tag = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

async function makeAmbassador(name: string) {
  const t = tag();
  const code = `ZZE${t}`.toUpperCase().slice(0, 20);
  const { data, error } = await admin
    .from("ambassadors")
    .insert({
      full_name: `${name} Endcase`,
      email: `zz-end-${t}@jooma.test`,
      approved_at: new Date(Date.now() - 60 * DAY).toISOString(),
      agreement_ends_at: new Date(Date.now() + 300 * DAY).toISOString(),
    })
    .select()
    .single();
  if (error) throw new Error(`Could not create the ambassador: ${error.message}`);
  await admin.from("ambassador_codes").insert({ ambassador_id: data!.id, promotion_code_id: `promo_zze${t}`, code });
  return { id: data!.id as string, code };
}

async function openRow(page: Page, code: string) {
  await page.goto("/admin/ambassadors");
  await page.getByPlaceholder("Name, email or code").fill(code);
  await page.getByText(code).first().click();
  await expect(page.getByTestId("referrals-panel")).toBeVisible();
}

test.describe("Ending an ambassador", () => {
  let boss: TestTeacher;
  const ambassadors: string[] = [];

  test.beforeEach(async () => {
    boss = await createAdmin("Eda");
  });

  test.afterEach(async () => {
    for (const id of ambassadors.splice(0)) await admin.from("ambassadors").delete().eq("id", id);
    await deleteTeacher(boss);
  });

  test("Pause code now actually pauses, and Resume brings it back", async ({ page }) => {
    const amb = await makeAmbassador("Paula");
    ambassadors.push(amb.id);
    await signIn(page, boss);
    await openRow(page, amb.code);

    await page.getByRole("button", { name: "Pause code" }).click();
    await expect(page.getByText(/Code paused and switched off/)).toBeVisible();
    let { data } = await admin.from("ambassadors").select("status").eq("id", amb.id).single();
    expect(data!.status).toBe("paused");

    await page.getByRole("button", { name: "Resume code" }).click();
    await expect(page.getByText(/Code resumed/)).toBeVisible();
    ({ data } = await admin.from("ambassadors").select("status").eq("id", amb.id).single());
    expect(data!.status).toBe("active");
  });

  test("30 days' notice ends them now with commission running to the notice end", async ({ page }) => {
    const amb = await makeAmbassador("Nora");
    ambassadors.push(amb.id);
    await signIn(page, boss);
    await openRow(page, amb.code);

    await page.getByRole("button", { name: "End with 30 days' notice" }).click();
    await expect(page.getByTestId("end-explainer")).toContainText("30 days' written notice");
    const submit = page.getByRole("button", { name: "End agreement and send notice" });
    await expect(submit).toBeDisabled(); // no reason yet
    await page.getByLabel("Reason for ending").fill("Closing the programme in your area.");
    await submit.click();
    await expect(page.getByText(/30 days' notice/).first()).toBeVisible();

    const { data } = await admin.from("ambassadors").select("status, agreement_ends_at, end_reason").eq("id", amb.id).single();
    expect(data!.status).toBe("ended");
    expect(data!.end_reason).toBe("Closing the programme in your area.");
    const days = (new Date(data!.agreement_ends_at).getTime() - Date.now()) / DAY;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThan(30.1);

    // Off the Active ambassadors table, kept in the Ended ambassadors table.
    await page.reload();
    await page.getByPlaceholder("Name, email or code").fill(amb.code);
    const activeCard = page.getByRole("heading", { name: "Active ambassadors" }).locator("../..");
    await expect(activeCard.getByText(amb.code)).toHaveCount(0);
    const endedCard = page.getByRole("heading", { name: "Ended ambassadors" }).locator("../..");
    await expect(endedCard.getByText(amb.code).first()).toBeVisible();
  });

  test("ending for a clause 9 break ends the agreement today and forfeits the unpaid balance", async ({ page }) => {
    const amb = await makeAmbassador("Bram");
    ambassadors.push(amb.id);
    const period = new Date().toISOString().slice(0, 7) + "-01";
    await admin.from("ambassador_commissions").insert({
      ambassador_id: amb.id,
      stripe_invoice_id: `in_zze${tag()}`,
      period,
      kind: "annual",
      plan: "pro",
      billing_interval: "year",
      amount_pence: 2000,
    });

    await signIn(page, boss);
    await openRow(page, amb.code);
    await page.getByRole("button", { name: "End now: broke clause 9" }).click();
    await expect(page.getByTestId("end-explainer")).toContainText("forfeited");
    await page.getByLabel("Reason for ending").fill("Used their own code.");
    await page.getByRole("button", { name: "End now and send notice" }).click();
    await expect(page.getByText(/agreement at once/).first()).toBeVisible();

    const { data } = await admin.from("ambassadors").select("status, agreement_ends_at").eq("id", amb.id).single();
    expect(data!.status).toBe("ended");
    expect(Math.abs(new Date(data!.agreement_ends_at).getTime() - Date.now())).toBeLessThan(5 * 60_000);
    const { data: rows } = await admin.from("ambassador_commissions").select("status").eq("ambassador_id", amb.id);
    expect(rows!.every((r) => r.status === "reversed")).toBe(true);
  });
});
