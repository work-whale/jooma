/*
 * The pure parts of sharing with colleagues: building the rows, working out who
 * was new, and the words that tell the teacher what happened.
 *
 * Kept apart from app/lib/colleagues.ts, which imports the browser client, so
 * all of this can be unit tested with no database and no environment.
 */

/** What the share rows are made from. */
export interface ShareSource {
  id: string;
  tool_slug: string;
  title: string | null;
  input: Record<string, unknown> | null;
  output: string;
}

export interface ShareRowInput {
  recipient_id: string;
  source_run_id: string;
  tool_slug: string;
  title: string | null;
  input: Record<string, unknown>;
  output: string;
}

/** One row per distinct recipient. Blank ids are dropped and repeats are sent
 *  once, so the count the teacher sees matches what the database can hold. */
export function buildShareRows(run: ShareSource, recipientIds: string[]): ShareRowInput[] {
  const seen = new Set<string>();
  const rows: ShareRowInput[] = [];
  for (const raw of recipientIds) {
    const id = raw.trim();
    if (id === "" || seen.has(id)) continue;
    seen.add(id);
    rows.push({
      recipient_id: id,
      source_run_id: run.id,
      tool_slug: run.tool_slug,
      title: run.title,
      input: run.input ?? {},
      output: run.output,
    });
  }
  return rows;
}

/** Who received the resource now, and who already had it. */
export interface ShareResult {
  shared: string[];
  alreadyHad: string[];
}

/**
 * Split the people asked for into new and already-had, from what the database
 * says it inserted. Duplicates are skipped by the database, so "already had it"
 * is exactly the people it did not return.
 */
export function partitionShared(requested: string[], insertedRecipientIds: string[]): ShareResult {
  const inserted = new Set(insertedRecipientIds);
  const seen = new Set<string>();
  const result: ShareResult = { shared: [], alreadyHad: [] };
  for (const id of requested) {
    if (seen.has(id)) continue;
    seen.add(id);
    (inserted.has(id) ? result.shared : result.alreadyHad).push(id);
  }
  return result;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The sentence for sharing one resource with several colleagues. */
export function summariseRecipientShare(
  result: ShareResult,
  label: (id: string) => string,
): string {
  const { shared, alreadyHad } = result;
  if (shared.length === 0 && alreadyHad.length === 0) return "Choose someone to share with.";

  const parts: string[] = [];
  if (shared.length === 1) parts.push(`Shared with ${label(shared[0])}.`);
  else if (shared.length > 1) parts.push(`Shared with ${shared.length}.`);
  if (alreadyHad.length > 0) parts.push(`${joinNames(alreadyHad.map(label))} already had it.`);
  return parts.join(" ");
}

export type ResourceShareStatus = "shared" | "had" | "failed";

export interface ResourceShareItem {
  title: string | null;
  status: ResourceShareStatus;
}

function titleList(items: ResourceShareItem[]): string {
  const titles = items.map((i) => i.title?.trim() || "Untitled");
  if (titles.length > 3) return `${titles.length} resources`;
  return joinNames(titles);
}

/** The sentence for sharing several resources with one colleague. */
export function summariseResourceShare(items: ResourceShareItem[], recipientName: string): string {
  if (items.length === 0) return "Choose something to share.";

  const shared = items.filter((i) => i.status === "shared");
  const had = items.filter((i) => i.status === "had");
  const failed = items.filter((i) => i.status === "failed");

  const parts: string[] = [];
  if (shared.length > 0) {
    parts.push(`Shared ${shared.length} ${shared.length === 1 ? "resource" : "resources"}.`);
  }
  if (had.length > 0) parts.push(`${recipientName} already had ${titleList(had)}.`);
  if (failed.length > 0) {
    parts.push(
      `Could not share ${titleList(failed)}. Try ${failed.length === 1 ? "that" : "those"} again.`,
    );
  }
  return parts.join(" ");
}

/** What to tell the teacher when adding a shared resource fails. */
export function shareSaveErrorMessage(err: unknown): string {
  const message =
    err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "";
  if (/no longer available/i.test(message)) {
    return "That deck is no longer available from the sender, so it cannot be added.";
  }
  return "That could not be added. Try again.";
}
