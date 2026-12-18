-- Supports the public profile Flow query without scanning recent global items.
-- The predicate matches the route's public/published visibility contract.
CREATE INDEX IF NOT EXISTS items_public_flow_author_published_idx
  ON public.items ((metadata->'flow'->>'author_id'), published_at DESC)
  WHERE status = 'published' AND visibility = 'public';
