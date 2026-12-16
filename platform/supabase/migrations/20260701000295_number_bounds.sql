-- WARNING: migration number 20260701000295 must not collide with the opportunities branch (20260701000290-294).
-- Reconcile the numbering with that branch before this branch is merged.
--
-- Paid-up capital and yearly sales get one stored key per bound, like employees and years in operation:
-- "at least" = *_min, "at most" = *_max. Before this, paid_up_capital_min and annual_turnover_max were used for both bounds.

create or replace function private.gov_valid_rule(p_rule jsonb) returns boolean
language sql immutable set search_path = '' as
$$ select jsonb_typeof(p_rule) = 'object'
   and (p_rule ->> 'field') in ('business_size', 'sector', 'state', 'registration', 'employees_min', 'employees_max',
        'years_operating_min', 'years_operating_max', 'paid_up_capital_min', 'paid_up_capital_max', 'annual_turnover_min', 'annual_turnover_max',
        'halal', 'citizenship', 'community', 'age_min', 'age_max', 'note',
        'country_of_incorporation', 'state_of_incorporation', 'incorporated_on', 'online_presence', 'selling_platform', 'chamber', 'target_market', 'interest')
   and (p_rule ->> 'op') in ('eq', 'in', 'gte', 'lte', 'note')
   and char_length(coalesce(p_rule ->> 'quote', '')) between 1 and 600 $$;

-- Rewrite stored article conditions that used the shared key for the other bound. Programme versions are append-only and
-- hashed, so they are not rewritten; the application reads their old keys by the rule's op (src/lib/conditions.ts, normaliseRule).
update public.news_posts p
set conditions = jsonb_set(p.conditions, '{groups}', (
  select jsonb_agg(jsonb_set(g, '{rules}', (
    select jsonb_agg(case
      when r ->> 'field' = 'paid_up_capital_min' and r ->> 'op' = 'lte' then jsonb_set(r, '{field}', '"paid_up_capital_max"')
      when r ->> 'field' = 'annual_turnover_max' and r ->> 'op' = 'gte' then jsonb_set(r, '{field}', '"annual_turnover_min"')
      else r end order by ri)
    from jsonb_array_elements(g -> 'rules') with ordinality as rr(r, ri))) order by gi)
  from jsonb_array_elements(p.conditions -> 'groups') with ordinality as gg(g, gi)))
where p.conditions is not null
  and p.conditions @? '$.groups[*].rules[*] ? ((@.field == "paid_up_capital_min" && @.op == "lte") || (@.field == "annual_turnover_max" && @.op == "gte"))';
