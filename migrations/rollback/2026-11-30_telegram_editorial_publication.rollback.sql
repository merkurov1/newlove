-- Rollback for migration 2026-11-30_telegram_editorial_publication.sql.
-- Drops only the Stage 3 publication table and its additive draft columns.

begin;

drop table if exists public.telegram_editorial_publications;

alter table public.telegram_editorial_drafts
  drop constraint if exists telegram_editorial_drafts_media_array,
  drop constraint if exists telegram_editorial_drafts_preview_parts_array,
  drop column if exists media,
  drop column if exists preview_hash,
  drop column if exists preview_parts,
  drop column if exists previewed_at,
  drop column if exists published_at;

commit;
