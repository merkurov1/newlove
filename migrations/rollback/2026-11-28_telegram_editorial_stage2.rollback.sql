-- Rollback for migrations/2026-11-28_telegram_editorial_stage2.sql
--
-- Prepared and reviewed but never executed automatically. Dropping the additive
-- Stage 2 tables does not affect items, distributions, temple_*, vigil_* or any
-- Flow / Temple delivery path. The Stage 1 channel registry is left untouched.

begin;

drop table if exists public.telegram_editorial_journal;
drop table if exists public.telegram_editorial_drafts;
drop table if exists public.telegram_editorial_manual_covered;
drop table if exists public.telegram_editorial_settings;
drop table if exists public.telegram_editorial_events;

commit;
