-- Pierrot's Bar — make empty-hall cleanup compatible with safe-update guards.
--
-- Version: 20261226000002
-- Date: 2026-12-26 (strictly above the applied 20261226000001)
-- Status: additive / replaces two functions with identical signatures.
--
-- Production rejects DELETE without a WHERE clause (SQLSTATE 21000,
-- "DELETE requires a WHERE clause"). bar_claim_seat() calls bar_cleanup(), so
-- an empty hall made seat acquisition return 500 bar_unavailable. Both deletes
-- now have a semantically equivalent WHERE clause on the NOT NULL primary key.

begin;

create or replace function public.bar_cleanup()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_released integer := 0;
  v_messages integer := 0;
  v_pokes integer := 0;
  v_occupied integer := 0;
  v_emptied boolean := false;
begin
  perform pg_advisory_xact_lock(hashtext('pierrot_bar_hall'));
  update public.bar_seats
     set user_id = null, display_name = null, taken_at = null, last_seen_at = null
   where user_id is not null
     and (last_seen_at is null or last_seen_at < now() - interval '3 minutes');
  get diagnostics v_released = row_count;

  select count(*) into v_occupied
    from public.bar_seats
   where user_id is not null;

  if v_occupied = 0 then
    delete from public.bar_messages
     where id is not null;
    get diagnostics v_messages = row_count;
    delete from public.bar_pokes
     where id is not null;
    get diagnostics v_pokes = row_count;
    update public.bar_piero_state
       set awake = false, thinking = false, thinking_since = null,
           last_silence_at = null, updated_at = now()
     where id = 1;
    v_emptied := true;
  else
    delete from public.bar_messages
     where created_at < now() - interval '3 hours';
    get diagnostics v_messages = row_count;
    delete from public.bar_pokes
     where created_at < now() - interval '5 minutes';
    get diagnostics v_pokes = row_count;
    update public.bar_piero_state
       set awake = true,
           thinking = case
             when thinking_since is not null
              and thinking_since < now() - interval '2 minutes'
             then false else thinking end,
           thinking_since = case
             when thinking_since is not null
              and thinking_since < now() - interval '2 minutes'
             then null else thinking_since end,
           updated_at = now()
     where id = 1;
  end if;

  update public.bar_piero_state
     set last_cleanup_at = now()
   where id = 1;

  return jsonb_build_object(
    'releasedSeats', v_released,
    'deletedMessages', v_messages,
    'deletedPokes', v_pokes,
    'occupiedSeats', v_occupied,
    'emptied', v_emptied
  );
end;
$$;

create or replace function public.bar_release_seat(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_released integer := 0;
  v_remaining integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('pierrot_bar_hall'));
  if p_user is null then
    return jsonb_build_object('released', false, 'remaining', 0);
  end if;

  update public.bar_seats
     set user_id = null, display_name = null, taken_at = null, last_seen_at = null
   where user_id = p_user;
  get diagnostics v_released = row_count;

  select count(*) into v_remaining
    from public.bar_seats
   where user_id is not null;

  if v_remaining = 0 then
    delete from public.bar_messages
     where id is not null;
    delete from public.bar_pokes
     where id is not null;
    update public.bar_piero_state
       set awake = false, thinking = false, thinking_since = null,
           last_silence_at = null, updated_at = now()
     where id = 1;
  end if;

  return jsonb_build_object('released', v_released > 0, 'remaining', v_remaining);
end;
$$;

revoke all on function public.bar_release_seat(uuid) from public, anon, authenticated;
revoke all on function public.bar_cleanup() from public, anon, authenticated;
grant execute on function public.bar_release_seat(uuid) to service_role;
grant execute on function public.bar_cleanup() to service_role;

commit;
