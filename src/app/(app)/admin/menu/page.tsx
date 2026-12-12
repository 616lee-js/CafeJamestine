import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin";
import { coffeeStatus } from "@/lib/compute";
import { formatMenuDate } from "@/lib/format";
import type { BagStatus, MenuItem, MenuSection } from "@/lib/db-types";
import { MenuBuilder, type SourceOption } from "./menu-builder";

export const dynamic = "force-dynamic";

type CoffeeRow = {
  id: string;
  name: string | null;
  coffee_bags: { status: BagStatus }[] | null;
  roasters: { name: string | null } | null;
};
type RecipeRow = { id: string; name: string | null };
type InventoryRow = {
  id: string;
  name: string | null;
  in_stock: boolean;
  inventory_types: { name: string } | null;
  inventory_brands: { name: string } | null;
};

export default async function AdminMenuPage() {
  await requireAdmin();
  const supabase = await createClient();

  const [
    { data: itemRows },
    { data: sectionRows },
    { data: coffeeRows },
    { data: recipeRows },
    { data: inventoryRows },
    { data: orderingOpen },
    { data: sessionDate },
  ] = await Promise.all([
      supabase
        .from("menu_items")
        .select("*")
        .order("position", { ascending: true, nullsFirst: false }),
      supabase
        .from("menu_sections")
        .select("*")
        .order("position", { ascending: true, nullsFirst: false }),
      supabase.from("coffees").select("id, name, roasters(name), coffee_bags(status)"),
      supabase
        .from("recipes")
        .select("id, name")
        .eq("recipe_type", "specialty_drink")
        .order("name"),
      supabase
        .from("inventory_items")
        .select("id, name, in_stock, inventory_types(name), inventory_brands(name)")
        .order("name"),
      // The preview shows the menu's header as visitors see it right now: the session date
      // while one is taking orders, otherwise "Not currently taking orders."
      supabase.rpc("ordering_open"),
      supabase.rpc("active_cafe_session_date"),
    ]);
  const open = orderingOpen === true;
  const dateLabel = open && typeof sessionDate === "string" ? formatMenuDate(sessionDate) : null;

  const items = (itemRows ?? []) as MenuItem[];
  const sections = (sectionRows ?? []) as MenuSection[];

  // "Active coffee" is computed from bag status, not stored — reuse the existing helper.
  const coffees: SourceOption[] = ((coffeeRows ?? []) as unknown as CoffeeRow[])
    .filter((c) => coffeeStatus(c.coffee_bags ?? []) === "active")
    .map((c) => ({
      id: c.id,
      label: c.name || "Untitled coffee",
      meta: c.roasters?.name ?? null,
    }));

  const specialties: SourceOption[] = ((recipeRows ?? []) as RecipeRow[]).map((r) => ({
    id: r.id,
    label: r.name || "Untitled recipe",
    meta: null,
  }));

  // In-stock items only, the same way coffees are offered only while they have an active bag.
  const inventoryAll = (inventoryRows ?? []) as unknown as InventoryRow[];
  const inventory: SourceOption[] = inventoryAll
    .filter((i) => i.in_stock)
    .map((i) => ({
      id: i.id,
      label: i.name || "Untitled item",
      meta: [i.inventory_types?.name, i.inventory_brands?.name].filter(Boolean).join(" · ") || null,
    }));

  return (
    <MenuBuilder
      items={items}
      sections={sections}
      coffees={coffees}
      specialties={specialties}
      inventory={inventory}
      preview={{ open, dateLabel }}
    />
  );
}
