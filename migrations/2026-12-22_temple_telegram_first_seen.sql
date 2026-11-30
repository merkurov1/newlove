-- Temple audience: exact first-seen timestamp for new Telegram profiles.
--
-- Additive only. Existing temple_users rows keep first_seen_at = NULL because
-- their real first launch is unknown. We deliberately do not backfill from
-- last_seen_at, temple_log or any other row: those are not first-seen evidence.
--
-- From this migration forward, every INSERT through /api/temple/auth gets an
-- exact first_seen_at from the trigger. The existing upsert updates only the
-- columns it sends, so a returning profile keeps its original timestamp.
--
-- Privacy: temple_users stays service-role only. No client policy or grant is
-- added, and the trigger function is not executable by anon/authenticated.

begin;

create or replace function public.set_temple_user_first_seen()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.first_seen_at is null then
    new.first_seen_at := now();
  end if;

  return new;
end;
$$;

comment on function public.set_temple_user_first_seen() is
  'Sets temple_users.first_seen_at on the first observed Mini App insert. Never rewrites an existing value and is not client-executable.';

do $$
begin
  if to_regclass('public.temple_users') is not null then
    execute 'alter table public.temple_users add column if not exists first_seen_at timestamptz';

    execute $comment$
      comment on column public.temple_users.first_seen_at is
        'First verified Mini App authentication observed after 2026-12-22. NULL for historical rows; never backfilled.'
    $comment$;

    execute 'drop trigger if exists temple_users_set_first_seen on public.temple_users';
    execute $trigger$
      create trigger temple_users_set_first_seen
      before insert on public.temple_users
      for each row execute function public.set_temple_user_first_seen()
    $trigger$;

    execute 'alter table public.temple_users enable row level security';
    execute 'revoke all on table public.temple_users from public, anon, authenticated';
    execute 'grant select, insert, update on table public.temple_users to service_role';
  end if;
end
$$;

revoke all on function public.set_temple_user_first_seen() from public;
revoke all on function public.set_temple_user_first_seen() from anon, authenticated;
grant execute on function public.set_temple_user_first_seen() to service_role;

commit;
