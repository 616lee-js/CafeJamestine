-- An order is a RECORD of what was ordered, not a lock on the menu.
--
-- Until now orders.menu_item_id was ON DELETE RESTRICT and the order read everything through
-- the menu item, so a menu item that had ever been ordered could never be deleted — only hidden.
-- Now each order captures, at the moment it is placed:
--   item_name / item_type  — what the visitor saw and picked (a snapshot: later renames or
--                            deletes of the menu item don't change it)
--   coffee_id / recipe_id / inventory_item_id
--                          — a direct pointer to the SOURCE, so the order view still resolves
--                            the recipe live even after the menu item is gone
-- menu_item_id is kept as an optional back-reference and becomes ON DELETE SET NULL. The source
-- pointers are ON DELETE SET NULL too: an order never blocks deleting anything.

alter table public.orders
  add column item_name text check (length(item_name) <= 200),
  add column item_type text check (item_type in ('coffee', 'specialty', 'inventory')),
  add column coffee_id uuid references public.coffees (id) on delete set null,
  add column recipe_id uuid references public.recipes (id) on delete set null,
  add column inventory_item_id uuid references public.inventory_items (id) on delete set null;

-- Backfill existing orders from the menu item they point at today.
update public.orders o
   set item_name = m.public_name,
       item_type = m.item_type,
       coffee_id = m.coffee_id,
       recipe_id = m.recipe_id,
       inventory_item_id = m.inventory_item_id
  from public.menu_items m
 where m.id = o.menu_item_id;

alter table public.orders
  alter column item_name set not null,
  alter column item_type set not null;

alter table public.orders alter column menu_item_id drop not null;
alter table public.orders drop constraint orders_menu_item_id_fkey;
alter table public.orders
  add constraint orders_menu_item_id_fkey
  foreign key (menu_item_id) references public.menu_items (id) on delete set null;

create index idx_orders_coffee_id on public.orders (coffee_id);
create index idx_orders_recipe_id on public.orders (recipe_id);
create index idx_orders_inventory_item_id on public.orders (inventory_item_id);

-- The snapshot is taken by the database on every insert, whichever path the order arrives by
-- (place_order for visitors), so no caller can forget it or forge it.
create function public.snapshot_order_item()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  select m.public_name, m.item_type, m.coffee_id, m.recipe_id, m.inventory_item_id
    into new.item_name, new.item_type, new.coffee_id, new.recipe_id, new.inventory_item_id
    from public.menu_items m
   where m.id = new.menu_item_id;
  if new.item_name is null then
    raise exception 'menu item not found' using errcode = '23503';
  end if;
  return new;
end;
$$;
-- 0025: new functions are PUBLIC-executable on creation; a trigger function needs no grant to
-- fire, so take it away.
revoke execute on function public.snapshot_order_item() from public;

create trigger orders_snapshot_item
  before insert on public.orders
  for each row execute function public.snapshot_order_item();
