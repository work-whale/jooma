"use client";

import { useEffect, useState } from "react";
import { useStoredFlag } from "@/app/lib/useStoredFlag";
import type { CyberMondayAudience, CyberMondayFigures, CyberMondayPlan } from "@/app/lib/cyber-monday";

/*
 * The Cyber Monday offer for the signed-in teacher, as /api/offers/cyber-monday
 * decides it. Shared by the Today card and the sidebar nudge: one request when
 * they mount together, and one dismissal for both.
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

// Shared only by components mounting together (the card and the nudge), for a
// few seconds. Not for the session: a sign-out and a different sign-in in the
// same tab must never be shown the previous account's offer.
const SHARE_MS = 5_000;
let request: { at: number; promise: Promise<CyberMondayOffer | null> } | null = null;

function load(): Promise<CyberMondayOffer | null> {
  if (request && Date.now() - request.at < SHARE_MS) return request.promise;
  const promise = fetch("/api/offers/cyber-monday", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { active?: boolean } | null) => (d?.active ? (d as CyberMondayOffer) : null))
    .catch(() => null);
  request = { at: Date.now(), promise };
  return promise;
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
