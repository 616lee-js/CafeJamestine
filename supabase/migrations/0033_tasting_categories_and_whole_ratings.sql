-- December 2026 redesign: the tasting categories the Feedback screens use, overall enjoyment as a
-- whole number, and the active café session's date for the public menu.

-- ---------------------------------------------------------------------------------------------
-- Tasting categories. Clarity and Complexity retire: their rows stay, and so does every
-- tasting_entries row pointing at them, so past sessions keep their history. Retired categories
-- are simply not offered or summarised any more.
-- ---------------------------------------------------------------------------------------------
alter table public.tasting_categories
  add column retired boolean not null default false;

update public.tasting_categories set retired = true where slug in ('clarity', 'complexity');

update public.tasting_categories as t
set display = v.display, sort_order = v.sort_order
from (values
  ('aroma',      'Aroma',      1),
  ('sweetness',  'Sweetness',  2),
  ('flavor',     'Flavor',     3),
  ('body',       'Mouthfeel',  4),
  ('acidity',    'Acidity',    5),
  ('balance',    'Balance',    6),
  ('aftertaste', 'Aftertaste', 7)
) as v (slug, display, sort_order)
where t.slug = v.slug;

-- ---------------------------------------------------------------------------------------------
-- Overall enjoyment: whole numbers 0–10. Existing halves round half up (6.5 -> 7).
-- The old 1–10 check on tastings has to go first, or 0 would still be refused.
-- ---------------------------------------------------------------------------------------------
alter table public.tastings drop constraint if exists tastings_overall_override_check;
alter table public.tastings
  alter column overall_rating type smallint using round(overall_rating)::smallint;
alter table public.tastings
  add constraint tastings_overall_rating_check check (overall_rating between 0 and 10);

alter table public.coffees
  alter column rating_override type smallint using round(rating_override)::smallint;
alter table public.coffees
  add constraint coffees_rating_override_check check (rating_override between 0 and 10);

-- ---------------------------------------------------------------------------------------------
-- Public capability: the date of the café session that is taking orders, or null. Same shape
-- and grants as ordering_open(): it returns a date and nothing else.
-- ---------------------------------------------------------------------------------------------
create function public.active_cafe_session_date()
  returns date
  language sql
  stable
  security definer
  set search_path = public
as $$
  select coalesce(started_at, scheduled_at)::date
  from public.home_cafe_sessions
  where status = 'active';
$$;

revoke execute on function public.active_cafe_session_date() from public;
grant execute on function public.active_cafe_session_date() to anon, authenticated;

notify pgrst, 'reload schema';
