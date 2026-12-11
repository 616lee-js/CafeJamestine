import { EmptyPanel } from "@/components/empty-panel";
export const dynamic = "force-dynamic";

// Main pane placeholder — the recipe list lives in the persistent rail (layout.tsx).
export default function RecipesIndexPage() {
  return (
    <EmptyPanel>Select a recipe, or add a new one.</EmptyPanel>
  );
}
