"use client";

import Link from "next/link";
import { ArrowRight, Lightning, ShieldCheck, X } from "@phosphor-icons/react/dist/ssr";
import { useCountdown } from "@/app/lib/useCountdown";
import { useCyberMonday, type CyberMondayOffer } from "@/app/lib/useCyberMonday";
import { cmGbp } from "@/app/lib/cyber-monday";
import { PLAN_CONFIG } from "@/app/lib/plan-config";
import styles from "./CyberMondayCard.module.css";

/*
 * The Cyber Monday card on Today (docs/cybermonday/21-…), and the quiet
 * "already yearly" card. What it says is decided by the server
 * (/api/offers/cyber-monday): a buyer is pitched a year of Pro, a monthly
 * subscriber the yearly version of their own plan, and someone already yearly
 * is told there is nothing to do. Nobody gets sold what they already have.
 *
 * "Not now" and the X hide it and the sidebar nudge together, in this browser.
 */

const NAMES = { standard: "Standard", pro: "Pro", max: "Max" } as const;
const pad = (n: number) => String(n).padStart(2, "0");

export function cyberMondayCopy(offer: CyberMondayOffer): { head: string; sub: React.ReactNode; href: string } | null {
  const f = offer.figures;
  const name = NAMES[offer.plan];
  const href = `/pricing?plan=${offer.plan}&interval=year&from=cyber-monday`;
  if (offer.audience === "buyer") {
    return {
      head: `Get a year of ${name} for ${cmGbp(f.now)}`,
      sub: (
        <>
          That is <b>{cmGbp(f.perMonth)} a month</b>, with{" "}
          {PLAN_CONFIG[offer.plan].resources.toLocaleString("en-GB")} resources every month. Normally{" "}
          {cmGbp(f.normal)} for the year, so you save {cmGbp(f.saveVsYear)}.
        </>
      ),
      href,
    };
  }
  if (offer.audience === "monthly") {
    return {
      head: `You are paying ${cmGbp(f.monthly)} a month. Pay ${cmGbp(f.perMonth)} instead.`,
      sub: (
        <>
          Switch to yearly {name} at half price and the next twelve months cost <b>{cmGbp(f.now)}</b> instead
          of {cmGbp(f.twelveMonthly)}, less what is left of this month. Same plan, same resources,{" "}
          <b>{cmGbp(f.saveVsMonthly)} saved</b>.
        </>
      ),
      href,
    };
  }
  return null;
}

export default function CyberMondayCard() {
  const { offer, dismissed, dismiss } = useCyberMonday();
  const left = useCountdown(offer?.endsAt ?? null);

  if (!offer || dismissed || left === 0 || offer.audience === "none") return null;

  if (offer.audience === "annual") {
    return (
      <section className={styles.ok} data-testid="cm-card-annual">
        <ShieldCheck weight="fill" className={styles.okIcon} aria-hidden />
        <div className={styles.okText}>
          <b>You are already on a yearly plan</b>
          <p>Nothing to do. The Cyber Monday offer is for new yearly plans, and yours is already our best value.</p>
        </div>
        <button type="button" className={styles.okShut} onClick={dismiss} aria-label="Hide this">
          <X weight="bold" aria-hidden />
        </button>
      </section>
    );
  }

  const copy = cyberMondayCopy(offer);
  if (!copy) return null;
  const s = Math.floor((left ?? 0) / 1000);
  const units: [string, string][] = [
    [pad(Math.floor(s / 86400)), "Days"],
    [pad(Math.floor((s % 86400) / 3600)), "Hrs"],
    [pad(Math.floor((s % 3600) / 60)), "Min"],
    [pad(s % 60), "Sec"],
  ];

  return (
    <section className={styles.card} data-testid="cm-card" data-audience={offer.audience}>
      <button type="button" className={styles.shut} onClick={dismiss} aria-label="Hide this offer">
        <X weight="bold" aria-hidden />
      </button>
      <div className={styles.in}>
        <div className={styles.txt}>
          <span className={styles.tag}>
            <Lightning weight="fill" aria-hidden /> Cyber Monday
          </span>
          <h3 className={styles.head} data-testid="cm-card-head">
            {copy.head}
          </h3>
          <p className={styles.sub}>{copy.sub}</p>
          <div className={styles.acts}>
            <Link href={copy.href} className={styles.go} data-testid="cm-card-claim">
              Claim 50% off <ArrowRight weight="fill" aria-hidden />
            </Link>
            <button type="button" className={styles.later} onClick={dismiss} data-testid="cm-card-later">
              Not now
            </button>
          </div>
        </div>
        <div className={styles.cd}>
          <div className={styles.row} role="timer" aria-live="off">
            {units.map(([v, label]) => (
              <div key={label} className={styles.unit}>
                <b>{left === null ? "--" : v}</b>
                <span>{label}</span>
              </div>
            ))}
          </div>
          <p className={styles.ends}>Ends Sunday at midnight</p>
        </div>
      </div>
    </section>
  );
}

/** The sidebar's second, quieter ask. Same offer, same dismissal. */
export function CyberMondayNudge() {
  const { offer, dismissed } = useCyberMonday();
  const left = useCountdown(offer?.endsAt ?? null, 30_000);
  if (!offer || dismissed || left === 0) return null;
  if (offer.audience !== "buyer" && offer.audience !== "monthly") return null;
  const s = Math.floor((left ?? 0) / 1000);
  const line =
    offer.audience === "monthly"
      ? `Your plan drops to ${cmGbp(offer.figures.perMonth)} a month.`
      : `${NAMES[offer.plan]} drops to ${cmGbp(offer.figures.perMonth)} a month.`;
  return (
    <Link
      href={`/pricing?plan=${offer.plan}&interval=year&from=cyber-monday`}
      className={styles.nudge}
      data-testid="cm-nudge"
    >
      <span className={styles.nudgeTop}>
        <b>50% off yearly</b>
        {left !== null && (
          <span className={styles.nudgeTick}>
            {pad(Math.floor(s / 86400))}d {pad(Math.floor((s % 86400) / 3600))}h {pad(Math.floor((s % 3600) / 60))}m
          </span>
        )}
      </span>
      <span className={styles.nudgeLine}>{line}</span>
    </Link>
  );
}
