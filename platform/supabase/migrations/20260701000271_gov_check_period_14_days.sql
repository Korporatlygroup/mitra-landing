-- A published programme stays "checked" for 14 days, matching the fortnightly editorial cycle (was 72 hours).
-- Applies to hand-entered sources, now and in future. Sources fetched by a monitor keep whatever they were given.
alter table public.gov_sources alter column freshness_hours set default 336;
update public.gov_sources set freshness_hours = 336, version = version + 1 where source_type = 'manual' and freshness_hours = 72;
