-- Inventory: teas, matchas, hojichas and anything else that isn't a coffee.
--
-- Kept DISTINCT from coffees for now (the owner may merge them into one inventory section
-- later). Stock is a single in/out flag by design — no amounts, no containers.

create table public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text check (length(name) <= 200),
  kind text not null default 'other' check (kind in ('tea', 'matcha', 'hojicha', 'other')),
  brand text check (length(brand) <= 200),
  origin text check (length(origin) <= 200),
  price numeric check (price >= 0),
  purchased_on date,
  best_by date,
  in_stock boolean not null default true,
  image_path text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select public._setup_user_table('inventory_items');
create index idx_inventory_items_kind on public.inventory_items (kind);

-- ---- Menu: a third item type ----------------------------------------------------------------
-- An inventory item on the menu points at the inventory row, the same way a coffee item points
-- at the coffee. ON DELETE RESTRICT, like the other two sources: an item that is on the menu
-- (or was ordered) can't vanish out from under it.
--
-- Availability is unchanged: presence on the menu IS availability. in_stock tracks the pantry;
-- it does not hide a menu item by itself.
alter table public.menu_items
  add column inventory_item_id uuid references public.inventory_items (id) on delete restrict;
create index idx_menu_items_inventory_item_id on public.menu_items (inventory_item_id);

alter table public.menu_items drop constraint menu_items_item_type_check;
alter table public.menu_items
  add constraint menu_items_item_type_check
  check (item_type in ('coffee', 'specialty', 'inventory'));

-- Exactly one source, matching the type — extended to three, so "never cross-type" stays a
-- database guarantee.
alter table public.menu_items drop constraint menu_items_source_matches_type;
alter table public.menu_items
  add constraint menu_items_source_matches_type check (
    (item_type = 'coffee'    and coffee_id is not null and recipe_id is null and inventory_item_id is null) or
    (item_type = 'specialty' and recipe_id is not null and coffee_id is null and inventory_item_id is null) or
    (item_type = 'inventory' and inventory_item_id is not null and coffee_id is null and recipe_id is null)
  );
