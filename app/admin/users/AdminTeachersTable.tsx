"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { usePermissions } from "./usePermissions";
import { PLANS, ADMIN_ASSIGNABLE_PLANS, asPlanId } from "@/app/lib/plans";
import { downloadCsv, toCsv } from "@/app/lib/csv";
import { FX_USD_TO_GBP, gbpFromUsd, nf } from "../format";
import { AiChip, Meter, PLAN_TONE, planLabel, Tag } from "../ui";
import TeacherDrawer from "./TeacherDrawer";
import {
  displayPlan,
  matchesTeacherFilter,
  trialBadge,
  trialStartedAt,
  trialState,
  TRIAL_ENDED,
  TRIAL_LIVE,
  type TrialStarted,
} from "@/app/lib/admin/trial-state";

export interface TeacherRow {
  id: string;
  email: string;
  first_name: string | null;
  surname: string | null;
  plan: string | null;
  subscription_status: string | null;
  /** End of the 10 day Pro trial, or of an older Stripe trial. Null otherwise. */
  trial_ends_at: string | null;
  is_admin: boolean;
  created_at: string;
  generations: number;
  generations_this_month: number;
  cost_usd: number;
  /** AI-image slideshows this month, from asset_cost. */
  ai_images_this_month: number;
  /** Extra resources granted this month by an admin. */
  resources_topup: number;
  /** Extra AI images granted this month by an admin. */
  ai_topup: number;
  school_id: string | null;
  school_name: string | null;
  /** Set when the account is suspended — sign-in is blocked. */
  suspended_at: string | null;
}

/** Progress and outcome of one bulk action across the selected teachers. */
interface BulkRun {
  label: string;
  done: number;
  total: number;
  failures: { email: string; error: string }[];
}

const STATUS_STYLE: Record<string, { bg: string; color: string }> = {
  active: { bg: "#E1F5EE", color: "#0F6E56" },
  trialing: { bg: "#F1ECFC", color: "#5B2ED6" },
  past_due: { bg: "#FBECEB", color: "#B3261E" },
  canceled: { bg: "#F1ECFC", color: "#6D6683" },
};

const STATUS_OPTIONS = ["active", "past_due", "canceled"];

/** Monthly revenue for this teacher, in GBP — list price of their plan. There's
 *  no billing-interval column yet to distinguish monthly vs. annual seats, so
 *  this uses the plan's flat monthly price, same as Free contributing £0. */
function monthlyRevenue(plan: string): number {
  return PLANS[asPlanId(plan)].priceMonthly ?? 0;
}

/** Margin = (revenue - AI cost this month) / revenue, both in GBP. Free
 *  teachers have no revenue to divide by, so they show cost only.
 *  Note this is contribution before card fees and overheads — the drawer shows
 *  the fuller breakdown. */
function marginPct(plan: string, costUsd: number): number | null {
  const revenue = monthlyRevenue(plan);
  if (revenue <= 0) return null;
  return (revenue - costUsd * FX_USD_TO_GBP) / revenue;
}

const EXPORT_HEADERS = [
  "User ID", "Email", "First name", "Surname", "Plan", "Subscription status",
  "Trial ends", "Trial started", "School", "Joined", "Generations (all time)", "Generations this month",
  "Resource allowance", "Resource top-up", "AI images this month",
  "AI image allowance", "AI image top-up", "Cost this month (USD)",
  "Monthly revenue (GBP)", "Margin %",
];

/** One teacher → one CSV row, in EXPORT_HEADERS order.
 *
 *  Cost stays in USD because that is the unit token_usage/asset_cost record;
 *  converting here would bake in today's FX rate and silently disagree with the
 *  figures on every other admin page. Revenue and margin are GBP, since those
 *  come from our own price list. Both units are named in the headers. */
