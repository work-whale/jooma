-- One "Made with Jooma" showcase entry, read in full, for the admin preview
-- drawer. admin_list_showcase() already gives the review queue its cards
-- (first_slide, a 600 character excerpt); the drawer needs the whole thing
-- when an admin opens one entry, so this is the same join as that function
-- and public_showcase_item(), minus their trimming and their approved-only
-- filter, since an admin previews pending and rejected entries too.
--
-- Verified by scripts/verify-showcase-item.mjs.

create or replace function public.admin_showcase_item(p_id uuid)
returns table (
  kind       text,
  tool_slug  text,
  title      text,
  input      jsonb,
  output     text,
  slides     jsonb
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform admin_require_section('see_content');
  return query
  select s.kind,
         coalesce(r.tool_slug, case when s.kind = 'slides' then 'slideshow' end),
         s.title,
         r.input,
         r.output,
         p.slides
    from showcase_items s
    left join tool_runs r on r.id = s.tool_run_id
    left join presentations p on p.id = s.presentation_id
   where s.id = p_id;
end;
$$;
revoke execute on function public.admin_showcase_item(uuid) from public, anon;
grant execute on function public.admin_showcase_item(uuid) to authenticated;


-- ── Verify after pushing ────────────────────────────────────────────────────
-- select * from admin_showcase_item('00000000-0000-0000-0000-000000000000'); -- empty, no error, signed in as an admin
