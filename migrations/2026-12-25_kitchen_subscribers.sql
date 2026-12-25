-- Prepared, NOT applied. Additive only.
-- Dedicated lead table for Merkurov's Kitchen (/kitchen landing).
-- The subscriber's language is stored with the lead: the project launches
-- multilingual (ru/en/fr/de/it/ar/tr) and mailings go out per language.
-- Writes happen only through the service-role API route
-- (app/api/kitchen/subscribe); RLS stays enabled with no public policies,
-- so anon/authenticated clients cannot read or write leads.

create table if not exists public.kitchen_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  language text not null check (language in ('ru', 'en', 'fr', 'de', 'it', 'ar', 'tr')),
  interests text[] not null default '{}',
  source text,
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'unsubscribed')),
  confirmation_token text,
  confirmed_at timestamptz,
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.kitchen_subscribers enable row level security;

create index if not exists kitchen_subscribers_language_status_idx
  on public.kitchen_subscribers (language, status);

create index if not exists kitchen_subscribers_created_at_idx
  on public.kitchen_subscribers (created_at desc);
