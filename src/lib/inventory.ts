import type { InventoryKind } from "./db-types";

/** Display order for the inventory rail and the type picker. Mirrors the DB check constraint. */
export const INVENTORY_KINDS: InventoryKind[] = ["tea", "matcha", "hojicha", "other"];

export const INVENTORY_KIND_LABELS: Record<InventoryKind, string> = {
  tea: "Tea",
  matcha: "Matcha",
  hojicha: "Hojicha",
  other: "Other",
};
