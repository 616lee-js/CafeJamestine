import { EmptyPanel } from "@/components/empty-panel";
export const dynamic = "force-dynamic";

// Main pane placeholder — the inventory list lives in the persistent rail (layout.tsx).
export default function InventoryIndexPage() {
  return (
    <EmptyPanel>Select an item, or add a new one.</EmptyPanel>
  );
}
