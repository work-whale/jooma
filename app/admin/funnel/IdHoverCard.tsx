"use client";

import { useId, useState } from "react";
import { C } from "../ui";
import { catalogueEntry } from "@/app/lib/admin/lifecycle-catalogue";

/*
 * The hover/focus card on a P or E id in the Plans results tables (Tidy
 * phase 2): what it is, in plain English, and what triggers it. `title` is
 * kept as a fallback (a screen reader or a browser with no JS still gets the
 * text); the floating card is the richer version, shown on hover AND on
 * keyboard focus, with role="tooltip" so it reads as one to assistive tech.
 */

export default function IdHoverCard({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();
  const entry = catalogueEntry(id);

  if (!entry) return <span>{id}</span>;

  const summary = `${entry.name}. ${entry.what} ${entry.trigger}`;

  return (
    <span
      className="relative inline-block cursor-help underline decoration-dotted"
      style={{ textDecorationColor: C.border }}
      tabIndex={0}
      title={summary}
      aria-describedby={open ? tooltipId : undefined}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {id}
      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className="absolute left-0 top-full z-20 mt-1 w-64 rounded-lg border p-2 text-left text-xs font-normal normal-case shadow-lg"
          style={{ borderColor: C.border, backgroundColor: C.surface, color: C.ink }}
        >
          <b>{entry.name}</b>
          <div style={{ color: C.ink2 }}>{entry.what}</div>
          <div className="mt-1" style={{ color: C.muted }}>
            {entry.trigger}
          </div>
        </span>
      )}
    </span>
  );
}
