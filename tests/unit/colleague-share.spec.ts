import { test, expect } from "@playwright/test";
import {
  buildShareRows,
  partitionShared,
  shareSaveErrorMessage,
  summariseRecipientShare,
  summariseResourceShare,
} from "@/app/lib/colleagueShare";

/*
 * Sharing with several colleagues.
 *
 * The bug this guards: one multi-row insert is all or nothing, so one colleague
 * who already had the resource meant nobody got it and the modal still said
 * "shared". The rows are now inserted with duplicates skipped, and the result
 * says who was new and who already had it.
 *
 * Edge cases: a repeated recipient id must not produce two rows (the database
 * would skip it but the count would lie); an empty or blank id is dropped; the
 * "already had it" side is worked out from what the database returned, never
 * assumed; summaries cover all new, some already had it, all already had it,
 * and nobody chosen.
 */

const RUN = { id: "run-1", tool_slug: "lesson-planner", title: "Fractions", input: null, output: "BODY" };

test.describe("buildShareRows", () => {
  test("one row per recipient, carrying the snapshot", () => {
    const rows = buildShareRows(RUN, ["b", "c"]);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.recipient_id)).toEqual(["b", "c"]);
    for (const r of rows) {
      expect(r.source_run_id).toBe("run-1");
      expect(r.tool_slug).toBe("lesson-planner");
      expect(r.title).toBe("Fractions");
      expect(r.output).toBe("BODY");
    }
  });

  test("a null input becomes an empty object, because the column is not null", () => {
    expect(buildShareRows(RUN, ["b"])[0].input).toEqual({});
  });

  test("a repeated recipient is sent once", () => {
    expect(buildShareRows(RUN, ["b", "b", "c"]).map((r) => r.recipient_id)).toEqual(["b", "c"]);
  });

  test("blank ids are dropped, and nobody gives no rows", () => {
    expect(buildShareRows(RUN, ["", "  "])).toEqual([]);
    expect(buildShareRows(RUN, [])).toEqual([]);
  });
});

test.describe("partitionShared", () => {
  test("everyone new", () => {
    expect(partitionShared(["b", "c"], ["b", "c"])).toEqual({ shared: ["b", "c"], alreadyHad: [] });
  });

  test("someone already had it: they are the ones the database did not return", () => {
    expect(partitionShared(["b", "c"], ["c"])).toEqual({ shared: ["c"], alreadyHad: ["b"] });
  });

  test("everyone already had it", () => {
    expect(partitionShared(["b", "c"], [])).toEqual({ shared: [], alreadyHad: ["b", "c"] });
  });

  test("keeps the order the teacher chose, and ignores repeats in the request", () => {
    expect(partitionShared(["c", "b", "c"], ["b"])).toEqual({ shared: ["b"], alreadyHad: ["c"] });
  });
});

const names: Record<string, string> = { b: "Bob", c: "Cara", d: "Dee" };
const label = (id: string) => names[id] ?? "A colleague";

test.describe("summariseRecipientShare", () => {
  test("all new, one person, names them", () => {
    expect(summariseRecipientShare({ shared: ["b"], alreadyHad: [] }, label)).toBe("Shared with Bob.");
  });

  test("all new, several people, counts them", () => {
    expect(summariseRecipientShare({ shared: ["b", "c"], alreadyHad: [] }, label)).toBe("Shared with 2.");
  });

  test("some already had it", () => {
    expect(summariseRecipientShare({ shared: ["c", "d"], alreadyHad: ["b"] }, label)).toBe(
      "Shared with 2. Bob already had it.",
    );
  });

  test("one new, two already had it", () => {
    expect(summariseRecipientShare({ shared: ["d"], alreadyHad: ["b", "c"] }, label)).toBe(
      "Shared with Dee. Bob and Cara already had it.",
    );
  });

  test("three already had it", () => {
    expect(summariseRecipientShare({ shared: [], alreadyHad: ["b", "c", "d"] }, label)).toBe(
      "Bob, Cara and Dee already had it.",
    );
  });

  test("all already had it, and nothing is said to have been shared", () => {
    const text = summariseRecipientShare({ shared: [], alreadyHad: ["b"] }, label);
    expect(text).toBe("Bob already had it.");
    expect(text).not.toMatch(/shared with/i);
  });

  test("nobody selected", () => {
    expect(summariseRecipientShare({ shared: [], alreadyHad: [] }, label)).toBe(
      "Choose someone to share with.",
    );
  });
});

test.describe("summariseResourceShare", () => {
  test("all shared", () => {
    expect(
      summariseResourceShare(
        [
          { title: "A", status: "shared" },
          { title: "B", status: "shared" },
        ],
        "Bob",
      ),
    ).toBe("Shared 2 resources.");
  });

  test("one shared", () => {
    expect(summariseResourceShare([{ title: "A", status: "shared" }], "Bob")).toBe("Shared 1 resource.");
  });

  test("one already had", () => {
    expect(
      summariseResourceShare(
        [
          { title: "A", status: "shared" },
          { title: "Rivers", status: "had" },
        ],
        "Bob",
      ),
    ).toBe("Shared 1 resource. Bob already had Rivers.");
  });

  test("failures are named by title", () => {
    expect(
      summariseResourceShare(
        [
          { title: "A", status: "shared" },
          { title: "Fractions", status: "failed" },
          { title: "Rivers", status: "failed" },
        ],
        "Bob",
      ),
    ).toBe("Shared 1 resource. Could not share Fractions and Rivers. Try those again.");
  });

  test("a blank title reads as Untitled, and a long list is counted", () => {
    expect(summariseResourceShare([{ title: "  ", status: "failed" }], "Bob")).toBe(
      "Could not share Untitled. Try that again.",
    );
    const many = ["A", "B", "C", "D"].map((title) => ({ title, status: "failed" as const }));
    expect(summariseResourceShare(many, "Bob")).toBe("Could not share 4 resources. Try those again.");
  });

  test("nothing selected", () => {
    expect(summariseResourceShare([], "Bob")).toBe("Choose something to share.");
  });
});

test.describe("shareSaveErrorMessage", () => {
  test("a deck the sender no longer has is explained", () => {
    expect(shareSaveErrorMessage({ message: "shared deck is no longer available" })).toMatch(
      /no longer available/i,
    );
  });

  test("anything else stays generic", () => {
    expect(shareSaveErrorMessage(new Error("boom"))).toBe("That could not be added. Try again.");
    expect(shareSaveErrorMessage(null)).toBe("That could not be added. Try again.");
  });
});
