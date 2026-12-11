-- Recipes relate to coffees MANY-TO-MANY.
--
-- `recipes.coffee_id` could hold exactly one coffee, which made two ordinary things impossible:
-- reusing one recipe across several coffees, and linking a generalist recipe to any coffee at
-- all (the UI cleared coffee_id whenever is_standard was set, by design of the old flag matrix).
--
-- Linking is now INDEPENDENT of is_standard. is_standard keeps its meaning — "written for no
-- coffee in particular" — but stops forbidding links: a generalist recipe linked to three
-- coffees is a normal, expected state.
--
-- Which recipe a coffee shows FIRST is still recipes.is_favorite; with several links the
-- consumer orders favourites first and lets the admin page through the rest.

create table public.recipe_coffees (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  coffee_id uuid not null references public.coffees (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (recipe_id, coffee_id)
);
select public._setup_user_table('recipe_coffees');
create index idx_recipe_coffees_recipe_id on public.recipe_coffees (recipe_id);
create index idx_recipe_coffees_coffee_id on public.recipe_coffees (coffee_id);

-- Carry every existing single link across before the column goes. (On this database the set is
-- empty — no recipe had a coffee — but the statement is what makes the drop below safe to run
-- anywhere, not just here.)
insert into public.recipe_coffees (user_id, recipe_id, coffee_id)
select user_id, id, coffee_id
  from public.recipes
 where coffee_id is not null
on conflict (recipe_id, coffee_id) do nothing;

-- One source of truth. Nothing in the schema depends on this column: no view, no function, and
-- its only index goes with it.
alter table public.recipes drop column coffee_id;
