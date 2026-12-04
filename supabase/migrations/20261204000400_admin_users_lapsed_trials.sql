-- Admin Teachers page: "Trial ended" also finds lapsed trials already on Free.
--
-- my_resources() flips an expired pro_trial to plan 'free' on the teacher's
-- next visit and keeps trial_ends_at. 20261204000000 returned the date only
-- for pro_trial and 'trialing' rows, so most lapsed trials (the ones who came
-- back once) dropped out of the filter. Now a Free account with no
-- subscription status also returns its trial_ends_at; the page reads a past
-- date there as "Trial ended" (app/lib/admin/trial-state.ts, unit tested).
--
-- Same return type, so create or replace; guard and grants unchanged.

create or replace function admin_users()
returns table(id uuid, email text, first_name text, surname text, plan text, subscription_status text, is_admin boolean, created_at timestamp with time zone, generations bigint, generations_this_month bigint, cost_usd numeric, ai_images_this_month bigint, resources_topup bigint, ai_topup bigint, school_id uuid, school_name text, suspended_at timestamp with time zone, trial_ends_at timestamp with time zone)
language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  perform admin_require_section('see_people');
  return query
    select
      u.id, u.email::text, p.first_name, p.surname, p.plan, p.subscription_status,
      coalesce(p.is_admin, false), u.created_at,
      coalesce(r.gens, 0), coalesce(rm.gens, 0),
      coalesce(tu.cost, 0) + coalesce(ac.cost, 0),
      coalesce(img.units, 0),
      coalesce(gr.resource_topup, 0), coalesce(gr.ai_topup, 0),
      p.school_id, sc.name,
      p.suspended_at,
      -- One date for both trial shapes. The 10 day Pro trial keeps its end in
      -- trial_ends_at; an older Stripe trial ('trialing') keeps it in
      -- current_period_end. Null for everyone else, so a stale date left on a
      -- converted account never reads as a trial.
      case
        when p.plan = 'pro_trial' then p.trial_ends_at
        when p.subscription_status = 'trialing' then coalesce(p.trial_ends_at, p.current_period_end)
        -- An expired trial already moved to free by my_resources() keeps its
        -- date: a lapsed trial that never paid. Any status means they had a
        -- subscription at some point, so those stay null.
        when coalesce(p.plan, 'free') = 'free' and p.subscription_status is null then p.trial_ends_at
      end
    from profiles p
    join auth.users u on u.id = p.id
    left join schools sc on sc.id = p.school_id
    left join (select tr.user_id, count(*) as gens from tool_runs tr group by tr.user_id) r
      on r.user_id = u.id
    left join (
      select tr2.user_id, count(*) as gens from tool_runs tr2
      where tr2.created_at >= date_trunc('month', now()) group by tr2.user_id
    ) rm on rm.user_id = u.id
    left join (select t2.user_id, sum(t2.cost_usd) as cost from token_usage t2 group by t2.user_id) tu
      on tu.user_id = u.id
    left join (select a2.user_id, sum(a2.cost_usd) as cost from asset_cost a2 group by a2.user_id) ac
      on ac.user_id = u.id
    left join (
      select a3.user_id, sum(a3.units)::bigint as units from asset_cost a3
      where a3.kind = 'image' and a3.created_at >= date_trunc('month', now())
      group by a3.user_id
    ) img on img.user_id = u.id
    left join (
      select g.user_id,
        sum(g.amount) filter (where g.kind = 'resource')::bigint as resource_topup,
        sum(g.amount) filter (where g.kind = 'ai_image')::bigint as ai_topup
      from allowance_grants g
      where g.created_at >= date_trunc('month', now())
        and (g.expires_at is null or g.expires_at > now())
      group by g.user_id
    ) gr on gr.user_id = u.id
    order by u.created_at desc;
end;
$function$;

revoke execute on function admin_users() from anon, public;
grant execute on function admin_users() to authenticated;
