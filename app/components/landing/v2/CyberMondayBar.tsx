"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Copy, X } from "@phosphor-icons/react/dist/ssr";
import { useCountdown } from "@/app/lib/useCountdown";
import { useStoredFlag } from "@/app/lib/useStoredFlag";
import { CYBER_MONDAY } from "@/app/lib/cyber-monday";
import styles from "./CyberMondayBar.module.css";

/*
 * The Cyber Monday floating bar on the landing page (docs/cybermonday/20-…).
 *
 * Rendered by app/page.tsx only while the offer runs (checked on the server);
 * here it also hides itself the second the countdown reaches zero, so a page
 * left open overnight does not keep selling an offer that has ended. Checkout
 * is the real authority: it stops applying the discount at the same moment.
 *
 * Dismissing is remembered in this browser only (useStoredFlag). The server
 * render treats it as dismissed, so it never flashes for someone who closed it.
 *
 * While it shows, it publishes its height as --promo-bar-h on <html> and pads
 * the body by the same amount, so the page footer and the cookie banner (which
 * reads the variable) are never hidden behind it.
 */

const DISMISS_KEY = "jooma_cm26_bar_dismissed";

const pad = (n: number) => String(n).padStart(2, "0");

export default function CyberMondayBar() {
  const [dismissed, setDismissed] = useStoredFlag(DISMISS_KEY, false, true);
  const left = useCountdown(CYBER_MONDAY.endsAt);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLElement>(null);

  // Before the first tick `left` is null; treat that as running so the bar
  // does not wait a second to appear. Zero means over.
  const visible = !dismissed && left !== 0;

  useEffect(() => {
    const el = ref.current;
    const root = document.documentElement;
    if (!visible || !el) return;
    const measure = () => {
      const h = `${el.offsetHeight}px`;
      root.style.setProperty("--promo-bar-h", h);
      document.body.style.paddingBottom = h;
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--promo-bar-h");
      document.body.style.paddingBottom = "";
    };
  }, [visible]);

  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(id);
  }, [copied]);

  if (!visible) return null;

  const s = Math.floor((left ?? 0) / 1000);
  const units: [string, string][] = [
    [pad(Math.floor(s / 86400)), "Days"],
    [pad(Math.floor((s % 86400) / 3600)), "Hrs"],
    [pad(Math.floor((s % 3600) / 60)), "Min"],
    [pad(s % 60), "Sec"],
  ];

  async function copy() {
    try {
      await navigator.clipboard.writeText(CYBER_MONDAY.code);
      setCopied(true);
      return;
    } catch {
      // Older Safari, or a page not served over https: the textarea route.
    }
    try {
      const t = document.createElement("textarea");
      t.value = CYBER_MONDAY.code;
      t.setAttribute("readonly", "");
      t.style.position = "fixed";
      t.style.top = "-99px";
      document.body.appendChild(t);
      t.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(t);
      if (ok) setCopied(true);
    } catch {
      // Nothing more to try; the code is on screen to type.
    }
  }

  return (
    <aside ref={ref} className={styles.bar} aria-label="Cyber Monday offer" data-testid="cm-bar">
      <div className={styles.inner}>
        <div className={styles.say}>
          <b>50% off every yearly plan</b>
          <span>Ends Sunday at midnight. Applied for you at checkout.</span>
        </div>

        <div className={styles.cd} role="timer" aria-live="off" data-testid="cm-bar-countdown">
          {units.map(([v, label], i) => (
            <div key={label} className={styles.unitWrap}>
              {i > 0 && (
                <span className={styles.sep} aria-hidden>
                  :
                </span>
              )}
              <div className={styles.unit}>
                <b>{left === null ? "--" : v}</b>
                <span>{label}</span>
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          className={styles.code}
          onClick={() => void copy()}
          aria-label={`Copy the code ${CYBER_MONDAY.code}`}
          data-testid="cm-bar-copy"
        >
          <Copy weight="fill" aria-hidden />
          <span className={copied ? styles.done : undefined}>{copied ? "Copied" : CYBER_MONDAY.code}</span>
        </button>

        <a className={styles.go} href="#pricing" data-testid="cm-bar-claim">
          Claim 50% off <ArrowRight weight="fill" aria-hidden />
        </a>
      </div>
      <button
        type="button"
        className={styles.shut}
        onClick={() => setDismissed(true)}
        aria-label="Close this offer"
        data-testid="cm-bar-close"
      >
        <X weight="bold" aria-hidden />
      </button>
    </aside>
  );
}
