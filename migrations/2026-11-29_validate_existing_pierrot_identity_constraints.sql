-- Migration: Validate existing Pierrot identity constraints
-- Date: 2026-11-29
-- Production version: 20261129104454
--
-- Repository copy of the production-only migration
-- `20261129104454_validate_existing_pierrot_identity_constraints`.
--
-- The 2026-11-12 identity attribution migration created these checks as
-- NOT VALID so it could be applied without a long blocking validation scan.
-- This migration validates the existing rows against the same predicates.
-- It is intentionally non-destructive: no rows are changed, no constraint is
-- removed or recreated, and no table, policy or grant is touched.
--
-- The production history row already exists. This file is the source record;
-- do not apply it a second time as a new migration version.

begin;

alter table public.pierrot_conversations
  validate constraint pierrot_conversations_identity_type_check;

alter table public.pierrot_conversations
  validate constraint pierrot_conversations_visitor_id_check;

alter table public.pierrot_conversations
  validate constraint pierrot_conversations_identity_source_check;

alter table public.pierrot_conversations
  validate constraint pierrot_conversations_identity_consistency_check;

commit;
