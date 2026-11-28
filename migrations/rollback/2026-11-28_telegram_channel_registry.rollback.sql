-- Rollback for migrations/2026-11-28_telegram_channel_registry.sql
--
-- This file is prepared and reviewed but never executed automatically. Dropping
-- the additive registry does not affect items, distributions, temple_*,
-- vigil_* or any Flow / Temple delivery path.

begin;

drop table if exists public.telegram_channels;

commit;
