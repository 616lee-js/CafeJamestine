import { createClient } from "@/lib/supabase/server";
import { SplitPane } from "@/components/split-pane";
import { InventoryListRail, type RailInventoryItem } from "./inventory-list-rail";

export const dynamic = "force-dynamic";

type Named = { name: string } | null;
type Row = {
  id: string;
  name: string | null;
  in_stock: boolean;
  inventory_types: Named;
  inventory_brands: Named;
  inventory_origins: Named;
};

// Same shape as Coffees: the rail lives in the layout so it stays put while the selected item
// changes in the main pane.
export default async function InventoryLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("inventory_items")
    .select("id, name, in_stock, inventory_types(name), inventory_brands(name), inventory_origins(name)")
    .order("created_at", { ascending: false });
  const items: RailInventoryItem[] = ((data ?? []) as unknown as Row[]).map((r) => ({
    id: r.id,
    name: r.name,
    inStock: r.in_stock,
    type: r.inventory_types?.name ?? null,
    brand: r.inventory_brands?.name ?? null,
    origin: r.inventory_origins?.name ?? null,
  }));

  return (
    <SplitPane basePath="/inventory" rail={<InventoryListRail items={items} />}>
      {children}
    </SplitPane>
  );
}
