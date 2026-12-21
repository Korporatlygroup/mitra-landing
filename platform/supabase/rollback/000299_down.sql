-- ROLLBACK for 20260701000299_public_opportunity_projection.sql. NOT a migration (kept outside supabase/migrations).
-- The migration only adds four functions and touches no table or data, so rollback is dropping them.
begin;
drop function if exists public.public_programme_funding(text[]);
drop function if exists public.public_get_opportunity(text, text);
drop function if exists public.public_list_opportunities(text, integer);
drop function if exists private.public_opportunity_rows();
commit;
