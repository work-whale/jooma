-- Ending an ambassador early from the admin console (agreement clauses 3 and 9).
--
-- Until now the only way out was "End for inactivity" (clause 5), offered once
-- a review had run out. The owner needs to remove an ambassador at any time.
-- The signed agreement allows two ways:
--
--   clause 3  either side may end early with 30 days' written notice. The
--             agreement stays live to the notice end, so existing subscribers
--             keep earning commission until then, and the balance is paid.
--   clause 9  a broken rule ends it at once and forfeits any unpaid balance.
--
-- Both set status 'ended' at once, so nobody new is credited (claim and the
-- webhook only credit an active code) and the route switches the Stripe codes
-- off. Commission needs no new rule: commissionForInvoice already pays nothing
-- on a payment after agreement_ends_at, so the date set here is the switch.
-- History is kept: nothing is deleted.
--
-- Pure mirror of the rules: app/lib/ambassador-ending.ts (unit tested).

-- ── Clause 3: 30 days' notice ──────────────────────────────────────────────
create or replace function admin_end_ambassador_with_notice(p_id uuid, p_reason text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  a        ambassadors;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_ends   timestamptz;
begin
  perform admin_require_section('see_money');
  if not admin_can('change_plan') then raise exception 'your role cannot end an agreement'; end if;
  if v_reason = '' then raise exception 'give the reason, it goes in the written notice'; end if;

  select * into a from ambassadors where id = p_id for update;
  if a.id is null then raise exception 'no such ambassador'; end if;
  if a.status = 'ended' then raise exception 'this agreement has already ended'; end if;
  if a.agreement_ends_at is not null and a.agreement_ends_at <= now() then
    raise exception 'this agreement has already run out';
  end if;

  v_ends := least(coalesce(a.agreement_ends_at, 'infinity'::timestamptz), now() + interval '30 days');

  update ambassadors
     set status = 'ended',
         ended_at = now(),
         end_reason = v_reason,
         agreement_ends_at = v_ends,
         pro_until = case when pro_until is null then null else least(pro_until, v_ends) end,
         review_started_at = null,
         review_deadline = null,
         updated_at = now()
   where id = p_id;

  perform admin_log(
    'Ended ambassador agreement with 30 days notice',
    'billing', 'ambassador', p_id::text, a.full_name,
    jsonb_build_object('reason', v_reason, 'agreement_ends_at', v_ends)
  );

  return jsonb_build_object(
    'agreement_ends_at', v_ends,
    'pro_until', (select pro_until from ambassadors where id = p_id),
    'promotion_code_ids', coalesce(
      (select jsonb_agg(c.promotion_code_id) from ambassador_codes c
        where c.ambassador_id = p_id and c.promotion_code_id is not null),
      '[]'::jsonb)
  );
end;
$$;
revoke execute on function admin_end_ambassador_with_notice(uuid, text) from anon, public;
grant execute on function admin_end_ambassador_with_notice(uuid, text) to authenticated;


-- ── Clause 9: a broken rule, at once ───────────────────────────────────────
-- Allowed while the agreement is still running, which includes a notice
-- period or an ending for inactivity (both still pay commission). Unpaid
-- commission is marked reversed with a note; paid rows are left alone.
create or replace function admin_end_ambassador_for_breach(p_id uuid, p_reason text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  a           ambassadors;
  v_reason    text := btrim(coalesce(p_reason, ''));
  v_forfeited bigint;
begin
  perform admin_require_section('see_money');
  if not admin_can('change_plan') then raise exception 'your role cannot end an agreement'; end if;
  if v_reason = '' then raise exception 'give the reason, it goes in the written notice'; end if;

  select * into a from ambassadors where id = p_id for update;
  if a.id is null then raise exception 'no such ambassador'; end if;
  if a.agreement_ends_at is not null and a.agreement_ends_at <= now() then
    raise exception 'this agreement has already run out';
  end if;

  update ambassadors
     set status = 'ended',
         ended_at = now(),
         end_reason = v_reason,
         agreement_ends_at = now(),
         pro_until = case when pro_until is null then null else least(pro_until, now()) end,
         review_started_at = null,
         review_deadline = null,
         updated_at = now()
   where id = p_id;

  with gone as (
    update ambassador_commissions
       set status = 'reversed',
           note = left('Forfeited: agreement ended under clause 9. ' || coalesce(note, ''), 500)
     where ambassador_id = p_id
       and status = 'unpaid'
    returning amount_pence
  )
  select coalesce(sum(amount_pence), 0) into v_forfeited from gone;

  perform admin_log(
    'Ended ambassador agreement at once (clause 9)',
    'billing', 'ambassador', p_id::text, a.full_name,
    jsonb_build_object('reason', v_reason, 'forfeited_pence', v_forfeited)
  );

  return jsonb_build_object(
    'forfeited_pence', v_forfeited,
    'promotion_code_ids', coalesce(
      (select jsonb_agg(c.promotion_code_id) from ambassador_codes c
        where c.ambassador_id = p_id and c.promotion_code_id is not null),
      '[]'::jsonb)
  );
end;
$$;
revoke execute on function admin_end_ambassador_for_breach(uuid, text) from anon, public;
grant execute on function admin_end_ambassador_for_breach(uuid, text) to authenticated;


-- ── The written notices ────────────────────────────────────────────────────
insert into email_templates (key, name, trigger_description, subject, live, sort)
select 'ambassador_ended_notice', 'Ambassador ended with notice',
       'An admin ends an agreement early with 30 days notice (clause 3). The written notice: the reason they typed, the date the agreement ends, and that existing subscribers keep paying commission until then.',
       'Notice that your Jooma Ambassador agreement is ending', true, 16
where not exists (select 1 from email_templates where key = 'ambassador_ended_notice');

insert into email_templates (key, name, trigger_description, subject, live, sort)
select 'ambassador_ended_breach', 'Ambassador ended for a broken rule',
       'An admin ends an agreement at once because a clause 9 rule was broken. The written notice: the reason they typed, that commission has stopped and the unpaid balance is forfeited.',
       'Your Jooma Ambassador agreement has ended', true, 17
where not exists (select 1 from email_templates where key = 'ambassador_ended_breach');
