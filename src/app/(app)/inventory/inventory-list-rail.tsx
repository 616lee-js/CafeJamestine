"use client";

import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ListRail, RailGroup, RailItem } from "@/components/list-rail";
import { createInventoryItem } from "./actions";

export type RailInventoryItem = {
  id: string;
  name: string | null;
  inStock: boolean;
  type: string | null;
  brand: string | null;
  origin: string | null;
};

const NO_TYPE = "No type";

export function InventoryListRail({ items }: { items: RailInventoryItem[] }) {
  const pathname = usePathname();
  const selectedId = pathname.startsWith("/inventory/")
    ? pathname.slice("/inventory/".length)
    : null;

  // Grouped by your own types, alphabetically; anything without a type comes last.
  const typeNames = [...new Set(items.map((i) => i.type).filter((t): t is string => !!t))].sort(
    (a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }),
  );
  const groups = [
    ...typeNames.map((t) => ({ label: t, items: items.filter((i) => i.type === t) })),
    { label: NO_TYPE, items: items.filter((i) => !i.type) },
  ].filter((g) => g.items.length > 0);

  return (
    <ListRail
      title="Inventory"
      action={
        <form action={createInventoryItem}>
          <Button type="submit" size="sm" variant="outline">
            <Plus />
            New
          </Button>
        </form>
      }
    >
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing in inventory yet.</p>
      ) : (
        groups.map((g) => (
          <RailGroup key={g.label} label={g.label}>
            {g.items.map((i) => (
              <RailItem
                key={i.id}
                href={`/inventory/${i.id}`}
                name={i.name || "Untitled item"}
                meta={[i.brand, i.origin].filter(Boolean).join(" · ") || null}
                selected={i.id === selectedId}
                trailing={i.inStock ? undefined : <Badge tone="bag-finished">Out</Badge>}
              />
            ))}
          </RailGroup>
        ))
      )}
    </ListRail>
  );
}
