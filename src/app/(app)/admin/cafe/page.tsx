import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin";
import type { HomeCafeSession, Order, RecipeStep } from "@/lib/db-types";
import {
  CafeScreen,
  type BrewParam,
  type IngredientLine,
  type OrderView,
  type ResolvedRecipe,
} from "./orders-screen";

export const dynamic = "force-dynamic";

const RECIPE_COLS =
  "id, name, recipe_type, is_favorite, created_at, brew_methods(name), brewer_device_id, grind_setting, dose_grams, water_grams, water_temp_celsius";

type RecipeRow = {
  id: string;
  name: string | null;
  recipe_type: string;
  is_favorite: boolean;
  created_at: string;
  brew_methods: { name: string | null } | null;
  brewer_device_id: string | null;
  grind_setting: string | null;
  dose_grams: number | null;
  water_grams: number | null;
  water_temp_celsius: number | null;
};

type LinkRow = { coffee_id: string; recipes: RecipeRow | null };

type IngredientRow = {
  id: string;
  recipe_id: string | null;
  name: string | null;
  quantity: number | null;
  position: number | null;
  units: { name: string | null } | null;
};

/** Grams, without a trailing ".0" — 18 not 18.0, but 15.5 stays 15.5. */
function grams(n: number): string {
  return `${Number.isInteger(n) ? n : Number(n.toFixed(1))} g`;
}

/**
 * A brewed recipe's parameters as label/value rows — the same shape a specialty drink's
 * ingredient list uses. Exactly: brewer, grind, dose, water, temperature. Rows with nothing
 * recorded are left out rather than shown as dashes.
 */
function brewParams(r: RecipeRow, equipmentName: Map<string, string | null>): BrewParam[] {
  const rows: BrewParam[] = [];
  const brewer = r.brewer_device_id ? equipmentName.get(r.brewer_device_id) : null;
  if (brewer) rows.push({ label: "Brewer", value: brewer });
  const grind = r.grind_setting?.trim();
  if (grind) rows.push({ label: "Grind", value: grind });
  if (r.dose_grams != null) rows.push({ label: "Dose", value: grams(r.dose_grams) });
  if (r.water_grams != null) rows.push({ label: "Water", value: grams(r.water_grams) });
  if (r.water_temp_celsius != null) {
    rows.push({ label: "Temperature", value: `${r.water_temp_celsius} °C` });
  }
  return rows;
}

/** A session's planned time, or when it was created if it has none. */
function sortKey(s: HomeCafeSession): number {
  return new Date(s.scheduled_at ?? s.created_at).getTime();
}

/** When an ended session ended (its planned/created time if that was never recorded). */
function endedKey(s: HomeCafeSession): number {
  return s.ended_at ? new Date(s.ended_at).getTime() : sortKey(s);
}

