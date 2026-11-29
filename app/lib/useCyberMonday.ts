"use client";

import { useEffect, useState } from "react";
import { useStoredFlag } from "@/app/lib/useStoredFlag";
import type { CyberMondayAudience, CyberMondayFigures, CyberMondayPlan } from "@/app/lib/cyber-monday";

/*
 * The Cyber Monday offer for the signed-in teacher, as /api/offers/cyber-monday
 * decides it. Shared by the Today card and the sidebar nudge: ONE request per
 * page load (a module-level promise), and one dismissal for both.
 *
 * Dismissal is remembered in this browser (useStoredFlag), not on the account:
 * a one-week promotion did not earn a migration. The server snapshot reads as
 * dismissed, so neither ever flashes for someone who closed it.
 */

export interface CyberMondayOffer {
  active: true;
  endsAt: string;
  code: string;
  audience: CyberMondayAudience;
  plan: CyberMondayPlan;
  figures: CyberMondayFigures;
}

let request: Promise<CyberMondayOffer | null> | null = null;

function load(): Promise<CyberMondayOffer | null> {
  request ??= fetch("/api/offers/cyber-monday", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { active?: boolean } | null) => (d?.active ? (d as CyberMondayOffer) : null))
    .catch(() => {
      request = null; // let the next mount retry
      return null;
    });
  return request;
}

export const CM_DASH_DISMISS_KEY = "jooma_cm26_dash_dismissed";

export function useCyberMonday(): {
  offer: CyberMondayOffer | null;
  dismissed: boolean;
  dismiss: () => void;
} {
  const [offer, setOffer] = useState<CyberMondayOffer | null>(null);
  const [dismissed, setDismissed] = useStoredFlag(CM_DASH_DISMISS_KEY, false, true);

  useEffect(() => {
    let live = true;
    void load().then((o) => {
      if (live) setOffer(o);
    });
    return () => {
      live = false;
    };
  }, []);

  return { offer, dismissed, dismiss: () => setDismissed(true) };
}
