-- "Share with Jooma" for every classroom tool, not only slides, comprehension
-- and worksheets.
--
-- The homepage's "Made with Jooma" row (showcase_items, 20261005000000) knew
-- three kinds. This adds a fourth, 'resource': a tool_runs row owned by the
-- caller whose tool is on the classroom allowlist, the same list share links
-- use (resource_link_slugs(), 20261120000300). There is ONE list. The homepage
-- is public and shows the teacher's full name, so a tool that can hold a
-- pupil's, parent's or colleague's details (reports, profiles, behaviour,
-- SEND, letters, newsletters, staff documents) is never offered.
--
-- What changes:
--   1. showcase_items.kind also allows 'resource'. Existing rows are untouched.
--   2. set_showcase_consent() accepts 'resource'. The old three kinds behave
--      exactly as before. A slideshow, comprehension or worksheet run is
--      refused as a 'resource', so each resource has one way in. The allowlist
--      is checked when saying yes; saying no (withdrawing) always works, even
--      if the tool has since left the list.
--   3. public_showcase() and public_showcase_item() also return tool_slug (so
--      a card and a page can name the tool), and the second returns the five
--      input keys a quiz needs to draw itself, as resource_link_row() does.
--      Nothing else of the run's input. The allowlist is checked again on
--      every public read, so taking a tool off the list drops its cards.
--   4. admin_list_showcase() also returns tool_slug, so a reviewer sees which
--      tool a card came from.
--
-- Verified by scripts/verify-showcase-resource.mjs.

-- ── 1. The new kind ─────────────────────────────────────────────────────────
alter table public.showcase_items drop constraint if exists showcase_items_kind_check;
alter table public.showcase_items
  add constraint showcase_items_kind_check
  check (kind in ('slides', 'comprehension', 'worksheet', 'resource'));


-- ── 2. The teacher's answer ─────────────────────────────────────────────────
create or replace function public.set_showcase_consent(
  p_kind        text,
  p_resource_id uuid,
  p_consent     boolean
)
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_title    text;
  v_subject  text;
  v_year     text;
  v_region   text;
  v_existing showcase_items%rowtype;
  v_status   text;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if p_kind not in ('slides', 'comprehension', 'worksheet', 'resource') then
    raise exception 'unknown kind %', p_kind;
  end if;

  -- Ownership, and the card details, from the resource itself. Nothing the
  -- client sends ends up on the landing page except the yes or no.
  if p_kind = 'slides' then
    select p.title,
           nullif(p.generation_params -> 'curriculum' ->> 'subject', ''),
           nullif(p.generation_params ->> 'year', '')
      into v_title, v_subject, v_year
      from presentations p
     where p.id = p_resource_id and p.user_id = v_uid;
  elsif p_kind = 'resource' then
    -- The three older kinds go through their own kind, so a resource is any
    -- other allowlisted tool. The allowlist matters when offering; taking it
    -- back must work whatever the list says now.
    select coalesce(nullif(r.title, ''), nullif(r.input ->> 'topic', '')),
           nullif(r.input ->> 'subject', ''),
           nullif(r.input ->> 'yearGroup', '')
      into v_title, v_subject, v_year
      from tool_runs r
     where r.id = p_resource_id
       and r.user_id = v_uid
       and r.tool_slug not in ('slideshow', 'comprehension-generator', 'worksheet-generator')
       and (not p_consent or r.tool_slug = any (resource_link_slugs()));
  else
    select coalesce(nullif(r.title, ''), nullif(r.input ->> 'topic', '')),
           coalesce(nullif(r.input ->> 'subject', ''),
                    case when p_kind = 'comprehension' then 'Reading' end),
           nullif(r.input ->> 'yearGroup', '')
      into v_title, v_subject, v_year
      from tool_runs r
     where r.id = p_resource_id
       and r.user_id = v_uid
       and r.tool_slug = case p_kind
                           when 'comprehension' then 'comprehension-generator'
                           else 'worksheet-generator'
                         end;
  end if;

  if not found or v_title is null then
    raise exception 'resource not found';
  end if;

  select nullif(country, '') into v_region from profiles where id = v_uid;

  select * into v_existing from showcase_items
   where (p_kind = 'slides' and presentation_id = p_resource_id)
      or (p_kind <> 'slides' and tool_run_id = p_resource_id);

  if v_existing.id is null then
    v_status := case when p_consent then 'pending' else 'declined' end;
    insert into showcase_items (
      user_id, kind, presentation_id, tool_run_id, slug,
      title, subject, year_label, region, consent, status
    ) values (
      v_uid, p_kind,
      case when p_kind = 'slides' then p_resource_id end,
      case when p_kind <> 'slides' then p_resource_id end,
      trim(both '-' from left(regexp_replace(lower(v_title), '[^a-z0-9]+', '-', 'g'), 60))
        || '-' || left(replace(gen_random_uuid()::text, '-', ''), 6),
      left(v_title, 140), v_subject, v_year, v_region, p_consent, v_status
    );
    return v_status;
  end if;

  -- A changed mind. Withdrawing always works, from any state. Saying yes again
  -- re-queues it, unless an admin has already turned it down.
  if not p_consent then
    v_status := case when v_existing.status in ('pending', 'approved') then 'withdrawn'
                     else v_existing.status end;
  else
    v_status := case when v_existing.status in ('declined', 'withdrawn') then 'pending'
                     else v_existing.status end;
  end if;

  update showcase_items
     set consent = p_consent,
         status = v_status,
         title = left(v_title, 140),
         subject = v_subject,
         year_label = v_year,
         region = v_region,
         updated_at = now()
   where id = v_existing.id;

  return v_status;
