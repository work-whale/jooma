// The pure parts of an approved ambassador's profile in the admin console:
// what state to call them, how the admin note is checked, and the agreement
// history (the original signature, then each later acceptance).
//
// Pure, so every rule is pinned by tests/unit/ambassador-profile.spec.ts.
import type { Acceptance } from "./ambassador-agreement-status";

export interface StateFacts {
  status: string;
  agreement_ends_at: string | null;
  review_started_at: string | null;
  review_deadline: string | null;
}

export type StateTone = "ok" | "plain" | "warn";

/** True once an inactivity review (agreement clause 5) has run out with no new subscriber. */
export function reviewExpiredAt(a: Pick<StateFacts, "status" | "review_deadline">, now: Date): boolean {
  return a.status === "active" && Boolean(a.review_deadline) && new Date(a.review_deadline!).getTime() <= now.getTime();
}

/** Live, under review, paused, or ended (by an admin: inactivity, notice or clause 9; or at the end of the agreement). */
export function ambassadorState(a: StateFacts, now: Date = new Date()): { label: string; tone: StateTone } {
  if (a.status === "ended") return { label: "Ended", tone: "warn" };
  if (a.status !== "active") return { label: "Paused", tone: "plain" };
  if (a.agreement_ends_at && new Date(a.agreement_ends_at).getTime() < now.getTime()) {
    return { label: "Ended", tone: "warn" };
  }
  if (reviewExpiredAt(a, now)) return { label: "Review expired", tone: "warn" };
  if (a.review_started_at) return { label: "Under review", tone: "warn" };
  return { label: "Live", tone: "ok" };
}

/** Active, ended and total, for the totals line at the top of the admin page. */
export function ambassadorCounts(rows: StateFacts[], now: Date = new Date()): { active: number; ended: number; all: number } {
  const ended = rows.filter((r) => ambassadorState(r, now).label === "Ended").length;
  return { active: rows.length - ended, ended, all: rows.length };
}

/** Longest admin note. The same limit as the database column's check. */
export const ADMIN_NOTES_MAX = 2000;

export type NotesCheck = { ok: true; notes: string | null } | { ok: false; error: string };

/** Trim the note. Blank clears it (null). Anything that is not text is refused. */
export function validateAdminNotes(input: unknown): NotesCheck {
  if (typeof input !== "string") return { ok: false, error: "The note must be text." };
  const notes = input.trim();
  if (notes.length > ADMIN_NOTES_MAX) {
    return { ok: false, error: `Keep the note under ${ADMIN_NOTES_MAX} characters.` };
  }
  return { ok: true, notes: notes === "" ? null : notes };
}

export interface AgreementEntry {
  kind: "signed" | "accepted";
  version: string;
  name: string;
  at: string;
}

/** The original signature first, then each later acceptance, oldest first. */
export function agreementHistory(
  signed: { version: string; signature_name: string; signed_at: string },
  acceptances: Acceptance[],
): AgreementEntry[] {
  const later = [...acceptances]
    .sort((a, b) => new Date(a.accepted_at).getTime() - new Date(b.accepted_at).getTime())
    .map((a): AgreementEntry => ({ kind: "accepted", version: a.version, name: a.signature_name, at: a.accepted_at }));
  return [{ kind: "signed", version: signed.version, name: signed.signature_name, at: signed.signed_at }, ...later];
}

/** One row of admin_ambassador_agreements(): an application joined to one acceptance, if any. */
export interface AgreementRow {
  application_id: string;
  signed_version: string;
  version: string | null;
  signature_name: string | null;
  accepted_at: string | null;
}

/** Application id to its acceptances. An application with none still gets an empty list. */
export function groupAcceptances(rows: AgreementRow[]): Record<string, Acceptance[]> {
  const out: Record<string, Acceptance[]> = {};
  for (const r of rows) {
    const list = (out[r.application_id] ??= []);
    if (r.version && r.accepted_at) {
      list.push({ version: r.version, signature_name: r.signature_name ?? "", accepted_at: r.accepted_at });
    }
  }
  return out;
}
