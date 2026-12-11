import { test, expect } from "@playwright/test";
import { admin, createTeacher, deleteTeacher, signIn, type TestTeacher } from "../support/users";

/*
 * Ambassadors outside the UK (11 December 2026, owner's decisions).
 *
 * A teacher whose profile country is outside the UK applies with PayPal only
 * (bank transfer needs a UK sort code), may leave the postcode empty, and signs
 * an agreement that names their country. On the Payout details tab they cannot
 * switch to bank transfer, and the details route refuses it if they try.
 *
 * Needs supabase/migrations/20261211000000_ambassador_postcode_optional.sql.
 */

const tag = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

test.describe("An ambassador outside the UK", () => {
  const people: TestTeacher[] = [];
  const ambassadors: string[] = [];

  test.afterEach(async () => {
    for (const id of ambassadors.splice(0)) await admin.from("ambassadors").delete().eq("id", id);
    for (const p of people.splice(0)) {
      await admin.from("ambassador_applications").delete().eq("user_id", p.id);
      await deleteTeacher(p);
    }
  });

  test("applies from Dubai with PayPal only and no postcode", async ({ page }) => {
    const teacher = await createTeacher("Amira");
    people.push(teacher);
    await admin.from("profiles").update({ country: "AE", dial_code: "AE", phone: "050 123 4567" }).eq("id", teacher.id);
    const code = `ZZ-${tag()}`.toUpperCase().slice(0, 20);

    await signIn(page, teacher);
    await page.goto("/ambassador/apply");
    const flow = page.getByTestId("apply-flow");

    await flow.getByLabel(/Instagram/).fill("@zzamira");
    await flow.getByLabel(/how many followers/i).selectOption("1k_5k");
    await flow.getByRole("button", { name: "Continue" }).click();

    // Payout: no bank option, PayPal already chosen, and why.
    await expect(flow.getByRole("radio", { name: /Bank transfer/ })).toHaveCount(0);
    await expect(flow.getByRole("radio", { name: /PayPal/ })).toHaveAttribute("aria-checked", "true");
    await expect(flow.getByTestId("paypal-only")).toContainText("Outside the UK we pay by PayPal");
    await expect(flow.getByLabel("Sort code")).toHaveCount(0);

    await flow.getByLabel("PayPal email").fill(`pp-${tag()}@example.com`);
    await flow.getByLabel("Date of birth").fill("1988-02-11");
    await flow.getByLabel("Address", { exact: true }).fill("Villa 12, Street 4, Al Barsha");
    await flow.getByLabel("Town or city").fill("Dubai");
    // The UAE has no postcodes: left empty, and still accepted.
    await expect(flow.getByLabel("Postal code (if you have one)")).toHaveValue("");
    await flow.getByLabel("The code you want").fill(code.toLowerCase());
    await flow.getByRole("button", { name: "Continue to the agreement" }).click();

    const contract = flow.getByTestId("contract");
    await expect(contract).toContainText("Villa 12, Street 4, Al Barsha, Dubai, United Arab Emirates");
    await expect(contract).toContainText("in pounds sterling (GBP)");
    await expect(contract).toContainText("January if you teach in the southern hemisphere");
    await contract.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      el.dispatchEvent(new Event("scroll"));
    });
    for (const name of [/I have read the agreement/, /tax authority where I live/, /disclose that I am paid/]) {
      await flow.getByRole("checkbox", { name }).click();
    }
    await flow.getByLabel("Type your full name to sign").fill(`${teacher.firstName} ${teacher.surname}`);
    await flow.getByRole("button", { name: /Sign and send for review/ }).click();
    await expect(page.getByTestId("application-under-review")).toBeVisible();

    const { data: app } = await admin
      .from("ambassador_applications")
      .select("payout_method, postcode, sort_code, agreement_version")
      .eq("user_id", teacher.id)
      .single();
    expect(app).toMatchObject({ payout_method: "paypal", postcode: "", sort_code: null, agreement_version: "0.6" });
  });

  test("the apply route refuses a bank payout from outside the UK", async ({ page }) => {
    const teacher = await createTeacher("Bruno");
    people.push(teacher);
    await admin.from("profiles").update({ country: "BR" }).eq("id", teacher.id);

    await signIn(page, teacher);
    const res = await page.request.post("/api/ambassadors/apply", {
      data: {
        input: {
          personal: { date_of_birth: "1990-04-18", address_line: "Rua 1", town: "Recife", postcode: "", mobile: "+5581999990000" },
          channels: { instagram: "zzbruno", tiktok: "", x_handle: "", facebook: "", youtube: "", linkedin: "", reach: "1k_5k", note: "" },
          payout: {
            payout_method: "bank",
            account_holder: "Bruno Testcase",
            sort_code: "040075",
            account_number: "12345678",
            bank_name: "Banco",
            paypal_email: "",
            tax_status: "self_assessment",
            utr: "",
            requested_code: `ZZ-${tag()}`.toUpperCase().slice(0, 20),
          },
          agreement: { signature_name: "Bruno Testcase", read: true, tax: true, disclosure: true },
        },
      },
    });
    expect(res.status()).toBe(400);
    expect((await res.json()).errors.payout_method).toContain("PayPal");
    const { data: rows } = await admin.from("ambassador_applications").select("id").eq("user_id", teacher.id);
    expect(rows).toHaveLength(0);
  });
});
