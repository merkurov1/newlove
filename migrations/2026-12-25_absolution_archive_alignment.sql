-- Align the applied private Absolution archive with the persistent collection
-- requirements: issue language, certificate design version, Telegram owner id
-- and the active identity-link id.
--
-- The canonical table is public.temple_absolution_records, created by the
-- already-applied 2026-12-24_absolution_private_records migration. This is an
-- additive extension; no existing record is rewritten or deleted.

begin;

alter table public.temple_absolution_records
  add column if not exists telegram_user_id text,
  add column if not exists identity_link_id uuid,
  add column if not exists language text not null default 'en',
  add column if not exists design_version text not null default 'absolution-v1';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'temple_absolution_records_telegram_format'
  ) then
    alter table public.temple_absolution_records
      add constraint temple_absolution_records_telegram_format
      check (telegram_user_id is null or telegram_user_id ~ '^[0-9]+$');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'temple_absolution_records_language_format'
  ) then
    alter table public.temple_absolution_records
      add constraint temple_absolution_records_language_format
      check (language ~ '^[a-z]{2}$');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'temple_absolution_records_design_version_format'
  ) then
    alter table public.temple_absolution_records
      add constraint temple_absolution_records_design_version_format
      check (design_version ~ '^[a-zA-Z0-9._-]{1,32}$');
  end if;
end
$$;

create index if not exists temple_absolution_records_telegram_issued_idx
  on public.temple_absolution_records (telegram_user_id, issued_at desc)
  where telegram_user_id is not null;

create index if not exists temple_absolution_records_link_issued_idx
  on public.temple_absolution_records (identity_link_id, issued_at desc)
  where identity_link_id is not null;

comment on column public.temple_absolution_records.telegram_user_id is
  'Verified Telegram numeric id when the certificate owner also has a Telegram identity. Never supplied by a request body.';
comment on column public.temple_absolution_records.identity_link_id is
  'Active explicit Telegram/Supabase link id at issuance, when one existed. No FK because the linking table is environment-specific.';
comment on column public.temple_absolution_records.language is
  'Temple language at issuance. Historical certificates render from this value.';
comment on column public.temple_absolution_records.design_version is
  'Certificate renderer version at issuance. A redesign must add a new value, not rewrite old rows.';

commit;
