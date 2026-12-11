-- ── Writing off failed card payments ────────────────────────────────────────
-- Until now a failed card payment stayed "failed" for ever, counted in the
-- "at risk" figure on Payments & invoices, even after Stripe had given up and
-- the subscription had ended. The only button was "Mark paid", which changed
-- our row and left Stripe saying the money was owed.
--
-- This adds:
--   * status 'written_off', with when and why, set only through
--     admin_write_off_invoice() (the route marks the Stripe invoice
--     uncollectible first; the webhook follows invoice.marked_uncollectible
--     so a write-off done in the Stripe dashboard lands here too)
--   * last_emailed_at, for the "Email teacher" button's once-a-day limit
--   * admin_set_invoice_status() refusing 'paid' on anything but a school
--     invoice: Stripe marks card and top-up payments paid, by webhook.

alter table invoices drop constraint if exists invoices_status_check;
alter table invoices add constraint invoices_status_check
  check (status in ('draft','sent','paid','overdue','failed','refunded','void','written_off'));

alter table invoices add column if not exists written_off_at     timestamptz;
alter table invoices add column if not exists written_off_reason text;
alter table invoices add column if not exists last_emailed_at    timestamptz;


create or replace function admin_write_off_invoice(inv_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_ref    text;
  v_status text;
begin
  perform admin_require_section('issue_refunds');
  if p_reason is null or p_reason not in ('plan_ended','teacher_stopped','duplicate','other') then
    raise exception 'invalid reason';
  end if;

  select reference, status into v_ref, v_status from invoices where id = inv_id for update;
  if v_ref is null then raise exception 'no such invoice'; end if;
  if v_status <> 'failed' then raise exception 'only a failed payment can be written off'; end if;

  update invoices
     set status = 'written_off',
         written_off_at = now(),
         written_off_reason = p_reason,
         updated_at = now()
   where id = inv_id;

  perform admin_log('Wrote off invoice', 'billing', 'invoice', inv_id::text, v_ref,
    jsonb_build_object('reason', p_reason));
end;
$$;
revoke execute on function admin_write_off_invoice(uuid, text) from public, anon;
grant execute on function admin_write_off_invoice(uuid, text) to authenticated;


create or replace function admin_log_invoice_email(inv_id uuid, p_kind text)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare v_ref text;
begin
  perform admin_require_section('see_money');
  if p_kind is null or p_kind not in ('update_card','plan_ended') then
    raise exception 'invalid kind';
  end if;

  update invoices set last_emailed_at = now(), updated_at = now()
   where id = inv_id
  returning reference into v_ref;
  if v_ref is null then raise exception 'no such invoice'; end if;

  perform admin_log('Emailed teacher about failed payment', 'billing', 'invoice', inv_id::text, v_ref,
    jsonb_build_object('kind', p_kind));
end;
$$;
revoke execute on function admin_log_invoice_email(uuid, text) from public, anon;
grant execute on function admin_log_invoice_email(uuid, text) to authenticated;


-- Same as 20260805001000 apart from the card guard. 'written_off' is
-- deliberately NOT in the allowed list: it goes through the function above,
-- which checks the permission and records the reason.
create or replace function admin_set_invoice_status(inv_id uuid, p_status text)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_ref  text;
  v_type text;
begin
  if not is_admin() then raise exception 'not authorized'; end if;
  if p_status not in ('draft','sent','paid','overdue','failed','refunded','void') then
    raise exception 'invalid status';
  end if;

  select type into v_type from invoices where id = inv_id;
  if p_status = 'paid' and v_type is not null and v_type <> 'school' then
    raise exception 'card payments are marked paid by Stripe';
  end if;

  update invoices
     set status = p_status,
         paid_at = case when p_status = 'paid' then coalesce(paid_at, now()) else paid_at end,
         updated_at = now()
   where id = inv_id
  returning reference into v_ref;

  if v_ref is null then raise exception 'no such invoice'; end if;

  perform admin_log('Marked invoice ' || p_status, 'billing', 'invoice', inv_id::text, v_ref,
    jsonb_build_object('status', p_status));
end;
$$;
revoke execute on function admin_set_invoice_status(uuid, text) from anon, public;
grant execute on function admin_set_invoice_status(uuid, text) to authenticated;
