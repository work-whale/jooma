"use client";

import { useEffect, useState } from "react";
import type { InvoiceDetail } from "@/app/lib/admin/invoice-detail";
import { fmtDate, fmtDateTime, gbp } from "../format";
import { C, DL, Drawer, DrawerBody, DrawerHeader, Note, Row, Section, Skeleton, StatusTag, Tag } from "../ui";

/**
 * One payment in full: our row plus a live read of Stripe. Opened by clicking
 * a reference on the Payments & Invoices page. Read only.
 */
export default function InvoiceDrawer({
  invoiceId,
  reference,
  onClose,
}: {
  invoiceId: string;
  reference: string;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<InvoiceDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/admin/invoices/${invoiceId}`)
      .then(async (res) => {
        const json = await res.json();
        if (!live) return;
        if (!res.ok) setError(json.error ?? "Could not load this payment.");
        else setDetail(json as InvoiceDetail);
      })
      .catch(() => live && setError("Could not load this payment."));
    return () => {
      live = false;
    };
  }, [invoiceId]);

  return (
    <Drawer onClose={onClose} width="max-w-lg">
      {(close) => (
        <>
          <DrawerHeader
            title={reference}
            sub={detail ? `${detail.payer} · ${gbp(detail.amountGbp)}` : "Loading"}
            tags={
              detail && (
                <>
                  <StatusTag status={detail.status} />
                  <Tag tone="plain">{typeLabel(detail.type)}</Tag>
                  {detail.billingReason && <Tag tone="plain">{detail.billingReason}</Tag>}
                </>
              )
            }
            onClose={close}
          />
          <DrawerBody>
            {error && <Note tone="danger">{error}</Note>}
            {!detail && !error && (
              <div className="space-y-3">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
              </div>
            )}
            {detail && <Body d={detail} />}
          </DrawerBody>
        </>
      )}
    </Drawer>
  );
}

function Body({ d }: { d: InvoiceDetail }) {
  return (
    <>
      {d.stripeError && (
        <Note tone="warn">Stripe could not be read, so only our own record shows. ({d.stripeError})</Note>
      )}

      <Section title="Dates">
        <DL>
          {d.dates.map((x, i) => (
            <Row key={`${x.label}-${i}`} label={x.label} value={x.label === "Due" ? fmtDate(x.at) : fmtDateTime(x.at)} />
          ))}
          {d.period && <Row label="Covers" value={`${fmtDate(d.period.start)} to ${fmtDate(d.period.end)}`} />}
          {d.nextAttemptAt && <Row label="Next retry" value={fmtDateTime(d.nextAttemptAt)} />}
        </DL>
      </Section>

      <Section title="Payment">
        <DL>
          <Row label="Amount" value={gbp(d.amountGbp)} />
          {d.method && <Row label="Method" value={d.method} />}
          {d.card && <Row label="Card" value={`${cap(d.card.brand)} ending ${d.card.last4}`} />}
          {d.poNumber && <Row label="PO number" value={d.poNumber} />}
          {d.stripeNumber && <Row label="Stripe number" value={<span className="font-mono text-xs">{d.stripeNumber}</span>} />}
          {d.attempts > 0 && <Row label="Attempts" value={d.attempts} />}
          {d.failureReason && <Row label="Failure" value={<span style={{ color: C.danger }}>{d.failureReason}</span>} />}
          {d.writtenOff && <Row label="Written off because" value={d.writtenOff.reason} />}
        </DL>
      </Section>

      {(d.lines.length > 0 || d.money) && (
        <Section title="Breakdown">
          <DL>
            {d.lines.map((l, i) => (
              <Row key={i} label={l.description} value={gbp(l.amountGbp)} />
            ))}
            {d.money && d.money.discountGbp > 0 && <Row label="Discount" value={`-${gbp(d.money.discountGbp)}`} />}
            {d.money && d.money.taxGbp > 0 && <Row label="Tax" value={gbp(d.money.taxGbp)} />}
            {d.money && <Row label="Total" value={<strong>{gbp(d.money.totalGbp)}</strong>} />}
            {d.money && <Row label="Paid" value={gbp(d.money.paidGbp)} />}
          </DL>
        </Section>
      )}

      {d.refunds.length > 0 && (
        <Section title={d.fullyRefunded ? "Refunds (in full)" : "Refunds (part)"}>
          <DL>
            {d.refunds.map((r, i) => (
              <Row
                key={i}
                label={`${fmtDateTime(r.at)}${r.reason ? ` · ${r.reason}` : ""}`}
                value={`${gbp(r.amountGbp)}${r.status && r.status !== "succeeded" ? ` (${r.status})` : ""}`}
              />
            ))}
            <Row label="Refunded in total" value={gbp(d.refundedGbp)} />
          </DL>
        </Section>
      )}

      <Section title="Links">
        <div className="flex flex-col gap-1.5 text-sm">
          {d.links.hostedInvoice && <A href={d.links.hostedInvoice}>Invoice page (what the payer sees)</A>}
          {d.links.pdf && <A href={d.links.pdf}>Invoice PDF</A>}
          {d.links.receipt && <A href={d.links.receipt}>Receipt</A>}
          {d.links.stripeDashboard && <A href={d.links.stripeDashboard}>Open in Stripe</A>}
          {!Object.values(d.links).some(Boolean) && (
            <span style={{ color: C.muted }}>No Stripe record. This is a school invoice we raised.</span>
          )}
        </div>
      </Section>
    </>
  );
}

function A({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline" style={{ color: C.brand }}>
      {children}
    </a>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function typeLabel(t: string): string {
  return t === "school" ? "School invoice" : t === "topup" ? "Top up" : t === "card" ? "Card" : cap(t);
}
