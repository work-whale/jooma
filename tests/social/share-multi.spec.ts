import { test, expect } from "@playwright/test";
import {
  admin,
  connect,
  createTeacher,
  deleteTeacher,
  seedResource,
  signIn,
  type TestTeacher,
} from "../support/users";

/*
 * Sharing with several colleagues when one already has it.
 *
 * Before the fix one multi-row insert was all or nothing: Bob already having
 * the resource meant Cara got nothing, and the modal still said it was shared.
 * Now Cara gets it, Bob is not doubled, and the modal says who already had it.
 */

test.describe("Share with several colleagues", () => {
  let alice: TestTeacher;
  let bob: TestTeacher;
  let cara: TestTeacher;

  test.beforeEach(async () => {
    alice = await createTeacher("Alice");
    bob = await createTeacher("Bob");
    cara = await createTeacher("Cara");
  });

  test.afterEach(async () => {
    await deleteTeacher(alice);
    await deleteTeacher(bob);
    await deleteTeacher(cara);
  });

  test("the one who already had it is skipped and the other still gets it", async ({ page, browser }) => {
    await connect(alice, bob);
    await connect(alice, cara);
    const runId = await seedResource(alice, "Alice's rivers lesson", "RIVERS BODY");

    // Bob already has it.
    const { error } = await admin.from("shares").insert({
      sender_id: alice.id,
      recipient_id: bob.id,
      source_run_id: runId,
      tool_slug: "lesson-planner",
      title: "Alice's rivers lesson",
      input: {},
      output: "RIVERS BODY",
    });
    expect(error).toBeNull();

    await signIn(page, alice);
    await page.goto("/folders");
    await page.getByRole("button", { name: "Alice's rivers lesson menu" }).click();
    await page.getByRole("menuitem", { name: "Share", exact: true }).click();

    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: /Bob Testcase/i }).click();
    await dialog.getByRole("button", { name: /Cara Testcase/i }).click();
    await dialog.getByRole("button", { name: /share with 2/i }).click();

    // It does not claim to have shared with both, and says who already had it.
    const status = dialog.getByRole("status");
    await expect(status).toContainText("Shared with Cara Testcase.");
    await expect(status).toContainText("Bob Testcase already had it.");
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog).toBeHidden();

    // Exactly one row each.
    const { data: rows } = await admin.from("shares").select("recipient_id").eq("source_run_id", runId);
    expect(rows?.filter((r) => r.recipient_id === bob.id)).toHaveLength(1);
    expect(rows?.filter((r) => r.recipient_id === cara.id)).toHaveLength(1);

    // Cara sees it in Shared with me.
    const caraContext = await browser.newContext();
    const caraPage = await caraContext.newPage();
    await signIn(caraPage, cara);
    await caraPage.goto("/colleagues");
    await expect(caraPage.getByText("Alice's rivers lesson")).toBeVisible();
    await expect(caraPage.getByText(/shared by alice/i)).toBeVisible();
    await caraContext.close();
  });
});
