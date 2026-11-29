-- Database-editable Daily Summary template.
--
-- Additive only. It does not alter items, distributions, temple_*, vigil_*,
-- drafts, journal or any delivery table. It adds one versioned template table,
-- seeds the version that reproduces the current issue format, and exposes an
-- activation helper for the owner/service role.
--
-- RLS is enabled and no policy is created. No privilege is granted to public,
-- anon or authenticated. service_role is the only reader/writer. The template
-- stores presentation strings and block order only; it must not contain
-- secrets, source data, numbers or URLs.
--
-- Owner workflow (Supabase SQL editor or service_role):
--   1. insert a new version with is_active = false;
--   2. review the config JSON;
--   3. select public.telegram_editorial_activate_template('daily_summary', <version>);
-- The next draft composition reads the active row. No deploy is required.
--
-- Rollback: migrations/rollback/2026-11-29_telegram_editorial_templates.rollback.sql

begin;

create table if not exists public.telegram_editorial_templates (
  id uuid primary key default gen_random_uuid(),
  format text not null
    check (format in (
      'daily_summary', 'project_update', 'flow_selection',
      'temple_report', 'personal_activity', 'pierrot_note'
    )),
  version integer not null check (version > 0),
  config jsonb not null check (jsonb_typeof(config) = 'object'),
  is_active boolean not null default false,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  activated_at timestamptz,
  unique (format, version)
);

-- At most one active version per format. This is what makes "the active
-- template" unambiguous for every generation run.
create unique index if not exists telegram_editorial_templates_active_format_idx
  on public.telegram_editorial_templates (format)
  where is_active;

comment on table public.telegram_editorial_templates is
  'Versioned, owner-editable presentation templates for editorial issue formats. Presentation only: no secrets, source facts, numbers or URLs.';

comment on column public.telegram_editorial_templates.config is
  'Validated by lib/telegram/ecosystem/editorial/dailySummaryTemplate.ts. Invalid JSON falls back to the built-in template instead of blocking an issue.';

-- The seeded version reproduces the pre-template Daily Summary byte for byte.
insert into public.telegram_editorial_templates (format, version, config, is_active, activated_at, note)
values (
  'daily_summary',
  1,
  '{
    "schemaVersion": 1,
    "format": "daily_summary",
    "fallbackTitles": {
      "flow": "Новое в Flow",
      "journal": "Новый выпуск Journal",
      "temple": "Неделя в Храме",
      "owner": "Заметка о проекте"
    },
    "blocks": [
      {
        "type": "headline",
        "enabled": true,
        "level": 1,
        "linkFlowHeadline": true
      },
      {
        "type": "context",
        "enabled": true,
        "prefix": "Контекст: "
      },
      {
        "type": "flow",
        "enabled": true,
        "heading": "Flow",
        "headingLevel": 2,
        "maxItems": 3,
        "maxItemsWhenHeadlineLinked": 2,
        "defaultType": "материал",
        "titleTemplate": "«{title}»"
      },
      {
        "type": "temple",
        "enabled": true,
        "heading": "Сегодня в Храме",
        "headingLevel": 2,
        "paragraphPrefix": "За сегодня: ",
        "factSeparator": ", ",
        "sentenceEnd": "."
      },
      {
        "type": "projects",
        "enabled": true,
        "heading": "Проекты",
        "headingLevel": 2,
        "maxItems": 2,
        "summaryPrefix": ": ",
        "sentenceEnd": "."
      },
      {
        "type": "observation",
        "enabled": true,
        "prefix": "Наблюдение: ",
        "multipleFacts": "это не рейтинг и не отчёт о качестве, а срез того, что произошло в разных частях экосистемы за один период.",
        "singleFact": "одного события достаточно, чтобы отметить день, но не достаточно, чтобы делать вывод о динамике."
      },
      {
        "type": "sources",
        "enabled": true,
        "prefix": "Источники: ",
        "listSeparator": ", ",
        "sourcesSuffix": ".",
        "periodPrefix": " Период: ",
        "periodSeparator": " — ",
        "timezoneSuffix": " UTC."
      }
    ]
  }'::jsonb,
  true,
  now(),
  'Built-in default; reproduces the current Daily Summary format.'
)
on conflict (format, version) do nothing;

-- Atomic activation. security invoker keeps the same RLS/grant rules as direct
-- SQL: only service_role can execute it. The function does not validate the
-- JSON itself; the server loader validates on every read and falls back safely.
create or replace function public.telegram_editorial_activate_template(
  p_format text,
  p_version integer
)
returns public.telegram_editorial_templates
language plpgsql
security invoker
set search_path = public
as $$
declare
  activated public.telegram_editorial_templates;
begin
  if not exists (
    select 1
    from public.telegram_editorial_templates
    where format = p_format and version = p_version
  ) then
    raise exception 'Template % version % does not exist', p_format, p_version
      using errcode = 'P0002';
  end if;

  update public.telegram_editorial_templates
  set is_active = false,
      updated_at = now()
  where format = p_format
    and is_active;

  update public.telegram_editorial_templates
  set is_active = true,
      activated_at = now(),
      updated_at = now()
  where format = p_format
    and version = p_version
  returning * into activated;

  return activated;
end;
$$;

alter table public.telegram_editorial_templates enable row level security;

revoke all on table public.telegram_editorial_templates from public, anon, authenticated;
grant all on table public.telegram_editorial_templates to service_role;

revoke all on function public.telegram_editorial_activate_template(text, integer)
  from public, anon, authenticated;
grant execute on function public.telegram_editorial_activate_template(text, integer)
  to service_role;

commit;
