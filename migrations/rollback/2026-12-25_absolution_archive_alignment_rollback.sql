-- Roll back 2026-12-25_absolution_archive_alignment.sql.
--
-- This drops the added language/design version, Telegram owner id and link id
-- columns. It is only safe before those columns are used as a system of record:
-- dropping them loses the stored issuance language and design version.

begin;

drop index if exists public.temple_absolution_records_link_issued_idx;
drop index if exists public.temple_absolution_records_telegram_issued_idx;

alter table public.temple_absolution_records
  drop constraint if exists temple_absolution_records_design_version_format,
  drop constraint if exists temple_absolution_records_language_format,
  drop constraint if exists temple_absolution_records_telegram_format;

alter table public.temple_absolution_records
  drop column if exists design_version,
  drop column if exists language,
  drop column if exists identity_link_id,
  drop column if exists telegram_user_id;

commit;
