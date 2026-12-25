-- Journal newsletter: subscriber quarantine + Resend event log.
-- Prepared 2026-12-25, NOT applied automatically. Apply manually in Supabase.
-- No rows are deleted. The EN spam wave of 2026-11-06..2026-11-20 is
-- quarantined (excluded from recipients), never removed.

alter table public.subscribers
  add column if not exists quarantined_at timestamptz,
  add column if not exists quarantine_reason text;

update public.subscribers
set quarantined_at = now(),
    quarantine_reason = 'en_spam_wave_2026_11'
where quarantined_at is null
  and coalesce(locale, '') ilike 'en%'
  and "isActive" = false
  and "createdAt"::timestamptz >= '2026-11-06T00:00:00Z'
  and "createdAt"::timestamptz < '2026-11-21T00:00:00Z';

create table if not exists public.newsletter_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'resend',
  provider_id text,
  event_type text not null,
  letter_id text,
  campaign text,
  recipient_hash text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists newsletter_events_provider_id_idx
  on public.newsletter_events (provider_id);
create index if not exists newsletter_events_campaign_idx
  on public.newsletter_events (campaign, event_type);
create index if not exists subscribers_quarantined_idx
  on public.subscribers (quarantined_at)
  where quarantined_at is not null;

alter table public.newsletter_events enable row level security;
-- Service-role only: no public policies are created on purpose.
