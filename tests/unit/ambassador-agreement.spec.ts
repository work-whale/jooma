import { test, expect } from "@playwright/test";
import {
  AGREEMENT_VERSION,
  DECLARATIONS,
  agreementClauses,
  agreementFooter,
  agreementIntro,
} from "@/app/lib/ambassador-agreement";

/*
 * The terms the agreement states, pinned so a wording change cannot quietly
 * bring back a term the CEO took out (October 2026): a minimum balance that
 * rolled forward, commission running past the agreement, a draft notice.
 */

const clauses = agreementClauses({ name: "Priya Raman", code: "PRIYA-4K2" });
const text = (heading: string) => {
  const c = clauses.find((x) => x.heading.startsWith(heading));
  expect(c, heading).toBeTruthy();
  return [...c!.paragraphs, ...(c!.bullets ?? []), ...(c!.after ?? [])].join(" ");
};

test.describe("the ambassador agreement", () => {
  test("pays every month with no minimum", () => {
    const pay = text("7.");
    expect(pay).toContain("There is no minimum");
    expect(pay).toContain("paid in full every month");
    expect(pay).not.toMatch(/£25|rolls into/);
  });

  test("stops commission when the twelve month agreement ends", () => {
    expect(text("3.")).toContain("Twelve months");
    const earn = text("4.");
    expect(earn).toContain("A payment made after it ends earns nothing");
    expect(earn).not.toMatch(/24 months/);
    expect(earn).toContain("except as clause 6 says");
  });

  test("keeps your place on first cleared payments, with the summer month off and big codes exempt", () => {
    const keep = text("5. Keeping your place");
    expect(keep).toContain("first cleared payment, not on a sign-up");
    expect(keep).toContain("one full calendar month");
    expect(keep).toContain("two full calendar months, your account moves to Under review");
    expect(keep).toContain("14 days to bring in one new subscriber");
    // 0.6: the month off follows where they teach.
    expect(keep).toContain("January if you teach in the southern hemisphere, and August everywhere else");
    expect(keep).toContain("the country on your Jooma profile");
    expect(keep).toContain("more than 50 active subscribers");
  });

  test("ending for inactivity keeps commission for the rest of the term", () => {
    const end = text("6. If we end it for inactivity");
    expect(end).toContain("The crown and verified badge come off your profile");
    expect(end).toContain("free Pro ends at the end of the month");
    // Jooma 4.5 (26 November 2026): accounts drop to Free, not to "no plan".
    // No card is held for free Pro, so nobody is moved onto a paid plan.
    expect(end).toContain("your account moves to the Free plan");
    expect(end).toContain("you can keep creating within the Free plan's allowance");
    expect(end).toContain("We never charge you unless you choose a paid plan yourself");
    expect(end).not.toMatch(/no plan|cannot create anything new/i);
    expect(end).not.toMatch(/stays open on a paid plan/);
    expect(end).toContain("keeps paying you, at the same rates, for the rest of your twelve months");
    expect(end).toContain("paid in full at the next payout");
  });

  test("free Pro ends with the agreement and moves to Free, never to a paid plan", () => {
    const pro = text("11. Your free Pro account");
    expect(pro).toContain("When this agreement ends, your account moves to the Free plan");
    expect(pro).toContain("We never charge you unless you choose a paid plan yourself");
    expect(pro).not.toMatch(/no plan|cannot create anything new/i);
    expect(pro).not.toMatch(/reverts to a normal paid plan/);
  });

  test("no clause anywhere still says no plan", () => {
    const all = clauses
      .flatMap((c) => [c.heading, ...c.paragraphs, ...(c.bullets ?? []), ...(c.after ?? [])])
      .join(" ");
    expect(all).not.toMatch(/no plan/i);
  });

  test("names the company by its number", () => {
    const intro = agreementIntro({ name: "Priya Raman" });
    expect(intro).toContain("Jooma Ltd (company number 17204207)");
    expect(intro).not.toMatch(/to be inserted/);
  });

  test("fixes the rates for the whole agreement, as the sign-up page promises", () => {
    const rates = text("13. Your rates are fixed");
    expect(rates).toContain("fixed for the whole of this agreement");
    expect(rates).toContain("We will not change them while it runs");
    // The old clause let us change rates on notice, which the sign-up page contradicts.
    expect(rates).not.toMatch(/60 days|may change the commission rates/);
  });

  test("says who owns the ambassador's content and that we ask before resharing", () => {
    const content = text("14. Your content");
    expect(content).toContain("is yours");
    expect(content).toContain("You do not need our approval before you post");
    expect(content).toContain("provided clauses 9 and 10 are kept");
    expect(content).toContain("We will ask you before we reshare or reuse any of it");
    expect(clauses.find((c) => c.heading.startsWith("9."))?.heading).toBe("9. What you must not do");
    expect(clauses.find((c) => c.heading.startsWith("10."))?.heading).toBe("10. Disclosure");
  });

  test("keeps clauses 6, 11 and 13 where they were and puts Law last", () => {
    const headings = clauses.map((c) => c.heading);
    expect(headings[5]).toBe("6. If we end it for inactivity");
    expect(headings[10]).toBe("11. Your free Pro account");
    expect(headings[12]).toBe("13. Your rates are fixed");
    expect(headings[14]).toBe("15. Law");
  });

  test("points clause 3 at the clause it means", () => {
    expect(text("3.")).toContain("if clause 9 is broken");
    expect(clauses.find((c) => c.heading.startsWith("9."))?.heading).toBe("9. What you must not do");
    expect(clauses.map((c) => c.heading.split(".")[0])).toEqual(
      Array.from({ length: 15 }, (_, i) => String(i + 1)),
    );
  });

  test("is version 0.6 of 11 December 2026 and not a draft", () => {
    expect(AGREEMENT_VERSION).toBe("0.6");
    expect(agreementFooter()).toBe("End of agreement. Version 0.6, 11 December 2026.");
    expect(agreementFooter()).not.toContain("draft");
  });

  /*
   * 0.6 (11 December 2026): ambassadors can live outside the UK. Nothing may
   * read as if every ambassador is in the UK, but the UK terms stay true for
   * those who are, and English law still governs.
   */
  test("does not assume the ambassador pays tax in the UK", () => {
    const one = text("1.");
    expect(one).toContain("responsible for your own tax");
    expect(one).toContain("where you live");
    expect(one).toContain("National Insurance in the UK");
    const tax = DECLARATIONS.find((d) => d.key === "tax")!.label;
    expect(tax).toContain("the tax authority where I live");
    expect(tax).toContain("HMRC in the UK");
    expect(tax).not.toMatch(/declaring it to HMRC is/);
  });

  test("states the rates are in pounds and pays non-UK ambassadors by PayPal", () => {
    expect(text("4.")).toContain("pounds sterling (GBP)");
    const pay = text("7.");
    expect(pay).toContain("bank transfer to a UK account in your own name, if you live in the UK");
    expect(pay).toContain("PayPal");
    expect(pay).toContain("Any conversion into another currency is made by your bank or PayPal");
  });

  test("asks for disclosure under the rules where the ambassador lives", () => {
    const d = text("10.");
    expect(d).toContain("the advertising rules where you live");
    expect(d).toContain("in the UK, the CAP Code and ASA guidance");
  });

  test("keeps records under UK tax law and English law still governs", () => {
    expect(text("12.")).toContain("as UK tax law requires");
    expect(text("15.")).toContain("law of England and Wales");
  });

  test("names the country in the address of an ambassador outside the UK only", () => {
    expect(agreementIntro({ name: "Mia Chen", address: "12 Beach Rd, Sydney 2000", country: "AU" })).toContain(
      "Mia Chen of 12 Beach Rd, Sydney 2000, Australia",
    );
    const uk = agreementIntro({ name: "Priya Raman", address: "42 Hartley Road, Leeds LS6 2JT", country: "GB" });
    expect(uk).toContain("Priya Raman of 42 Hartley Road, Leeds LS6 2JT (");
    expect(uk).not.toContain("United Kingdom");
    expect(agreementIntro({ name: "Priya Raman", country: "AU" })).toContain("and Priya Raman (");
  });

  /*
   * "What you signed" must show the words they signed. 17 ambassadors were on
   * 0.5 when 0.6 went out, so 0.5's text is kept and shown to them until they
   * accept 0.6.
   */
  test("still renders version 0.5 exactly as it was signed", () => {
    const old = agreementClauses({ name: "Priya Raman", code: "PRIYA-4K2", country: "AU" }, "0.5");
    const t = (h: string) => {
      const c = old.find((x) => x.heading.startsWith(h))!;
      return [...c.paragraphs, ...(c.bullets ?? []), ...(c.after ?? [])].join(" ");
    };
    expect(t("1.")).toContain("responsible for your own tax and National Insurance.");
    expect(t("4.")).not.toContain("pounds sterling");
    expect(t("5.")).toContain("August does not count. The clock stops over the summer holidays.");
    expect(t("7.")).toContain("by bank transfer to a UK account in your own name or to your PayPal account");
    expect(t("7.")).not.toContain("conversion");
    expect(t("10.")).toContain("in line with the CAP Code and ASA guidance.");
    expect(t("12.")).toContain("as HMRC requires");
    expect(agreementIntro({ name: "Mia Chen", address: "12 Beach Rd", country: "AU" }, "0.5")).not.toContain("Australia");
    expect(agreementFooter("0.5")).toBe("End of agreement. Version 0.5, 20 November 2026.");
  });

  test("versions before 0.5 were not kept, so their footer names the words shown, 0.5's", () => {
    expect(agreementFooter("0.4")).toBe("End of agreement. Version 0.5, 20 November 2026.");
    expect(agreementFooter("0.3")).toBe("End of agreement. Version 0.5, 20 November 2026.");
  });

  test("renders the current version by default", () => {
    expect(agreementClauses({ name: "x" })).toEqual(agreementClauses({ name: "x" }, AGREEMENT_VERSION));
    expect(agreementFooter()).toBe(agreementFooter(AGREEMENT_VERSION));
  });
});
