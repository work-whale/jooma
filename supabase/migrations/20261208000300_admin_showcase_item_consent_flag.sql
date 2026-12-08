-- admin_showcase_item() also checks the consent flag itself, not only the
-- status. Today the two agree (withdrawn and declined rows have consent off),
-- but consent is the teacher's own answer, so it is the field that must decide
-- whether anyone reads the resource. If a future change ever lets the two
-- drift, the preview drawer still shows nothing the teacher has not agreed to.
--
-- Same body as 20261208000200_admin_showcase_item_consent.sql with one line
-- added to the where clause. Grants are unchanged.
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
     and s.consent
     and s.status in ('pending', 'approved', 'rejected');
end;
$$;
