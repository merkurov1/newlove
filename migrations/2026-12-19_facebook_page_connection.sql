-- Migration: Facebook Page OAuth connection for Flow crosspost
-- Date: 2026-12-19
--
-- STATUS: PREPARED ONLY. Additive only. Does not rewrite existing rows, drop
-- the UNIQUE(provider) constraint, create a parallel connection table, or
-- change the token encryption columns.
--
-- Version note: 2026-12-18 is already allocated to
-- 2026-12-18_pierrot_dev_queue_fifo_alignment.sql. Per migrations/README.md a
-- new migration must move strictly above the current repository maximum, so
-- this file uses 2026-12-19 rather than sharing (and therefore reusing) the
-- 20261218000000 version. The current provider list also includes 'youtube'
-- from 2026-12-13_youtube_shared_channel.sql, so this migration preserves it.
--
-- The existing analytics_connections row (provider = 'facebook') stores the
-- selected Facebook Page ID, a non-secret Page label/link in external_meta,
-- and the Page Access Token only in the existing AES-256-GCM columns
-- (token_ciphertext/token_iv/token_tag/token_key_version). RLS and the
-- service-role-only grants from 2026-11-30_website_analytics.sql remain in
-- force. No anon/authenticated access is added.
--
-- Rollback: restoring the previous provider list requires deleting the
-- facebook row first; this migration deliberately does not delete credentials.

DO $$
BEGIN
  ALTER TABLE public.analytics_connections
    DROP CONSTRAINT IF EXISTS analytics_connections_provider_check;
  ALTER TABLE public.analytics_connections
    ADD CONSTRAINT analytics_connections_provider_check
    CHECK (
      provider IN (
        'google_analytics',
        'search_console',
        'umami',
        'bluesky',
        'youtube',
        'facebook'
      )
    );
END $$;

COMMENT ON COLUMN public.analytics_connections.external_id IS
  'GA4 numeric property id, Search Console site URL, Umami website id, shared YouTube channel id, or the selected Facebook Page ID.';

COMMENT ON COLUMN public.analytics_connections.external_meta IS
  'Provider provenance. For YouTube: channel_title, uploads_playlist_id, project_slugs (pierrot + unframed), API names and last_checked_at. For Facebook: page_id, page_name, page_link, page_tasks, granted permissions and last_checked_at. Never contains tokens.';
