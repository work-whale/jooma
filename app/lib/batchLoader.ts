// Loads many things by id with one request per batch, and remembers answers.
//
// The Library draws a deck card's first slide only when the card scrolls into
// view; cards appear in bursts, so asking one query per card would be a storm.
// Calls made in the same moment are gathered into one fetch, an id is never
// fetched twice, and an id the fetch does not return is null for good (a
// deleted deck). A fetch that fails is answered null but forgotten, so
// scrolling back tries again. Pure of any client, so it is unit tested
// (tests/unit/batch-loader.spec.ts).

export interface BatchLoader<T> {
  load(id: string): Promise<T | null>;
}

export function createBatchLoader<T>(
  fetchMany: (ids: string[]) => Promise<Map<string, T>>,
  /** How long to gather ids before fetching. */
  delayMs = 40,
  /** The most ids in one fetch. */
  maxBatch = 20,
): BatchLoader<T> {
  const cache = new Map<string, Promise<T | null>>();
  let pending: Array<{ id: string; resolve: (v: T | null) => void }> = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    timer = null;
    const batch = pending;
    pending = [];
    for (let i = 0; i < batch.length; i += maxBatch) {
      const part = batch.slice(i, i + maxBatch);
      fetchMany(part.map((p) => p.id)).then(
        (found) => {
          for (const p of part) p.resolve(found.get(p.id) ?? null);
        },
        () => {
          for (const p of part) {
            cache.delete(p.id);
            p.resolve(null);
          }
        },
      );
    }
  };

  return {
    load(id) {
      const hit = cache.get(id);
      if (hit) return hit;
      const promise = new Promise<T | null>((resolve) => {
        pending.push({ id, resolve });
        if (pending.length >= maxBatch) {
          if (timer) clearTimeout(timer);
          flush();
        } else if (!timer) {
          timer = setTimeout(flush, delayMs);
        }
      });
      cache.set(id, promise);
      return promise;
    },
  };
}
