import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin";
import type { HomeCafeSession, MenuItem, Order, RecipeStep } from "@/lib/db-types";
import {
  OrdersScreen,
  type BrewParam,
  type IngredientLine,
  type OrderView,
  type ResolvedRecipe,
} from "./orders-screen";

export const dynamic = "force-dynamic";

const RECIPE_COLS =
  "id, name, recipe_type, is_favorite, created_at, brew_methods(name), brewer_device_id, grinder_id, grind_setting, dose_grams, water_grams, water_temp_celsius, is_iced, ice_grams";

type RecipeRow = {
  id: string;
  name: string | null;
  recipe_type: string;
  is_favorite: boolean;
  created_at: string;
  brew_methods: { name: string | null } | null;
  brewer_device_id: string | null;
  grinder_id: string | null;
  grind_setting: string | null;
  dose_grams: number | null;
  water_grams: number | null;
  water_temp_celsius: number | null;
  is_iced: boolean;
  ice_grams: number | null;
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
 * ingredient list uses, so both read the same way at the bar. Rows with nothing recorded are
 * left out rather than shown as dashes.
 */
function brewParams(r: RecipeRow, equipmentName: Map<string, string | null>): BrewParam[] {
  const rows: BrewParam[] = [];
  const brewer = r.brewer_device_id ? equipmentName.get(r.brewer_device_id) : null;
  if (brewer) rows.push({ label: "Brewer", value: brewer });

  // A grind setting means nothing without the grinder it was dialled on, so they share a row.
  const grinder = r.grinder_id ? equipmentName.get(r.grinder_id) : null;
  const grind = [r.grind_setting?.trim() || null, grinder ? `on ${grinder}` : null]
    .filter(Boolean)
    .join(" ");
  if (grind) rows.push({ label: "Grind", value: grind });

  if (r.dose_grams != null) rows.push({ label: "Dose", value: grams(r.dose_grams) });

  // Iced pour-overs split the water between kettle and cup; the ice is part of the water budget.
  if (r.water_grams != null || (r.is_iced && r.ice_grams != null)) {
    const water = [
      r.water_grams != null ? grams(r.water_grams) : null,
      r.is_iced && r.ice_grams != null ? `+ ${grams(r.ice_grams)} ice` : null,
    ]
      .filter(Boolean)
      .join(" ");
    rows.push({ label: "Water", value: water });
  }

  if (r.water_temp_celsius != null) {
    rows.push({ label: "Temperature", value: `${r.water_temp_celsius} °C` });
  }
  return rows;
}

/** Soonest plan first; sessions with no plan fall back to when they were created. */
function sortKey(s: HomeCafeSession): number {
  return new Date(s.scheduled_at ?? s.created_at).getTime();
}

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ session?: string }>;
}) {
  await requireAdmin();
  const { session: requestedSessionId } = await searchParams;
  const supabase = await createClient();

  const { data: sessionRows } = await supabase.from("home_cafe_sessions").select("*");
  const sessions = ((sessionRows ?? []) as HomeCafeSession[]).sort((a, b) => sortKey(b) - sortKey(a));

  // Orders belong to the sitting they were placed in, so the whole page is scoped to ONE
  // session. The scoping happens HERE rather than by filtering in the client: a bug in the
  // component can then never show another sitting's orders.
  const selected =
    sessions.find((s) => s.id === requestedSessionId) ??
    sessions.find((s) => s.status === "active") ??
    sessions[0] ??
    null;

  if (!selected) {
    return <OrdersScreen sessions={[]} selected={null} orders={[]} />;
  }

  const [{ data: orderRows }, { data: itemRows }] = await Promise.all([
    // Receipt order, oldest at top — the order they arrived is the order you work them.
    supabase
      .from("orders")
      .select("*")
      .eq("home_cafe_session_id", selected.id)
      .order("received_at", { ascending: true }),
    supabase.from("menu_items").select("*"),
  ]);

  const orders = (orderRows ?? []) as Order[];
  const items = new Map(((itemRows ?? []) as MenuItem[]).map((m) => [m.id, m]));

  // Resolve recipes LIVE, never snapshotted.
  //   specialty -> the one recipe the menu item points at
  //   coffee    -> EVERY recipe linked to that coffee (many-to-many), favourites first, so the
  //                admin can page through them at the bar
  const coffeeIds = [
    ...new Set(
      orders.map((o) => items.get(o.menu_item_id)?.coffee_id).filter((v): v is string => !!v),
    ),
  ];
  const directIds = [
    ...new Set(
      orders.map((o) => items.get(o.menu_item_id)?.recipe_id).filter((v): v is string => !!v),
    ),
  ];

  const [{ data: linkRows }, { data: directRows }] = await Promise.all([
    coffeeIds.length
      ? supabase
          .from("recipe_coffees")
          .select(`coffee_id, recipes(${RECIPE_COLS})`)
          .in("coffee_id", coffeeIds)
      : Promise.resolve({ data: [] }),
    directIds.length
      ? supabase.from("recipes").select(RECIPE_COLS).in("id", directIds)
      : Promise.resolve({ data: [] }),
  ]);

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
    const item = items.get(o.menu_item_id) ?? null;
    let recipes: RecipeRow[] = [];
    if (item?.item_type === "coffee") recipes = byCoffee.get(item.coffee_id ?? "") ?? [];
    else if (item) {
      const r = directById.get(item.recipe_id ?? "");
      if (r) recipes = [r];
    }
    return { order: o, item, recipes };
  });

  const allRecipes = resolved.flatMap((r) => r.recipes);
  const liveRecipeIds = [...new Set(allRecipes.map((r) => r.id))];
  const equipmentIds = [
    ...new Set(
      allRecipes
        .flatMap((r) => [r.brewer_device_id, r.grinder_id])
        .filter((v): v is string => !!v),
    ),
  ];

  // Steps, ingredients and equipment names for whichever recipes resolved. Equipment is read
  // separately rather than embedded: recipes has TWO foreign keys to equipment (brewer and
  // grinder), which makes an embed ambiguous to PostgREST.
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

  const views: OrderView[] = resolved.map(({ order, item, recipes }) => ({
    order,
    itemName: item?.public_name ?? "— removed item —",
    itemType: item?.item_type ?? null,
    recipes: recipes.map(toView),
  }));

  return <OrdersScreen sessions={sessions} selected={selected} orders={views} />;
}
