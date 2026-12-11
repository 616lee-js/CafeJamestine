-- Inventory type, brand and origin become the owner's own expanding lists — the same pattern as
-- roasters and countries: user-owned, name is identity, create-or-select from the picker, managed
-- on the Reference page. Nothing is seeded: the lists start empty and grow as items are added.
--
-- Replaces 0029's fixed `kind` list and free-text brand/origin. Kept separate from roasters and
-- countries so tea brands and tea-growing regions (e.g. "Uji, Kyoto") never land in the coffee
-- pickers.

create table public.inventory_types (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);
select public._setup_user_table('inventory_types');

create table public.inventory_brands (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);
select public._setup_user_table('inventory_brands');

create table public.inventory_origins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);
select public._setup_user_table('inventory_origins');

-- ON DELETE RESTRICT, like coffees -> roasters: a list entry can't be deleted while in use.
alter table public.inventory_items
  add column type_id   uuid references public.inventory_types (id)   on delete restrict,
  add column brand_id  uuid references public.inventory_brands (id)  on delete restrict,
  add column origin_id uuid references public.inventory_origins (id) on delete restrict;
create index idx_inventory_items_type_id   on public.inventory_items (type_id);
create index idx_inventory_items_brand_id  on public.inventory_items (brand_id);
create index idx_inventory_items_origin_id on public.inventory_items (origin_id);

-- Carry any existing values across before the old columns go. (Empty on this database — 0029
-- was never deployed — but this keeps the drop safe anywhere.) 'other' was the old placeholder
-- default, not a chosen type, so it is not carried.
insert into public.inventory_types (user_id, name)
select distinct user_id, initcap(kind) from public.inventory_items where kind <> 'other'
on conflict (user_id, name) do nothing;
update public.inventory_items i set type_id = t.id
  from public.inventory_types t
 where t.user_id = i.user_id and t.name = initcap(i.kind) and i.kind <> 'other';

insert into public.inventory_brands (user_id, name)
select distinct user_id, btrim(brand) from public.inventory_items where nullif(btrim(brand), '') is not null
on conflict (user_id, name) do nothing;
update public.inventory_items i set brand_id = b.id
  from public.inventory_brands b
 where b.user_id = i.user_id and b.name = btrim(i.brand);

insert into public.inventory_origins (user_id, name)
select distinct user_id, btrim(origin) from public.inventory_items where nullif(btrim(origin), '') is not null
on conflict (user_id, name) do nothing;
update public.inventory_items i set origin_id = o.id
  from public.inventory_origins o
 where o.user_id = i.user_id and o.name = btrim(i.origin);

drop index if exists public.idx_inventory_items_kind;
alter table public.inventory_items
  drop column kind,
  drop column brand,
  drop column origin;
