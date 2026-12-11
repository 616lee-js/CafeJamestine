import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { BrewMethod, Recipe } from "@/lib/db-types";
import type { CoffeeLink } from "@/components/recipe-coffee-links";
import { RecipeDetail } from "./recipe-detail";

export const dynamic = "force-dynamic";

type Named = { name: string | null } | null;
type RecipeWithNames = Recipe & {
  roasters: Named;
  countries: Named;
  processes: Named;
};
type EquipRow = { id: string; name: string | null; equipment_categories: { name: string } | null };
type LinkRow = { id: string; coffee_id: string; coffees: { name: string | null } | null };

export default async function RecipePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ new?: string }>;
}) {
  const { id } = await params;
  const { new: isNewParam } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data } = await supabase
    .from("recipes")
    .select("*, roasters(name), countries(name), processes(name)")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const recipe = data as unknown as RecipeWithNames;

  // Coffees this recipe is filed under. Many-to-many, so this is a list, and it is read here
  // rather than in the client so the section is populated on first paint.
  const { data: linkData } = await supabase
    .from("recipe_coffees")
    .select("id, coffee_id, coffees(name)")
    .eq("recipe_id", id);
  const coffeeLinks: CoffeeLink[] = ((linkData ?? []) as unknown as LinkRow[]).map((l) => ({
    linkId: l.id,
    coffeeId: l.coffee_id,
    name: l.coffees?.name ?? null,
  }));

  const { data: brewMethods } = await supabase
    .from("brew_methods")
    .select("id, name, slug, behavior_family, default_water_anchor")
    .order("name");

  const { data: equipData } = await supabase
    .from("equipment")
    .select("id, name, equipment_categories(name)")
    .eq("is_workflow_relevant", true)
    .order("name");
  const equipment = ((equipData ?? []) as unknown as EquipRow[]).map((e) => ({
    id: e.id,
    name: e.name,
    category: e.equipment_categories?.name ?? null,
  }));

  return (
    <RecipeDetail
      recipe={recipe}
      coffeeLinks={coffeeLinks}
      names={{
        roaster: recipe.roasters?.name ?? null,
        country: recipe.countries?.name ?? null,
        process: recipe.processes?.name ?? null,
      }}
      brewMethods={(brewMethods ?? []) as BrewMethod[]}
      equipment={equipment}
      isNew={isNewParam === "1"}
    />
  );
}
