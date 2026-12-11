import { EmptyPanel } from "@/components/empty-panel";
export const dynamic = "force-dynamic";

// Main pane placeholder — the coffee list lives in the persistent rail (layout.tsx).
export default function CoffeesIndexPage() {
  return (
    <EmptyPanel>Select a coffee, or add a new one.</EmptyPanel>
  );
}