end;
$$;
revoke execute on function public.set_showcase_consent(text, uuid, boolean) from public, anon;
grant execute on function public.set_showcase_consent(text, uuid, boolean) to authenticated;


-- ── 3. Admin: the review queue, with the tool ───────────────────────────────
drop function if exists public.admin_list_showcase(text);
create function public.admin_list_showcase(p_status text default 'pending')
returns table (
  id              uuid,
  kind            text,
  tool_slug       text,
  slug            text,
  title           text,
  subject         text,
  year_label      text,
  region          text,
  teacher_name    text,
  teacher_email   text,
  status          text,
  "position"      integer,
  presentation_id uuid,
  tool_run_id     uuid,
  first_slide     jsonb,
  excerpt         text,
  created_at      timestamptz,
  reviewed_at     timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform admin_require_section('see_content');
  return query
  select s.id, s.kind,
         coalesce(r.tool_slug, case when s.kind = 'slides' then 'slideshow' end),
         s.slug, s.title, s.subject, s.year_label, s.region,
         nullif(trim(concat_ws(' ', pr.first_name, pr.surname)), ''),
         u.email::text,
         s.status, s.position, s.presentation_id, s.tool_run_id,
         p.slides -> 0,
         left(r.output, 600),
         s.created_at, s.reviewed_at
    from showcase_items s
    left join profiles pr on pr.id = s.user_id
    left join auth.users u on u.id = s.user_id
    left join presentations p on p.id = s.presentation_id
    left join tool_runs r on r.id = s.tool_run_id
   where s.status = coalesce(p_status, s.status)
     and s.status <> 'declined'
   order by s.position nulls last, s.created_at desc
   limit 200;
end;
$$;
revoke execute on function public.admin_list_showcase(text) from public, anon;
grant execute on function public.admin_list_showcase(text) to authenticated;


-- ── 4. Public: what the landing page and /made/<slug> may read ──────────────
-- Definer functions returning named columns, never a policy. A resource is
-- shown only while its tool is still on the allowlist.
drop function if exists public.public_showcase(integer);
create function public.public_showcase(p_limit integer default 6)
returns table (
  slug         text,
  kind         text,
  tool_slug    text,
  title        text,
  subject      text,
  year_label   text,
  region       text,
  teacher_name text,
  first_slide  jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  select s.slug, s.kind,
         coalesce(r.tool_slug, case when s.kind = 'slides' then 'slideshow' end),
         s.title, s.subject, s.year_label, s.region,
         nullif(trim(concat_ws(' ', pr.first_name, pr.surname)), ''),
         p.slides -> 0
    from showcase_items s
    join profiles pr on pr.id = s.user_id
    left join presentations p on p.id = s.presentation_id
    left join tool_runs r on r.id = s.tool_run_id
   where s.status = 'approved'
     and s.consent
     and pr.suspended_at is null
     and pr.deletion_scheduled_for is null
     and (s.kind <> 'resource' or r.tool_slug = any (resource_link_slugs()))
   order by s.position nulls last, s.reviewed_at desc
   limit least(greatest(coalesce(p_limit, 6), 1), 24);
$$;
revoke execute on function public.public_showcase(integer) from public;
grant execute on function public.public_showcase(integer) to anon, authenticated;


-- Of the run's input, only what a quiz needs to draw its heading (topic,
-- subject, year, mixed, time limit), as resource_link_row() does. Anything else
-- a form stored stays private.
drop function if exists public.public_showcase_item(text);
create function public.public_showcase_item(p_slug text)
returns table (
  slug         text,
  kind         text,
  tool_slug    text,
  title        text,
  subject      text,
  year_label   text,
  region       text,
  teacher_name text,
  slides       jsonb,
  output       text,
  input        jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  select s.slug, s.kind,
         coalesce(r.tool_slug, case when s.kind = 'slides' then 'slideshow' end),
         s.title, s.subject, s.year_label, s.region,
         nullif(trim(concat_ws(' ', pr.first_name, pr.surname)), ''),
         p.slides,
         r.output,
         jsonb_strip_nulls(jsonb_build_object(
           'topic',     r.input -> 'topic',
           'subject',   r.input -> 'subject',
           'yearGroup', r.input -> 'yearGroup',
           'mixed',     r.input -> 'mixed',
           'timeLimit', r.input -> 'timeLimit'
         ))
    from showcase_items s
    join profiles pr on pr.id = s.user_id
    left join presentations p on p.id = s.presentation_id
    left join tool_runs r on r.id = s.tool_run_id
   where s.slug = p_slug
     and s.status = 'approved'
     and s.consent
     and pr.suspended_at is null
     and pr.deletion_scheduled_for is null
     and (s.kind <> 'resource' or r.tool_slug = any (resource_link_slugs()))
   limit 1;
$$;
revoke execute on function public.public_showcase_item(text) from public;
grant execute on function public.public_showcase_item(text) to anon, authenticated;


-- ── Verify after pushing ────────────────────────────────────────────────────
-- select * from public_showcase(6);                  -- rows now carry tool_slug
-- select * from public_showcase_item('no-such-slug'); -- empty, no error
