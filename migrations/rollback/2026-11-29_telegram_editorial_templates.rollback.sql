-- Rollback for migrations/2026-11-29_telegram_editorial_templates.sql
--
-- Prepared and reviewed but never executed automatically. Dropping the
-- template table and activation helper does not affect drafts, events, journal,
-- items, distributions, temple_* or vigil_* tables. The application falls back
-- to its built-in Daily Summary template.

begin;

drop function if exists public.telegram_editorial_activate_template(text, integer);
drop table if exists public.telegram_editorial_templates;

commit;
