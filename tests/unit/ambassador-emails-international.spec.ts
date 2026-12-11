import { test, expect } from "@playwright/test";
import { ambassadorQuietMonthTemplate } from "@/app/lib/email-templates/ambassadorQuietMonth";
import { ambassadorTaxSummaryTemplate } from "@/app/lib/email-templates/ambassadorTaxSummary";

/*
 * Ambassador emails that used to assume everyone is in the UK (11 December
 * 2026). The quiet-month email names the month that does not count for that
 * ambassador; the tax summary no longer tells everyone to declare to HMRC.
 */

test.describe("the quiet month email", () => {
  test("names the ambassador's own holiday month", () => {
    const html = ambassadorQuietMonthTemplate({ firstName: "Mia", code: "MIA-1", holidayMonth: "January" }).html;
    expect(html).toContain("January does not count");
    expect(html).not.toContain("August");
  });

  test("says August when no month is passed, as before", () => {
    const html = ambassadorQuietMonthTemplate({ firstName: "Priya", code: "PRIYA-4K2" }).html;
    expect(html).toContain("August does not count");
  });

  test("never puts anything but a month name in the email", () => {
    const html = ambassadorQuietMonthTemplate({ firstName: "x", code: "y", holidayMonth: "<b>June</b>" }).html;
    expect(html).toContain("August does not count");
    expect(html).not.toContain("<b>June</b>");
  });
});

test.describe("the tax summary email", () => {
  const html = ambassadorTaxSummaryTemplate({
    firstName: "Mia",
    taxYear: "2026 to 2027",
    totalPaid: "£120.00",
    payments: "6",
    period: "6 April 2026 to 5 April 2027",
  }).html;

  test("points to the tax authority where they live, HMRC in the UK", () => {
    expect(html).toContain("the tax authority where you live (HMRC in the UK)");
    expect(html).not.toMatch(/declaring it to HMRC is/);
  });

  test("does not assume a UK self assessment", () => {
    expect(html).not.toMatch(/your self assessment/);
    expect(html).toContain("UK tax year");
  });
});
