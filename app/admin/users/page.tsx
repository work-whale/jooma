import { requireSection } from "../access";
import { nf } from "../format";
import { supabaseAdmin } from "@/app/lib/supabase-admin";
import AdminTeachersTable, { type TeacherRow } from "./AdminTeachersTable";
import AdminTeachersHeaderActions from "./AdminTeachersHeaderActions";
import PendingInvites, { type PendingInvite } from "./PendingInvites";
import IncompleteSignups, { type IncompleteSignup } from "./IncompleteSignups";

export const dynamic = "force-dynamic";

// profiles and app_events have no client grants, so "Trial started" is read
// here with the service role, after requireSection has checked the admin —
// same pattern as app/admin/funnel/page.tsx (not edited; copied locally
// rather than shared, since that page is owned by another change in flight).
const PAGE = 1000;
const MAX_ROWS = 200_000;

async function readAll<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error || !data) break;
    out.push(...data);
    if (data.length < PAGE) break;
  }
  return out;
}

interface ProfileStartedRow {
  id: string;
  free_trial_started_at: string;
}

interface TrialEventRow {
  user_id: string;
  created_at: string;
}

export default async function AdminUsersPage() {
  const { supabase } = await requireSection("see_people");
  const [{ data }, { data: invites }, { data: incomplete }, profilesStarted, trialEvents] = await Promise.all([
    supabase.rpc("admin_users"),
    supabase.rpc("admin_pending_invites"),
    // Accounts that are in neither of the two lists above — signed up, never
    // finished onboarding. Normally empty. See IncompleteSignups.tsx.
    supabase.rpc("admin_incomplete_signups"),
    readAll<ProfileStartedRow>((a, b) =>
      supabaseAdmin
        .from("profiles")
        .select("id, free_trial_started_at")
        .not("free_trial_started_at", "is", null)
        .order("id")
        .range(a, b),
    ),
    readAll<TrialEventRow>((a, b) =>
      supabaseAdmin
        .from("app_events")
        .select("user_id, created_at")
        .eq("name", "trial_started")
        .order("id")
        .range(a, b),
    ),
  ]);
  const rows = (data ?? []) as TeacherRow[];

  // profiles.free_trial_started_at, by user id — exact.
  const trialStartedProfile: Record<string, string> = {};
  for (const p of profilesStarted) trialStartedProfile[p.id] = p.free_trial_started_at;

  // Earliest 'trial_started' app_events row per user — exact, and the only
  // source for trials recorded before the profile column existed.
  const trialStartedEvent: Record<string, string> = {};
  for (const e of trialEvents) {
    const existing = trialStartedEvent[e.user_id];
    if (!existing || e.created_at < existing) trialStartedEvent[e.user_id] = e.created_at;
  }

  return (
    <>
      <div className="flex items-start justify-between gap-4 flex-wrap mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight mb-1" style={{ color: "#1D1730" }}>
            Teachers
          </h1>
          <p className="text-sm" style={{ color: "#6D6683" }}>
            {nf.format(rows.length)} {rows.length === 1 ? "teacher" : "teachers"}. Resources reset
            monthly; AI images have no cap yet.
          </p>
        </div>
        <AdminTeachersHeaderActions />
      </div>

      <PendingInvites invites={(invites ?? []) as PendingInvite[]} />
      <IncompleteSignups rows={(incomplete ?? []) as IncompleteSignup[]} />
      <AdminTeachersTable
        rows={rows}
        trialStartedProfile={trialStartedProfile}
        trialStartedEvent={trialStartedEvent}
      />
    </>
  );
}