export default async function AdminCafePage({
  searchParams,
}: {
  searchParams: Promise<{ session?: string }>;
}) {
  await requireAdmin();
  const { session: requestedSessionId } = await searchParams;
  const supabase = await createClient();

  const { data: sessionRows } = await supabase.from("home_cafe_sessions").select("*");
  const sessions = (sessionRows ?? []) as HomeCafeSession[];
  const latest = (status: HomeCafeSession["status"], key: (s: HomeCafeSession) => number) =>
    sessions.filter((s) => s.status === status).sort((a, b) => key(b) - key(a))[0];

  // Orders belong to the sitting they were placed in, so the whole page is scoped to ONE
  // session: the one asked for, else the one taking orders, else the most recent plan, else the
  // most recently ended. The scoping happens HERE rather than by filtering in the client: a bug
  // in the component can then never show another sitting's orders.
  const selected =
    sessions.find((s) => s.id === requestedSessionId) ??
    sessions.find((s) => s.status === "active") ??
    latest("planned", sortKey) ??
    latest("ended", endedKey) ??
    null;

  if (!selected) {
    return <CafeScreen session={null} orders={[]} />;
  }

  // Receipt order, oldest at top — the order they arrived is the order you work them.
  const { data: orderRows } = await supabase
    .from("orders")
    .select("*")
    .eq("home_cafe_session_id", selected.id)
    .order("received_at", { ascending: true });
  const orders = (orderRows ?? []) as Order[];

  // Everything comes from the ORDER itself: its snapshotted name and type, and its own pointer
  // to the source. Never through the menu item, which may since have been renamed or deleted.
  // Recipes still resolve LIVE from that source:
  //   specialty -> the recipe the order was placed for
  //   coffee    -> EVERY recipe linked to that coffee (many-to-many), favourites first, so the
  //                admin can page through them at the bar
  const ids = (pick: (o: Order) => string | null) =>
    [...new Set(orders.map(pick).filter((v): v is string => !!v))];
  const coffeeIds = ids((o) => (o.item_type === "coffee" ? o.coffee_id : null));
  const directIds = ids((o) => (o.item_type === "specialty" ? o.recipe_id : null));
  // Inventory items have no recipe; the order shows the item's own notes instead.
  const inventoryIds = ids((o) => (o.item_type === "inventory" ? o.inventory_item_id : null));

  const [{ data: linkRows }, { data: directRows }, { data: inventoryRows }] = await Promise.all([
    coffeeIds.length
      ? supabase
          .from("recipe_coffees")
          .select(`coffee_id, recipes(${RECIPE_COLS})`)
          .in("coffee_id", coffeeIds)
      : Promise.resolve({ data: [] }),
    directIds.length
      ? supabase.from("recipes").select(RECIPE_COLS).in("id", directIds)
      : Promise.resolve({ data: [] }),
    inventoryIds.length
      ? supabase.from("inventory_items").select("id, notes").in("id", inventoryIds)
      : Promise.resolve({ data: [] }),
  ]);
  const inventoryNotes = new Map(
    ((inventoryRows ?? []) as { id: string; notes: string | null }[]).map((i) => [i.id, i.notes]),
  );

  const byCoffee = new Map<string, RecipeRow[]>();
  for (const l of (linkRows ?? []) as unknown as LinkRow[]) {
    if (!l.recipes) continue;
    const list = byCoffee.get(l.coffee_id) ?? [];
    list.push(l.recipes);
    byCoffee.set(l.coffee_id, list);
  }
  // Favourite first, then alphabetical, then oldest — fully deterministic, so the same recipe
  // is always "1 of N" and a live refresh never reshuffles what the admin is looking at.
  for (const list of byCoffee.values()) {
    list.sort(
      (a, b) =>
        Number(b.is_favorite) - Number(a.is_favorite) ||
        (a.name ?? "").localeCompare(b.name ?? "", undefined, { sensitivity: "base" }) ||
        a.created_at.localeCompare(b.created_at),
    );
  }
  const directById = new Map(((directRows ?? []) as unknown as RecipeRow[]).map((r) => [r.id, r]));

  const resolved = orders.map((o) => {
    let recipes: RecipeRow[] = [];
    if (o.item_type === "coffee") recipes = byCoffee.get(o.coffee_id ?? "") ?? [];
    else if (o.item_type === "specialty") {
      const r = directById.get(o.recipe_id ?? "");
      if (r) recipes = [r];
    }
    return { order: o, recipes };
  });

  const allRecipes = resolved.flatMap((r) => r.recipes);
  const liveRecipeIds = [...new Set(allRecipes.map((r) => r.id))];
  const equipmentIds = [
    ...new Set(allRecipes.map((r) => r.brewer_device_id).filter((v): v is string => !!v)),
  ];

  // Steps, ingredients and brewer names for whichever recipes resolved. The brewer is read
  // separately rather than embedded: recipes has two foreign keys to equipment, which makes an
  // embed ambiguous to PostgREST.
  const [{ data: stepRows }, { data: ingredientRows }, { data: equipmentRows }] =
    await Promise.all([
      liveRecipeIds.length
        ? supabase
            .from("recipe_steps")
            .select("*")
            .in("recipe_id", liveRecipeIds)
            .order("position", { ascending: true, nullsFirst: false })
        : Promise.resolve({ data: [] }),
      liveRecipeIds.length
        ? supabase
            .from("recipe_ingredients")
            .select("id, recipe_id, name, quantity, position, units(name)")
            .in("recipe_id", liveRecipeIds)
            .order("position", { ascending: true, nullsFirst: false })
        : Promise.resolve({ data: [] }),
      equipmentIds.length
        ? supabase.from("equipment").select("id, name").in("id", equipmentIds)
        : Promise.resolve({ data: [] }),
    ]);

  const stepsByRecipe = new Map<string, RecipeStep[]>();
  for (const s of (stepRows ?? []) as RecipeStep[]) {
    if (!s.recipe_id) continue;
    const list = stepsByRecipe.get(s.recipe_id) ?? [];
    list.push(s);
    stepsByRecipe.set(s.recipe_id, list);
  }

  const ingredientsByRecipe = new Map<string, IngredientLine[]>();
  for (const row of (ingredientRows ?? []) as unknown as IngredientRow[]) {
    if (!row.recipe_id) continue;
    const list = ingredientsByRecipe.get(row.recipe_id) ?? [];
    list.push({
      name: row.name || "—",
      amount: [row.quantity ?? null, row.units?.name ?? null]
        .filter((v) => v !== null && v !== "")
        .join(" ") || null,
    });
    ingredientsByRecipe.set(row.recipe_id, list);
  }

  const equipmentName = new Map(
    ((equipmentRows ?? []) as { id: string; name: string | null }[]).map((e) => [e.id, e.name]),
  );

  const toView = (r: RecipeRow): ResolvedRecipe => ({
    id: r.id,
    name: r.name,
    isFavorite: r.is_favorite,
    method: r.brew_methods?.name ?? null,
    params: r.recipe_type === "brewed_coffee" ? brewParams(r, equipmentName) : [],
    ingredients: ingredientsByRecipe.get(r.id) ?? [],
    steps: stepsByRecipe.get(r.id) ?? [],
  });

  const views: OrderView[] = resolved.map(({ order, recipes }) => ({
    order,
    itemName: order.item_name,
    itemType: order.item_type,
    recipes: recipes.map(toView),
    itemNotes:
      order.item_type === "inventory"
        ? (inventoryNotes.get(order.inventory_item_id ?? "") ?? null)
        : null,
  }));

  return <CafeScreen session={selected} orders={views} />;
}
