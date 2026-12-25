-- Prepared, NOT applied. Additive only; no RLS or rights changes.
-- Supports project archives that filter items by
-- metadata.project / metadata.format before count/order/range
-- (e.g. Heart & Angel Strips: heart-and-angel + strip).
create index if not exists items_metadata_project_format_idx
  on public.items ((metadata ->> 'project'), (metadata ->> 'format'))
  where status = 'published' and visibility = 'public';
