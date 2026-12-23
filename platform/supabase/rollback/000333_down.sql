-- ROLLBACK for 20260701000333_research_provider_type_guard.sql. NOT a migration (kept outside supabase/migrations so it is never applied automatically).
-- Removes the provider-type publication guard. No data is changed by the migration or by this rollback.
begin;
drop trigger if exists opportunity_publication_provider_guard on public.opportunity_research;
drop function if exists private.opportunity_provider_guard();
drop function if exists private.research_provider_allowed(text);
commit;
