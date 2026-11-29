-- Rollback: Facebook Page OAuth connection for Flow crosspost
-- Date: 2026-12-19
--
-- Removes 'facebook' from the analytics_connections provider check while
-- preserving every provider added by earlier migrations, including 'youtube'
-- from 2026-12-13_youtube_shared_channel.sql.
--
-- Existing Facebook connection rows are preserved by this file. PostgreSQL
-- will reject the constraint below while such a row exists, so remove the
-- owner-approved Facebook connection row first. This rollback deliberately
-- does not delete credentials or Flow publication history automatically.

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
        'youtube'
      )
    );
END $$;
