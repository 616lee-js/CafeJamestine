"use client";

import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";
import type { InventoryKind } from "@/lib/db-types";
import { INVENTORY_KINDS, INVENTORY_KIND_LABELS } from "@/lib/inventory";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ListRail, RailGroup, RailItem } from "@/components/list-rail";
import { createInventoryItem } from "./actions";

type Item = {
  id: string;
  name: string | null;
  kind: InventoryKind;
  brand: string | null;
  origin: string | null;
  in_stock: boolean;
};

export function InventoryListRail({ items }: { items: Item[] }) {
  const pathname = usePathname();
  const selectedId = pathname.startsWith("/inventory/")
    ? pathname.slice("/inventory/".length)
    : null;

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
        INVENTORY_KINDS.map((kind) => {
          const group = items.filter((i) => i.kind === kind);
          if (group.length === 0) return null;
          return (
            <RailGroup key={kind} label={INVENTORY_KIND_LABELS[kind]}>
              {group.map((i) => (
                <RailItem
                  key={i.id}
                  href={`/inventory/${i.id}`}
                  name={i.name || "Untitled item"}
                  meta={[i.brand, i.origin].filter(Boolean).join(" · ") || null}
                  selected={i.id === selectedId}
                  trailing={i.in_stock ? undefined : <Badge tone="bag-finished">Out</Badge>}
                />
              ))}
            </RailGroup>
          );
        })
      )}
    </ListRail>
  );
}
