-- Home-café session lifecycle: planned -> active -> ended, replacing the is_active boolean.
--
-- Why: the boolean could only say "taking orders or not". It could not express a session
-- planned for Saturday afternoon, and it could not distinguish "closed because it finished"
-- from "not open yet". Both matter for a surface whose whole job is planning a café sitting.
--
-- The planned time is METADATA ONLY. Nothing in this migration reads scheduled_at to decide
-- state: a session does not open when its time arrives, and does not close when its time
-- lapses. Every transition is a deliberate admin action. That is a product decision, recorded
-- here so a future reader does not "fix" it by adding a scheduler.

alter table public.home_cafe_sessions
  add column scheduled_at timestamptz,
  add column status text not null default 'planned'
    check (status in ('planned', 'active', 'ended'));

-- Backfill from the boolean + timestamps that existed before:
--   is_active                      -> active
--   ever started, now inactive     -> ended
--   never started                  -> planned
update public.home_cafe_sessions
set status = case
  when is_active then 'active'
  when started_at is not null then 'ended'
  else 'planned'
end;

-- Existing rows have no planned time; seed it from when they actually opened so the list has
-- something to sort and show. Leaves never-started rows null.
update public.home_cafe_sessions
set scheduled_at = started_at
where scheduled_at is null and started_at is not null;

-- "Exactly one active" stays enforced structurally rather than in application code. The old
-- index was on (is_active) where is_active; same trick, now on the status value.
drop index if exists public.uniq_home_cafe_session_active;
create unique index uniq_home_cafe_session_active
  on public.home_cafe_sessions ((status = 'active')) where status = 'active';

-- Recreate the two anon-facing functions BEFORE dropping the column they read. Their bodies
-- are string-quoted ($$), so Postgres does not dependency-track them and would let the drop
-- succeed while leaving them broken at runtime.
create or replace function public.ordering_open()
  returns boolean
  language sql
  stable
  security definer
  set search_path = public
as $$
  select exists (select 1 from public.home_cafe_sessions where status = 'active');
$$;

create or replace function public.place_order(
  p_menu_item_id uuid,
  p_visitor_name text default null,
  p_visitor_note text default null
)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_session_id uuid;
begin
  -- Only an ACTIVE session accepts orders. A planned or ended one rejects, so reactivating is
  -- the only way to reopen a closed sitting.
  select id into v_session_id from public.home_cafe_sessions where status = 'active' limit 1;
  if v_session_id is null then
    raise exception 'ordering is closed' using errcode = '22023';
  end if;

  if not exists (select 1 from public.menu_items where id = p_menu_item_id and is_on_menu) then
    raise exception 'item is not on the menu' using errcode = '22023';
  end if;

  insert into public.orders (home_cafe_session_id, menu_item_id, visitor_name, visitor_note)
  values (
    v_session_id,
    p_menu_item_id,
    nullif(btrim(p_visitor_name), ''),
    nullif(btrim(p_visitor_note), '')
  );
end;
$$;

alter table public.home_cafe_sessions drop column is_active;

-- Sort order for the admin list: soonest plan first, falling back to creation.
create index idx_home_cafe_sessions_scheduled
  on public.home_cafe_sessions (scheduled_at nulls last, created_at desc);

-- ---------------------------------------------------------------------------------------------
-- Realtime: the admin's order list must update as orders arrive, without a manual refresh.
-- ---------------------------------------------------------------------------------------------
--
-- Postgres Changes still enforces RLS on the subscriber, so this exposes nothing new: a
-- subscriber sees an order only if orders_admin_all would let them select it. anon has no
-- policy on orders at all and therefore receives nothing.
--
-- Guarded because the publication is created by Supabase's platform, not by this schema: on a
-- bare Postgres it does not exist, and the migration must not fail there.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'orders'
    ) then
      alter publication supabase_realtime add table public.orders;
    end if;
  end if;
end $$;