function exportRow(u: TeacherRow, started: TrialStarted | null): unknown[] {
  const plan = u.plan ?? "free";
  const limits = PLANS[asPlanId(plan)].limits;
  const m = marginPct(plan, Number(u.cost_usd));
  return [
    u.id,
    u.email,
    u.first_name ?? "",
    u.surname ?? "",
    plan,
    u.subscription_status ?? "",
    // Only while the account is a trial; a paid plan can keep a stale date.
    trialState(u, new Date()) && u.trial_ends_at ? new Date(u.trial_ends_at).toISOString().slice(0, 10) : "",
    started ? new Date(started.at).toISOString().slice(0, 10) + (started.estimated ? " (est.)" : "") : "",
    u.school_name ?? "Individual",
    u.created_at ? new Date(u.created_at).toISOString().slice(0, 10) : "",
    u.generations,
    u.generations_this_month,
    // Admins bypass the cap entirely, and an unlimited plan has no denominator.
    u.is_admin ? "no cap" : (limits.monthlyGenerations ?? "unlimited"),
    u.resources_topup,
    u.ai_images_this_month,
    limits.aiImageSlideshows,
    u.ai_topup,
    Number(u.cost_usd).toFixed(4),
    monthlyRevenue(plan).toFixed(2),
    m === null ? "" : Math.round(m * 100),
  ];
}

