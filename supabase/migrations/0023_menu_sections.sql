-- Admin-defined menu sections ("Pour-overs", "Espresso drinks", "Seasonal").
--
-- Sections are presentation grouping, not availability or type: a section may hold coffee and
-- specialty items together, and item_type keeps doing its own job. An item with no section is
-- not an error — it renders in an "Everything else" bucket at the end of the menu, so adding
-- an item never forces a filing decision first.

create table public.menu_sections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  position integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger menu_sections_set_updated_at
  before update on public.menu_sections
  for each row execute function public.set_updated_at();

-- Admin-only, like the other three order-management tables. No anon grant and no anon policy:
-- visitors reach section names only through public_menu() below.
grant select, insert, update, delete on public.menu_sections to authenticated, service_role;
alter table public.menu_sections enable row level security;
create policy menu_sections_admin_all on public.menu_sections
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- SET NULL, not CASCADE: deleting a section must never delete the items filed under it. They
-- fall back to the uncategorized bucket, which is exactly the registry's rule for an optional
-- informational pointer.
alter table public.menu_items
  add column menu_section_id uuid references public.menu_sections (id) on delete set null;

create index idx_menu_items_section on public.menu_items (menu_section_id);

-- ---------------------------------------------------------------------------------------------
-- public_menu() gains the section a visitor needs to see the menu grouped.
-- ---------------------------------------------------------------------------------------------
--
-- Returns the section's NAME and sort position, never its id or user_id — the boundary rule
-- for this function is unchanged: customer-facing columns only, no internal identifiers.
-- A changed RETURNS TABLE cannot go through CREATE OR REPLACE, so this drops and recreates,
-- and must re-grant: dropping a function drops its grants with it.

drop function public.public_menu();

create function public.public_menu()
  returns table (
    id uuid,
    item_type text,
    public_name text,
    public_description text,
    "position" integer,
    section_name text,
    section_position integer
  )
  language sql
  stable
  security definer
  set search_path = public
as $$
  select
    m.id,
    m.item_type,
    m.public_name,
    m.public_description,
    m."position",
    s.name,
    s."position"
  from public.menu_items m
  left join public.menu_sections s on s.id = m.menu_section_id
  where m.is_on_menu
  -- Sectioned items first in the admin's section order; unsectioned items last.
  order by
    (m.menu_section_id is null),
    s."position" nulls last,
    s.name,
    m."position" nulls last,
    m.created_at;
$$;

revoke execute on function public.public_menu() from public;
grant execute on function public.public_menu() to anon, authenticated;
