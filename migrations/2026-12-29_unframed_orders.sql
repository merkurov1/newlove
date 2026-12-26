-- Prepared, NOT applied. Additive only.
-- UNFRAMED purchase registry: one row per paid Stripe Checkout session for
-- the reader ($4.99 access), with the buyer's email from Stripe.
--
-- Why: access used to exist only as a 365-day cookie. A buyer who lost the
-- cookie (new device/browser) had no way back in and no record existed to
-- check. This table is what "already bought it?" email recovery reads
-- (app/api/unframed/restore). Writers: the Stripe webhook
-- (app/api/stripe/webhook) and, as a fallback, /api/unframed/verify; both
-- upsert on stripe_session_id and tolerate this table not existing yet.
--
-- Writes/reads happen only through service-role API routes; RLS stays
-- enabled with no public policies, so anon/authenticated clients cannot
-- read buyer emails or write orders.
--
-- Apply note: allocate the production schema_migrations version above the
-- current maximum per migrations/README.md when applying.

create table if not exists public.unframed_orders (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  stripe_session_id text not null unique,
  stripe_payment_intent_id text,
  amount_total integer,
  currency text,
  status text not null default 'paid'
    check (status in ('paid', 'refunded')),
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  pierrot_attribution text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.unframed_orders enable row level security;

create index if not exists unframed_orders_email_idx
  on public.unframed_orders (email);

create index if not exists unframed_orders_created_at_idx
  on public.unframed_orders (created_at desc);
