"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Coffee as CoffeeIcon, X } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { CoffeeSelect } from "@/components/coffee-select";
import { Button } from "@/components/ui/button";

export type CoffeeLink = { linkId: string; coffeeId: string; name: string | null };

/**
 * Links a recipe to any number of coffees, WITHOUT entering recipe edit mode — filing a recipe
 * under a coffee is a cataloguing act, not a change to the recipe itself, and it is done far
 * more often than editing brew parameters.
 *
 * Writes land immediately on `recipe_coffees`; every failure is surfaced as a toast rather than
 * leaving a row that silently refuses to move.
 */
export function RecipeCoffeeLinks({
  recipeId,
  links: serverLinks,
  readOnly = false,
}: {
  recipeId: string;
  links: CoffeeLink[];
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [links, setLinks] = useState<CoffeeLink[]>(serverLinks);
  const [syncedTo, setSyncedTo] = useState<CoffeeLink[]>(serverLinks);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);

  // The server is the source of truth: when it sends a new list, adopt it. Adjusting state
  // during render (rather than in an effect) is what this codebase uses for prop-derived state.
  if (syncedTo !== serverLinks) {
    setSyncedTo(serverLinks);
    setLinks(serverLinks);
  }

  const sorted = [...links].sort((a, b) =>
    (a.name ?? "").localeCompare(b.name ?? "", undefined, { sensitivity: "base" }),
  );

  async function add(coffeeId: string | null, name: string | null) {
    if (!coffeeId) return;
    if (links.some((l) => l.coffeeId === coffeeId)) {
      toast.info(`Already linked to ${name || "that coffee"}.`);
      return;
    }
    setBusy(true);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("recipe_coffees")
      .insert({ recipe_id: recipeId, coffee_id: coffeeId })
      .select("id")
      .single();
    setBusy(false);
    if (error) {
      // 23505 = the unique (recipe_id, coffee_id) index. Someone linked it in another tab;
      // that is the state we wanted, so refresh instead of reporting a failure.
      if (error.code === "23505") {
        startTransition(() => router.refresh());
        return;
      }
      toast.error(`Could not link ${name || "coffee"}: ${error.message}`);
      return;
    }
    setLinks((prev) => [...prev, { linkId: data.id, coffeeId, name }]);
    startTransition(() => router.refresh());
  }

  async function remove(link: CoffeeLink) {
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase.from("recipe_coffees").delete().eq("id", link.linkId);
    setBusy(false);
    if (error) {
      toast.error(`Could not unlink ${link.name || "coffee"}: ${error.message}`);
      return;
    }
    setLinks((prev) => prev.filter((l) => l.linkId !== link.linkId));
    startTransition(() => router.refresh());
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-lg font-semibold tracking-snug text-heading">
          Coffees
        </h2>
        <span className="text-sm text-muted-foreground">
          {links.length === 0
            ? "Not linked to any coffee"
            : `${links.length} linked${readOnly ? "" : " · changes save as you make them"}`}
        </span>
      </div>

      {sorted.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {sorted.map((l) => (
            <li key={l.linkId}>
              <span className="flex items-center gap-1 rounded-full border border-border bg-card py-1 pl-3 pr-1 text-sm">
                <CoffeeIcon className="size-3.5 shrink-0 text-muted-foreground" />
                <Link
                  href={`/coffees/${l.coffeeId}`}
                  className="max-w-56 truncate text-heading hover:underline"
                >
                  {l.name || "Untitled coffee"}
                </Link>
                {readOnly ? (
                  <span className="w-2" />
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-6 shrink-0 text-muted-foreground"
                    disabled={busy || pending}
                    onClick={() => remove(l)}
                    aria-label={`Unlink ${l.name || "coffee"}`}
                  >
                    <X className="size-3.5" />
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {!readOnly && (
        <div className="max-w-80">
          <CoffeeSelect value={null} onChange={add} placeholder="Link a coffee…" />
        </div>
      )}
    </section>
  );
}
