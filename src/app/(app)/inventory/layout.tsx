import { createClient } from "@/lib/supabase/server";
import type { InventoryKind } from "@/lib/db-types";
import { SplitPane } from "@/components/split-pane";
import { InventoryListRail } from "./inventory-list-rail";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  name: string | null;
  kind: InventoryKind;
  brand: string | null;
  origin: string | null;
  in_stock: boolean;
};

// Same shape as Coffees: the rail lives in the layout so it stays put while the selected item
// changes in the main pane.
export default async function InventoryLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("inventory_items")
    .select("id, name, kind, brand, origin, in_stock")
    .order("created_at", { ascending: false });
  const items = (data ?? []) as Row[];

  return (
    <SplitPane basePath="/inventory" rail={<InventoryListRail items={items} />}>
      {children}
    </SplitPane>
  );
}
