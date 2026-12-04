-- Save a colleague's share into the recipient's library, slides included.
--
-- THE BUG. A slideshow tool_runs row holds only "Generated a N-slide deck." and
-- input.presentationId, a pointer at the SENDER's presentations row, which is
-- owner-only. The client copied that row for the recipient with the pointer
-- still aimed at the sender's deck, so the recipient could never open it.
--
-- THE FIX. Same approach as save_resource_link_copy (share by link): a definer
-- function clones the sender's deck into a new presentations row owned by the
-- recipient and points the new run at it. Every other tool is copied exactly as
-- the client did before (tool_slug, title, input, output), so there is one path
-- for all tools and the non-deck behaviour is unchanged.
--
-- IDEMPOTENT. The share row is locked, and if it already points at a saved run
-- that still exists, that run is returned. Calling twice makes one copy.
--
-- Pictures in a deck are the same Storage objects. storage_paths_in_use()
-- already counts any presentation that references them, so the sender deleting
-- their deck cannot pull them out of the copy.

create or replace function public.save_shared_copy(p_share_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_share   shares%rowtype;
  v_deck    presentations%rowtype;
  v_pres_id uuid;
  v_run_id  uuid;
  v_input   jsonb;
  v_raw_id  text;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  -- Locked so two taps (or two tabs) cannot both make a copy. Not found and not
  -- yours read the same, so the caller learns nothing about other people's rows.
  select * into v_share
    from shares
   where id = p_share_id and recipient_id = v_uid
     for update;
  if not found then
    raise exception 'share not found' using errcode = 'P0002';
  end if;

  -- Already saved: hand back the copy that exists.
  if v_share.saved_run_id is not null then
    select id into v_run_id from tool_runs
     where id = v_share.saved_run_id and user_id = v_uid;
    if v_run_id is not null then
      return v_run_id;
    end if;
    -- The saved copy was deleted from the library. Fall through and make a
    -- fresh one, as the client always did.
  end if;

  v_input := coalesce(v_share.input, '{}'::jsonb);

  if v_share.tool_slug = 'slideshow' then
    v_raw_id := v_input ->> 'presentationId';
    -- CASE, not AND: Postgres does not promise to test the shape before the
    -- cast, and a bad id would otherwise fail with a cast error.
    select * into v_deck
      from presentations
     where id = case
                  when v_raw_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
                  then v_raw_id::uuid
                end
       and user_id = v_share.sender_id;
    if not found then
      raise exception 'shared deck is no longer available' using errcode = 'P0002';
    end if;

    insert into presentations (user_id, title, slides, generation_params)
      values (v_uid, v_deck.title, v_deck.slides, v_deck.generation_params)
      returning id into v_pres_id;

    v_input := v_input || jsonb_build_object('presentationId', v_pres_id);
  end if;

  insert into tool_runs (user_id, tool_slug, title, input, output)
    values (v_uid, v_share.tool_slug, v_share.title, v_input, v_share.output)
    returning id into v_run_id;

  update shares
     set saved_at = now(), saved_run_id = v_run_id
   where id = v_share.id;

  return v_run_id;
end;
$$;

revoke execute on function public.save_shared_copy(uuid) from public, anon;
grant execute on function public.save_shared_copy(uuid) to authenticated;
