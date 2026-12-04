import { test, expect } from "@playwright/test";
import { admin, createAdmin, createTeacher, deleteTeacher, signIn, type TestTeacher } from "../support/users";

/*
 * The full profile of an approved ambassador.
 *
 * Before: once approved, the admin could only see payout and channels. The
 * mobile, address, date of birth, tax, signature and the applicant's note were
 * all still in the database but not on screen. Now each ambassador row has a
 * "View profile" button that opens the same record read-only, with an admin
 * note the admin can save. The profile must never offer Approve or Decline.
 *
 * Fixtures are on @jooma.test and removed afterwards.
 */

const DAY = 86_400_000;
const tag = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

async function makeApproved(teacher: TestTeacher) {
  const t = tag();
  const code = `ZZP${t}`.toUpperCase().slice(0, 20);
  const { data: applicationId, error } = await admin.rpc("submit_ambassador_application", {
    p_user_id: teacher.id,
    payload: {
      first_name: teacher.firstName,
      last_name: teacher.surname,
      email: teacher.email,
      mobile: "07700 900555",
      date_of_birth: "1990-04-18",
      address_line: "14 Profile Road",
      town: "Leeds",
      postcode: "LS1 4PR",
      instagram: `zzpg${t}`,
      reach: "1k_5k",
      note: "I run a Year 5 club and a small newsletter.",
      payout_method: "paypal",
      account_holder: `${teacher.firstName} ${teacher.surname}`,
      paypal_email: `pp-${t}@example.com`,
      tax_status: "self_assessment",
      requested_code: code,
      agreement_version: "0.5",
      signature_name: `${teacher.firstName} ${teacher.surname}`,
      declarations: { read: true, tax: true, disclosure: true },
    },
  });
  if (error) throw new Error(`Could not submit: ${error.message}`);

  const ends = new Date(Date.now() + 300 * DAY).toISOString();
  const { data: amb, error: ambError } = await admin
    .from("ambassadors")
    .insert({
      full_name: `${teacher.firstName} ${teacher.surname}`,
      email: teacher.email,
      user_id: teacher.id,
      application_id: applicationId,
      approved_at: new Date(Date.now() - 30 * DAY).toISOString(),
      agreement_ends_at: ends,
      notes: "Met at a conference.",
    })
    .select()
    .single();
  if (ambError) throw new Error(`Could not create the ambassador: ${ambError.message}`);
  await admin
    .from("ambassador_applications")
    .update({ status: "approved", ambassador_id: amb!.id, reviewed_at: new Date(Date.now() - 30 * DAY).toISOString() })
    .eq("id", applicationId);
  await admin
    .from("ambassador_codes")
    .insert({ ambassador_id: amb!.id, promotion_code_id: `promo_zz${t}`, code });
  return { ambassadorId: amb!.id as string, code, name: `${teacher.firstName} ${teacher.surname}` };
}

test.describe("Ambassador profile (admin)", () => {
  let boss: TestTeacher;
  const people: TestTeacher[] = [];
  const ambassadors: string[] = [];

  test.beforeEach(async () => {
    boss = await createAdmin("Bea");
  });

  test.afterEach(async () => {
    for (const id of ambassadors.splice(0)) await admin.from("ambassadors").delete().eq("id", id);
    for (const p of people.splice(0)) {
      await admin.from("ambassador_applications").delete().eq("user_id", p.id);
      await deleteTeacher(p);
    }
    await deleteTeacher(boss);
  });

  test("shows what they gave when they applied, offers no decision, and keeps an admin note", async ({ page }) => {
    const teacher = await createTeacher("Priya");
    people.push(teacher);
    const amb = await makeApproved(teacher);
    ambassadors.push(amb.ambassadorId);

    await signIn(page, boss);
    await page.goto("/admin/ambassadors");
    await page.getByPlaceholder("Name, email or code").fill(amb.code);
    await page.getByRole("button", { name: "View profile" }).click();

    // What they gave on the application is still there after approval.
    await expect(page.getByText("07700 900555")).toBeVisible();
    await expect(page.getByText("14 Profile Road, Leeds LS1 4PR")).toBeVisible();
    await expect(page.getByText("I run a Year 5 club and a small newsletter.")).toBeVisible();

    // Read-only: no decision is on offer.
    await expect(page.getByRole("button", { name: /Approve and issue code/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Decline$/ })).toHaveCount(0);
    await expect(page.getByLabel("Percent off")).toHaveCount(0);

    // The admin note shows what is stored, and a new one survives a reload.
    const notes = page.getByLabel("Admin notes");
    await expect(notes).toHaveValue("Met at a conference.");
    await notes.fill("  Wants to run a webinar in January.  ");
    await page.getByRole("button", { name: "Save note" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();

    await page.reload();
    await page.getByPlaceholder("Name, email or code").fill(amb.code);
    await page.getByRole("button", { name: "View profile" }).click();
    await expect(page.getByLabel("Admin notes")).toHaveValue("Wants to run a webinar in January.");

    const { data: row } = await admin.from("ambassadors").select("notes, status").eq("id", amb.ambassadorId).single();
    expect(row!.notes).toBe("Wants to run a webinar in January.");
    expect(row!.status).toBe("active");
  });

  test("an ambassador added before applications opens with what the row has and says so", async ({ page }) => {
    const t = tag();
    const { data: amb, error } = await admin
      .from("ambassadors")
      .insert({
        full_name: `Olddays Ambassador ${t}`,
        email: `old-${t}@jooma.test`,
        approved_at: new Date(Date.now() - 200 * DAY).toISOString(),
        agreement_ends_at: new Date(Date.now() + 100 * DAY).toISOString(),
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    ambassadors.push(amb!.id);

    await signIn(page, boss);
    await page.goto("/admin/ambassadors");
    await page.getByPlaceholder("Name, email or code").fill(`Olddays Ambassador ${t}`);
    await page.getByRole("button", { name: "View profile" }).click();

    await expect(page.getByTestId("no-application")).toHaveText(
      "No application on file. This ambassador was added before applications.",
    );
    await expect(page.getByText(`old-${t}@jooma.test`).first()).toBeVisible();
    await expect(page.getByLabel("Admin notes")).toBeVisible();
    await expect(page.getByRole("button", { name: /Approve and issue code/ })).toHaveCount(0);
  });

  test("a note over the limit is refused and not saved", async ({ page }) => {
    const teacher = await createTeacher("Quill");
    people.push(teacher);
    const amb = await makeApproved(teacher);
    ambassadors.push(amb.ambassadorId);

    await signIn(page, boss);
    await page.goto("/admin/ambassadors");
    await page.getByPlaceholder("Name, email or code").fill(amb.code);
    await page.getByRole("button", { name: "View profile" }).click();

    await page.getByLabel("Admin notes").fill("x".repeat(2001));
    await expect(page.getByRole("button", { name: "Save note" })).toBeDisabled();

    const { data: row } = await admin.from("ambassadors").select("notes").eq("id", amb.ambassadorId).single();
    expect(row!.notes).toBe("Met at a conference.");
  });
});
