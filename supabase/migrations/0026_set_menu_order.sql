-- Atomic whole-list reorder, for drag-and-drop on /admin/menu.
--
-- The old up/down arrows swapped two neighbours, which is two UPDATEs and survives being
-- interrupted. A drag can move an item anywhere, and across sections, so the client sends the
-- WHOLE resulting order and the server writes it in one statement. That matters: a reorder
-- applied halfway would leave the menu in an order the admin never chose, with no way to tell
-- which half landed. One statement, one transaction, all or nothing.
--
-- SECURITY INVOKER (the default) on purpose: menu_items' admin RLS policy then applies to this
-- update exactly as it would to a direct one, so this function grants no reach that the caller
-- did not already have. The explicit is_admin() check only turns a silent zero-row update into
-- a legible error.

create function public.set_menu_order(p_items jsonb)
  returns void
  language plpgsql
  set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;

  -- An item absent from the payload is left untouched, so a stale client cannot blank the
  -- positions of items it did not know about.
  update public.menu_items m
     set "position"      = v."position",
         menu_section_id = v.menu_section_id
    from (
      select (e->>'id')::uuid                        as id,
             (e->>'position')::integer               as "position",
             nullif(e->>'menu_section_id', '')::uuid as menu_section_id
        from jsonb_array_elements(p_items) e
    ) v
   where m.id = v.id;
end;
$$;

-- Postgres grants EXECUTE to PUBLIC on every new function, and ALTER DEFAULT PRIVILEGES does
-- not suppress that on this instance (measured in 0025). So the revoke is mandatory, not
-- decorative: without it this would be callable by anonymous visitors. anon is NOT granted —
-- reordering the menu is an admin operation and has no place on the public surface.
revoke execute on function public.set_menu_order(jsonb) from public;
grant execute on function public.set_menu_order(jsonb) to authenticated;
