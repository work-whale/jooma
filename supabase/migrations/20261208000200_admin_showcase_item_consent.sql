-- admin_showcase_item() let an admin read an entry the teacher had taken
-- their consent back on. withdrawn and declined both mean "no", so the
-- preview drawer must treat them the same as a row that was never offered:
-- not there. Pending, approved and rejected are all still previewable, since
-- those are states consent is still live for (rejected is the admin's own
-- call, not the teacher withdrawing).
--
-- Same body as 20261208000100_admin_showcase_item.sql, with one line added to
-- the where clause. Grants are unchanged.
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
   where s.id = p_id
     and s.status in ('pending', 'approved', 'rejected');
end;
$$;


-- ── Verify after pushing ────────────────────────────────────────────────────
-- select * from admin_showcase_item('<a withdrawn entry''s id>'); -- empty, no error, signed in as an admin
