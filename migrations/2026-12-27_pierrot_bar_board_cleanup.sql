-- Pierrot's Bar — board cleanup and light rate-limit backstops.
--
-- Version: 20261227000001
-- Date: 2026-12-27 (strictly above 20261226000002)
-- Status: additive / idempotent. Replaces two trigger functions with new
-- names and bar_cleanup() with the same signature.
--
-- Adds expired bar_board_posts deletion to the scheduled bar_cleanup() RPC,
-- without touching active notices/news. Adds database backstops for board
-- publication and report spam, matching the existing message/poke guards.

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
  v_board integer := 0;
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

  if to_regclass('public.bar_board_posts') is not null then
    delete from public.bar_board_posts
     where expires_at < now();
    get diagnostics v_board = row_count;
  end if;

  update public.bar_piero_state
     set last_cleanup_at = now()
   where id = 1;

  return jsonb_build_object(
    'releasedSeats', v_released,
    'deletedMessages', v_messages,
    'deletedPokes', v_pokes,
    'deletedBoardPosts', v_board,
    'occupiedSeats', v_occupied,
    'emptied', v_emptied
  );
end;
$$;

create or replace function public.bar_enforce_board_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(
    hashtext('bar_board:' || coalesce(new.user_id::text, 'anon'))
  );

  if (
    select count(*)
      from public.bar_board_posts
     where user_id is not distinct from new.user_id
       and created_at > now() - interval '10 minutes'
  ) >= 5 then
    raise exception 'rate_limited';
  end if;

  return new;
end;
$$;

do $$
begin
  if to_regclass('public.bar_board_posts') is not null then
    execute 'drop trigger if exists bar_board_posts_enforce_limits on public.bar_board_posts';
    execute 'create trigger bar_board_posts_enforce_limits
      before insert on public.bar_board_posts
      for each row execute function public.bar_enforce_board_limits()';
  end if;
end;
$$;

create or replace function public.bar_enforce_report_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(
    hashtext('bar_report:' || coalesce(new.reporter_id::text, 'anon'))
  );

  if (
    select count(*)
      from public.bar_reports
     where reporter_id is not distinct from new.reporter_id
       and created_at > now() - interval '10 minutes'
  ) >= 5 then
    raise exception 'rate_limited';
  end if;

  return new;
end;
$$;

do $$
begin
  if to_regclass('public.bar_reports') is not null then
    execute 'drop trigger if exists bar_reports_enforce_limits on public.bar_reports';
    execute 'create trigger bar_reports_enforce_limits
      before insert on public.bar_reports
      for each row execute function public.bar_enforce_report_limits()';
  end if;
end;
$$;

create index if not exists bar_reports_reporter_created_idx
  on public.bar_reports (reporter_id, created_at desc);

revoke all on function public.bar_cleanup() from public, anon, authenticated;
revoke all on function public.bar_enforce_board_limits() from public, anon, authenticated;
revoke all on function public.bar_enforce_report_limits() from public, anon, authenticated;

grant execute on function public.bar_cleanup() to service_role;
grant execute on function public.bar_enforce_board_limits() to service_role;
grant execute on function public.bar_enforce_report_limits() to service_role;

commit;
