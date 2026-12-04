import { test, expect } from "@playwright/test";
import { createBatchLoader } from "@/app/lib/batchLoader";

/*
 * The Library asks for the first slide of each deck card as it scrolls into
 * view. One query per batch, never one per card, and never the same deck twice.
 *
 * Edge cases: ids asked for in the same tick share one fetch; an id asked for
 * again (while loading or after) does not fetch again; an id the fetch does not
 * return resolves to null and stays cached (a deleted deck is not asked for on
 * every scroll); a failed fetch resolves null for its waiters but is NOT cached,
 * so scrolling back retries; a batch is capped, the rest going in a second call.
 */

function fetcher(rows: Record<string, string>) {
  const calls: string[][] = [];
  const fn = async (ids: string[]) => {
    calls.push(ids);
    const out = new Map<string, string>();
    for (const id of ids) if (id in rows) out.set(id, rows[id]);
    return out;
  };
  return { fn, calls };
}

test("ids asked for together go in one fetch", async () => {
  const { fn, calls } = fetcher({ a: "A", b: "B" });
  const loader = createBatchLoader(fn, 0);
  const [a, b] = await Promise.all([loader.load("a"), loader.load("b")]);
  expect([a, b]).toEqual(["A", "B"]);
  expect(calls).toEqual([["a", "b"]]);
});

test("the same id is fetched once, in flight or after", async () => {
  const { fn, calls } = fetcher({ a: "A" });
  const loader = createBatchLoader(fn, 0);
  const [x, y] = await Promise.all([loader.load("a"), loader.load("a")]);
  expect([x, y]).toEqual(["A", "A"]);
  expect(await loader.load("a")).toBe("A");
  expect(calls).toEqual([["a"]]);
});

test("an id the fetch does not return is null, and is not asked for again", async () => {
  const { fn, calls } = fetcher({});
  const loader = createBatchLoader(fn, 0);
  expect(await loader.load("gone")).toBeNull();
  expect(await loader.load("gone")).toBeNull();
  expect(calls).toHaveLength(1);
});

test("a failed fetch gives null to its waiters and is retried next time", async () => {
  let fail = true;
  const calls: string[][] = [];
  const loader = createBatchLoader(async (ids: string[]) => {
    calls.push(ids);
    if (fail) throw new Error("network");
    return new Map([["a", "A"]]);
  }, 0);
  expect(await loader.load("a")).toBeNull();
  fail = false;
  expect(await loader.load("a")).toBe("A");
  expect(calls).toHaveLength(2);
});

test("a batch is capped and the rest goes in another call", async () => {
  const { fn, calls } = fetcher({});
  const loader = createBatchLoader(fn, 0, 3);
  await Promise.all(["1", "2", "3", "4", "5"].map((id) => loader.load(id)));
  expect(calls.map((c) => c.length)).toEqual([3, 2]);
  expect(calls.flat().sort()).toEqual(["1", "2", "3", "4", "5"]);
});
