-- Prepared, NOT applied. Additive only. Apply in Supabase SQL Editor.
-- Postcard checkout collected the buyer's email and region/state but
-- postcard_orders had nowhere to store them, so paid orders arrived
-- without a contact address and notifications were impossible.
-- Code is resilient before this runs: inserts/reads fall back to the
-- old column set and the buyer email is taken from the Stripe session
-- for notifications. After applying, new orders persist both fields.

alter table public.postcard_orders
  add column if not exists "buyerEmail" text,
  add column if not exists "stateProvince" text,
  add column if not exists "confirmationEmailSentAt" timestamptz;

create index if not exists postcard_orders_buyer_email_idx
  on public.postcard_orders ("buyerEmail");