/** "3 Dec 2026", matching the drawer's date style. */
function fmtShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export default function AdminTeachersTable({
  rows,
  trialStartedProfile = {},
  trialStartedEvent = {},
}: {
  rows: TeacherRow[];
  /** profiles.free_trial_started_at, keyed by user id — exact, newer trials only. */
  trialStartedProfile?: Record<string, string>;
  /** Earliest app_events 'trial_started' created_at, keyed by user id — exact,
   *  covers trials recorded before the profile column existed. */
  trialStartedEvent?: Record<string, string>;
}) {
  const searchParams = useSearchParams();
  const [q, setQ] = useState("");
  const [plan, setPlan] = useState("");
  // Read once on first render so a link like /admin/users?status=trial_live
  // (the dashboard's "Live trials" card) lands on the right filter. Not kept
  // in sync after that — same as every other filter here, which is local
  // state the URL doesn't track back.
  const [status, setStatus] = useState(() => searchParams.get("status") ?? "");
  const [school, setSchool] = useState("");
  const [margin, setMargin] = useState("");

  // Distinct schools present in the current rows — no extra query needed, and
  // it can't offer a school that has no teachers to filter to.
  const schools = useMemo(() => {
    const seen = new Map<string, string>();
    for (const u of rows) {
      if (u.school_id && u.school_name) seen.set(u.school_id, u.school_name);
    }
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows]);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [bulk, setBulk] = useState<BulkRun | null>(null);
  const router = useRouter();
  const { can } = usePermissions();

  // Recomputed every render — fine, this is an admin table, not something
  // that needs to tick a countdown live. Kept separate from the "now" inside
  // the filter memo below so adding it doesn't force that memo to depend on
  // the wall clock and refilter on every render.
  const now = new Date();

  const filtered = useMemo(() => {
    const now = new Date();
    const filters = { q, plan, status, school };
    return rows.filter((u) => {
      if (!matchesTeacherFilter(u, filters, now)) return false;
      if (margin) {
        const m = marginPct(u.plan ?? "free", Number(u.cost_usd));
        if (margin === "low" && !(m !== null && m < 0.35)) return false;
        if (margin === "neg" && !(m !== null && m < 0)) return false;
      }
      return true;
    });
  }, [rows, q, plan, status, school, margin]);

  // One pure call per row, source order lives in trial-state.ts (unit tested
  // there: profile column, then earliest app_events row, then an estimate off
  // trial_ends_at). Computed once for the whole table rather than inline in
  // the row map, since both the table cell and the CSV export need it.
  const trialStartedById = useMemo(() => {
    const m = new Map<string, ReturnType<typeof trialStartedAt>>();
    for (const u of rows) {
      m.set(
        u.id,
        trialStartedAt({
          row: u,
          profileStartedAt: trialStartedProfile[u.id] ?? null,
          earliestEventAt: trialStartedEvent[u.id] ?? null,
        }),
      );
    }
    return m;
  }, [rows, trialStartedProfile, trialStartedEvent]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const allSelected = filtered.length > 0 && filtered.every((u) => selected.has(u.id));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(filtered.map((u) => u.id)));

  const exitSelect = () => {
    setSelecting(false);
    setSelected(new Set());
    setBulk(null);
  };

  /**
   * Run one action across the selected teachers, one at a time.
   *
   * Sequential rather than Promise.all: these hit Stripe and SendGrid, both of
   * which rate-limit, and a serial loop is what makes the "4 of 12" counter and
   * the per-teacher failure list honest. One teacher failing must not abandon
   * the rest — that's how you end up with half a job done and no record of
   * which half.
   */
  const runBulk = async (
    label: string,
    body: (u: TeacherRow) => Record<string, unknown>,
    path: string,
  ) => {
    const targets = filtered.filter((u) => selected.has(u.id));
    if (targets.length === 0) return;
    setBulk({ label, done: 0, total: targets.length, failures: [] });

    const failures: { email: string; error: string }[] = [];
    for (let i = 0; i < targets.length; i++) {
      const u = targets[i];
      try {
        const res = await fetch(path, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body(u)),
        });
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          failures.push({ email: u.email, error: json.error ?? `HTTP ${res.status}` });
        }
      } catch {
        failures.push({ email: u.email, error: "Network error" });
      }
      setBulk({ label, done: i + 1, total: targets.length, failures: [...failures] });
    }

    router.refresh();
  };

  // Exports exactly what's on screen — the same `filtered` array the table
  // renders — so the file always matches the "N shown" count next to it.
  // Generated in the browser from data that's already loaded: no route, no
  // second query, and no new service-role surface for personal data.
  const exportCsv = (rows: TeacherRow[], scope: "" | "selected-") => {
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(
      toCsv(EXPORT_HEADERS, rows.map((u) => exportRow(u, trialStartedById.get(u.id) ?? null))),
      `jooma-teachers-${scope}${stamp}.csv`,
    );
  };

  const clearFilters = () => {
    setQ("");
    setPlan("");
    setStatus("");
    setSchool("");
    setMargin("");
  };

  const hasFilters = q || plan || status || school || margin;

  const selectStyle: React.CSSProperties = {
    borderColor: "#EAE6F5",
    backgroundColor: "#fff",
    color: "#1D1730",
  };

  return (
    <>
      <div
        className="rounded-2xl border overflow-hidden"
        style={{ backgroundColor: "#FFFFFF", borderColor: "#EAE6F5" }}
      >
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b" style={{ borderColor: "#F1ECFC" }}>
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Name, email or user ID"
            className="text-sm rounded-lg border px-3 py-1.5 min-w-[220px]"
            style={selectStyle}
          />
          <select
            value={plan}
            onChange={(e) => setPlan(e.target.value)}
            className="text-sm rounded-lg border px-3 py-1.5"
            style={selectStyle}
          >
            <option value="">All plans</option>
            {/* No plan, then the plans we actually sell: Standard, Pro and
                Max. School isn't built, so listing it here reads as bloat. A
                teacher somehow holding it still renders their badge correctly
                below. */}
            {ADMIN_ASSIGNABLE_PLANS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
            <option value="pro_trial">Pro trial</option>
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="text-sm rounded-lg border px-3 py-1.5"
            style={selectStyle}
          >
            <option value="">Any status</option>
            <option value="suspended">Suspended</option>
            <option value={TRIAL_LIVE}>Trial live</option>
            <option value={TRIAL_ENDED}>Trial ended</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s.replace("_", " ")}
              </option>
            ))}
          </select>
          <select
            value={school}
            onChange={(e) => setSchool(e.target.value)}
            className="text-sm rounded-lg border px-3 py-1.5"
            style={selectStyle}
          >
            <option value="">Any school</option>
            <option value="none">No school (individual)</option>
            {schools.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <select
            value={margin}
            onChange={(e) => setMargin(e.target.value)}
            className="text-sm rounded-lg border px-3 py-1.5"
            style={selectStyle}
          >
            <option value="">Any margin</option>
            <option value="low">Margin under 35%</option>
            <option value="neg">Losing money</option>
          </select>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-sm font-semibold rounded-lg px-3 py-1.5 transition-colors hover:bg-black/5"
              style={{ color: "#6D6683" }}
            >
              Clear
            </button>
          )}

          <div className="flex-1" />

          <span
            className="text-xs font-semibold px-2 py-1 rounded-full whitespace-nowrap"
            style={{ backgroundColor: "#F1ECFC", color: "#6D6683" }}
          >
            {nf.format(filtered.length)} shown
          </span>

          {!selecting ? (
            <>
              <button
                type="button"
                onClick={() => exportCsv(filtered, "")}
                disabled={filtered.length === 0 || !can("export_personal_data")}
                title={
                  !can("export_personal_data")
                    ? "Your admin role can't export personal data"
                    : hasFilters
                      ? "Download the teachers matching your current filters as a CSV"
                      : "Download all teachers as a CSV"
                }
                className="text-sm font-semibold rounded-lg border px-3 py-1.5 transition-colors hover:bg-black/5 disabled:opacity-40"
                style={{ borderColor: "#EAE6F5", color: "#1D1730" }}
              >
                Export
              </button>
              <button
                type="button"
                onClick={() => setSelecting(true)}
                className="text-sm font-semibold rounded-lg border px-3 py-1.5 transition-colors hover:bg-black/5"
                style={{ borderColor: "#EAE6F5", color: "#1D1730" }}
              >
                Select
              </button>
            </>
          ) : (
            <>
              <span className="text-xs font-semibold px-2 py-1 rounded-full" style={{ backgroundColor: "#F1ECFC", color: "#6D6683" }}>
                {selected.size} selected
              </span>
              <button
                type="button"
                onClick={toggleAll}
                className="text-sm font-semibold rounded-lg border px-3 py-1.5 transition-colors hover:bg-black/5"
                style={{ borderColor: "#EAE6F5", color: "#1D1730" }}
              >
                {allSelected ? "Clear all" : "Select all"}
              </button>
              <button
                type="button"
                onClick={exitSelect}
                className="text-sm font-semibold rounded-lg border px-3 py-1.5 transition-colors hover:bg-black/5"
                style={{ borderColor: "#EAE6F5", color: "#1D1730" }}
              >
                Cancel
              </button>
            </>
          )}
        </div>

        {selecting && selected.size > 0 && (
          <div
            className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b"
            style={{ borderColor: "#F1ECFC", backgroundColor: "#FAF9FC" }}
          >
            <span className="text-xs font-semibold" style={{ color: "#3C3552" }}>
              {nf.format(selected.size)} selected
            </span>

            <button
              type="button"
              onClick={() => exportCsv(filtered.filter((u) => selected.has(u.id)), "selected-")}
              className="text-xs font-semibold rounded-lg border px-2.5 py-1 transition-colors hover:bg-black/5"
              style={{ borderColor: "#EAE6F5", color: "#1D1730" }}
            >
              Export selected
            </button>

            <button
              type="button"
              disabled={!can("reset_passwords") || bulk !== null}
              title={can("reset_passwords") ? undefined : "Your admin role can't reset passwords"}
              onClick={() => {
                if (!confirm(`Send a password reset email to ${selected.size} teacher(s)?`)) return;
                void runBulk(
                  "Sending password resets",
                  (u) => ({ userId: u.id }),
                  "/api/admin/teachers/reset-password",
                );
              }}
              className="text-xs font-semibold rounded-lg border px-2.5 py-1 transition-colors hover:bg-black/5 disabled:opacity-40"
              style={{ borderColor: "#EAE6F5", color: "#1D1730" }}
            >
              Send password reset
            </button>

            <button
              type="button"
              disabled={!can("suspend_accounts") || bulk !== null}
              title={can("suspend_accounts") ? undefined : "Your admin role can't suspend accounts"}
              onClick={() => {
                const reason = prompt(
                  `Suspend ${selected.size} teacher(s)? They'll be signed out and blocked from signing in.\n\nReason (goes in the audit log):`,
                );
                if (reason === null) return;
                void runBulk(
                  "Suspending",
                  (u) => ({ userId: u.id, suspend: true, reason }),
                  "/api/admin/teachers/suspend",
                );
              }}
              className="text-xs font-semibold rounded-lg border px-2.5 py-1 transition-colors hover:bg-black/5 disabled:opacity-40"
              style={{ borderColor: "#F3D3D0", color: "#B3261E" }}
            >
              Suspend
            </button>

            <button
              type="button"
              disabled={!can("suspend_accounts") || bulk !== null}
              title={can("suspend_accounts") ? undefined : "Your admin role can't suspend accounts"}
              onClick={() => {
                if (!confirm(`Lift the suspension on ${selected.size} teacher(s)?`)) return;
                void runBulk(
                  "Lifting suspensions",
                  (u) => ({ userId: u.id, suspend: false }),
                  "/api/admin/teachers/suspend",
                );
              }}
              className="text-xs font-semibold rounded-lg border px-2.5 py-1 transition-colors hover:bg-black/5 disabled:opacity-40"
              style={{ borderColor: "#EAE6F5", color: "#1D1730" }}
            >
              Unsuspend
            </button>

            <div className="flex-1" />

            {bulk && (
              <span className="text-xs" style={{ color: "#3C3552" }}>
                {bulk.done < bulk.total
                  ? `${bulk.label}… ${bulk.done} of ${bulk.total}`
                  : bulk.failures.length === 0
                    ? `Done — ${bulk.total} succeeded.`
                    : `Done — ${bulk.total - bulk.failures.length} succeeded, ${bulk.failures.length} failed.`}
              </span>
            )}
          </div>
        )}

        {/* Partial failures are listed rather than folded into a count: knowing
            WHICH teacher didn't get their email is the whole point. */}
        {bulk && bulk.done === bulk.total && bulk.failures.length > 0 && (
          <div className="px-4 py-2.5 border-b" style={{ borderColor: "#F1ECFC", backgroundColor: "#FBECEB" }}>
            <p className="text-xs font-semibold mb-1" style={{ color: "#B3261E" }}>
              These didn&rsquo;t go through:
            </p>
            <ul className="space-y-0.5">
              {bulk.failures.map((f) => (
                <li key={f.email} className="text-xs font-mono" style={{ color: "#B3261E" }}>
                  {f.email} — {f.error}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ color: "#6D6683" }} className="text-left">
                {selecting && (
                  <th className="px-4 py-3 w-8">
                    <input type="checkbox" checked={allSelected} onChange={toggleAll} />
                  </th>
                )}
                <th className="font-semibold px-4 py-3">Teacher</th>
                <th className="font-semibold px-4 py-3">Plan</th>
                <th className="font-semibold px-4 py-3">School</th>
                <th className="font-semibold px-4 py-3">Resources this month</th>
                <th className="font-semibold px-4 py-3">AI images</th>
                <th className="font-semibold px-4 py-3">Status</th>
                <th className="font-semibold px-4 py-3">Trial started</th>
                <th className="font-semibold px-4 py-3 text-right">Costs us</th>
                <th className="font-semibold px-4 py-3 text-right">Margin</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={selecting ? 10 : 9} className="px-4 py-10 text-center" style={{ color: "#6D6683" }}>
                    No teachers match that.
                  </td>
                </tr>
              ) : (
                filtered.map((u) => {
                  const name = [u.first_name, u.surname].filter(Boolean).join(" ");
                  // p stays the raw plan — it's what the Meter/AiChip/margin
                  // calcs below need (asPlanId already coerces "pro_trial" to
                  // "free" for limits, same as before this change). Only the
                  // Plan column's own Tag reads displayPlan: the owner wants
                  // that one cell to say "Free" for a pro_trial account, with
                  // the trial itself shown as the Status badge instead.
                  // Filtering still goes by the raw plan value
                  // (matchesTeacherFilter), so "Pro trial" in the filter keeps
                  // matching even though the column reads "Free".
                  const p = u.plan ?? "free";
                  const st = u.subscription_status ?? "";
                  const ss = STATUS_STYLE[st];
                  const cost = Number(u.cost_usd);
                  const m = marginPct(p, cost);
                  const badge = trialBadge(u, now);
                  const started = trialStartedById.get(u.id) ?? null;
                  return (
                    <tr
                      key={u.id}
                      className="border-t hover:bg-black/2"
                      style={{ borderColor: "#F1ECFC", cursor: selecting ? "default" : "pointer" }}
                      onClick={() => {
                        if (!selecting) setOpenId(u.id);
                      }}
                    >
                      {selecting && (
                        <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" checked={selected.has(u.id)} onChange={() => toggle(u.id)} />
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-medium whitespace-nowrap" style={{ color: "#1D1730" }}>
                            {name || u.email}
                          </span>
                          {u.is_admin && (
                            <span
                              className="text-[10px] font-semibold px-1.5 py-0.5 rounded"
                              style={{ backgroundColor: "#1D1730", color: "#fff" }}
                              title="Admin account — bypasses the monthly generation cap"
                            >
                              ADMIN
                            </span>
                          )}
                        </div>
                        {name && (
                          <div className="text-xs" style={{ color: "#6D6683" }}>
                            {u.email}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="capitalize">
                          <Tag tone={PLAN_TONE[displayPlan(u)] ?? "plain"}>{planLabel(displayPlan(u))}</Tag>
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap" style={{ color: "#3C3552" }}>
                        {u.school_name ?? (
                          <span style={{ color: "#6D6683" }}>Individual</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {u.is_admin ? (
                          // Admins skip the cap entirely, so metering them
                          // against one would read as "0 left of 5" while they
                          // generate freely. Show the raw count instead.
                          <span className="text-xs tabular-nums" style={{ color: "#3C3552" }}>
                            {nf.format(Number(u.generations_this_month))} used
                            <span style={{ color: "#6D6683" }}> · no cap</span>
                          </span>
                        ) : (
                          <Meter
                            used={Number(u.generations_this_month)}
                            allow={PLANS[asPlanId(p)].limits.monthlyGenerations}
                            topup={Number(u.resources_topup)}
                          />
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <AiChip
                          used={Number(u.ai_images_this_month)}
                          allow={PLANS[asPlanId(p)].limits.aiImageSlideshows}
                          topup={Number(u.ai_topup)}
                        />
                      </td>
                      <td className="px-4 py-3">
                        {/* Suspension outranks everything here: a suspended
                            teacher can't sign in at all, which matters more
                            than a trial or a card being current. Next, the
                            trial badge — it replaces the plain "trialing" pill
                            for a legacy Stripe trial with the days-left label,
                            and fills in what used to be a dash for the 10 day
                            Pro trial (its subscription_status is null). */}
                        {u.suspended_at ? (
                          <span
                            className="text-xs font-semibold px-2 py-1 rounded-full whitespace-nowrap"
                            style={{ backgroundColor: "#FBECEB", color: "#B3261E" }}
                          >
                            Suspended
                          </span>
                        ) : badge ? (
                          <Tag tone={badge.state === "live" ? "brand" : "plain"} dot>
                            {badge.label}
                          </Tag>
                        ) : st ? (
                          <span
                            className="text-xs font-semibold px-2 py-1 rounded-full capitalize whitespace-nowrap"
                            style={ss ? { backgroundColor: ss.bg, color: ss.color } : { backgroundColor: "#F1ECFC", color: "#6D6683" }}
                          >
                            {st.replace("_", " ")}
                          </span>
                        ) : (
                          <span style={{ color: "#6D6683" }}>—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {started ? (
                          <span className="text-xs" style={{ color: "#3C3552" }}>
                            {fmtShortDate(started.at)}
                            {started.estimated && (
                              <span
                                className="ml-1 text-[10px] font-semibold"
                                style={{ color: "#6D6683" }}
                                title="Estimated: 10 days before the trial's end date, no exact start recorded"
                              >
                                est.
                              </span>
                            )}
                          </span>
                        ) : (
                          <span style={{ color: "#6D6683" }}>—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold whitespace-nowrap" style={{ color: "#1D1730" }}>
                        {gbpFromUsd(cost)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {m === null ? (
                          <span
                            className="text-xs font-semibold px-2 py-1 rounded-full"
                            style={{ backgroundColor: "#F1ECFC", color: "#6D6683" }}
                          >
                            costs {gbpFromUsd(cost)}
                          </span>
                        ) : (
                          <span
                            className="text-xs font-semibold px-2 py-1 rounded-full"
                            style={
                              m < 0
                                ? { backgroundColor: "#FBECEB", color: "#B3261E" }
                                : m < 0.35
                                  ? { backgroundColor: "#FBF3DF", color: "#8A3C12" }
                                  : { backgroundColor: "#E1F5EE", color: "#0F6E56" }
                            }
                          >
                            {Math.round(m * 100)}%
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center gap-2 px-4 py-3 border-t text-xs" style={{ borderColor: "#F1ECFC", color: "#6D6683" }}>
          Showing {nf.format(filtered.length)} of {nf.format(rows.length)} teachers
        </div>
      </div>

      {openId && <TeacherDrawer userId={openId} onClose={() => setOpenId(null)} />}
    </>
  );
}
