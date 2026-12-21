-- Pierrot's Bar — private Realtime Broadcast for newly persisted messages.
--
-- Version: 20261228000001
-- Date: 2026-12-28 (strictly above 20261227000001)
-- Status: additive / idempotent. Run manually in the Supabase SQL editor.
--
-- Security model:
--   * bar_* tables keep RLS enabled with no public policies and no privileges
--     for anon/authenticated. Only the Next.js API (service role) reads/writes.
--   * Clients may only RECEIVE broadcast notifications on the single private
--     topic 'bar:room'. They cannot publish broadcasts or read rows.
--   * Authorization uses Realtime RLS on realtime.messages and checks that the
--     authenticated user currently holds a fresh, non-banned seat. No user ids,
--     names or message bodies are exposed outside the private channel.
--
-- Operational note: Supabase Realtime private-channel enforcement requires
-- "Allow public access" to be disabled in Realtime settings. If this migration
-- is not applied, /talks keeps working through HTTP state polling.

begin;

create or replace function public.bar_can_receive_broadcasts()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    auth.uid() is not null
    and exists (
      select 1
        from public.bar_seats s
       where s.user_id = auth.uid()
         and s.last_seen_at is not null
         and s.last_seen_at >= now() - interval '3 minutes'
    )
    and not exists (
      select 1
        from public.bar_bans b
       where b.user_id = auth.uid()
         and (b.until is null or b.until > now())
    );
$$;

revoke all on function public.bar_can_receive_broadcasts() from public, anon;
grant execute on function public.bar_can_receive_broadcasts() to authenticated, service_role;

drop policy if exists "bar seated guests can receive broadcasts" on realtime.messages;
create policy "bar seated guests can receive broadcasts"
  on realtime.messages
  for select
  to authenticated
  using (
    (select realtime.topic()) = 'bar:room'
    and realtime.messages.extension = 'broadcast'
    and public.bar_can_receive_broadcasts()
  );

commit;
