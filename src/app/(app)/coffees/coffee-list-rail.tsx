"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";
import type { BagStatus } from "@/lib/db-types";
import { coffeeGroup, coffeeStatus, isIncomplete, type CoffeeGroup } from "@/lib/compute";
import { Button } from "@/components/ui/button";
import { ListRail, RailGroup, RailItem } from "@/components/list-rail";
import { BagStatusBadge } from "@/components/status-badge";
import { createCoffee } from "./actions";

type Coffee = {
  id: string;
  name: string | null;
  roaster: string | null;
  country: string | null;
  bags: { status: BagStatus; roast_date: string | null }[];
};

const GROUPS: CoffeeGroup[] = ["active", "storage", "finished"];

const GROUP_LABELS: Record<CoffeeGroup, string> = {
  active: "Active",
  storage: "Storage",
  finished: "Finished",
};

/** Finished coffees are the long tail; the default view is what is on the shelf now. */
const DEFAULT_SHOWN: CoffeeGroup[] = ["active", "storage"];

export function CoffeeListRail({ coffees }: { coffees: Coffee[] }) {
  const pathname = usePathname();
  const selectedId = pathname.startsWith("/coffees/") ? pathname.slice("/coffees/".length) : null;
  const [showIncomplete, setShowIncomplete] = useState(false);
  // Independent toggles, any combination — including none.
  const [shown, setShown] = useState<Set<CoffeeGroup>>(() => new Set(DEFAULT_SHOWN));
  const toggle = (g: CoffeeGroup) =>
    setShown((prev) => {
      const next = new Set(prev);
      if (next.has(g)) next.delete(g);
      else next.add(g);
      return next;
    });

  const incomplete = coffees.filter((c) => isIncomplete(c.bags));
  const inUse = coffees.filter((c) => !isIncomplete(c.bags));
  const groups: Record<CoffeeGroup, Coffee[]> = {
    active: [],
    storage: [],
    finished: [],
  };
  for (const c of inUse) {
    const g = coffeeGroup(c.bags);
    if (g) groups[g].push(c);
  }

  return (
    <ListRail
      title="Coffees"
      action={
        <form action={createCoffee}>
          <Button type="submit" size="sm" variant="outline">
            <Plus />
            New
          </Button>
        </form>
      }
      filters={
        <>
          {GROUPS.map((g) => (
            <Button
              key={g}
              type="button"
              variant={shown.has(g) ? "default" : "outline"}
              size="xs"
              aria-pressed={shown.has(g)}
              // Incomplete is its own view; the group toggles don't apply while it is open.
              disabled={showIncomplete}
              onClick={() => toggle(g)}
            >
              {GROUP_LABELS[g]}
            </Button>
          ))}
          {incomplete.length > 0 && (
            <Button
              type="button"
              variant={showIncomplete ? "default" : "outline"}
              size="xs"
              aria-pressed={showIncomplete}
              onClick={() => setShowIncomplete((v) => !v)}
            >
              Incomplete
            </Button>
          )}
        </>
      }
    >
      {coffees.length === 0 ? (
        <p className="text-sm text-muted-foreground">No coffees yet.</p>
      ) : showIncomplete ? (
        <Group label="Incomplete" coffees={incomplete} selectedId={selectedId} />
      ) : (
        <>
          {GROUPS.map((g) =>
            shown.has(g) && groups[g].length > 0 ? (
              <Group key={g} label={GROUP_LABELS[g]} coffees={groups[g]} selectedId={selectedId} />
            ) : null,
          )}
          {inUse.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No coffees in use.{incomplete.length > 0 ? " See Incomplete." : ""}
            </p>
          ) : (
            GROUPS.every((g) => !shown.has(g) || groups[g].length === 0) && (
              <p className="text-sm text-muted-foreground">
                {shown.size === 0 ? "No groups selected." : "No coffees in the selected groups."}
              </p>
            )
          )}
        </>
      )}
    </ListRail>
  );
}

function Group({
  label,
  coffees,
  selectedId,
}: {
  label: string;
  coffees: Coffee[];
  selectedId: string | null;
}) {
  return (
    <RailGroup label={label}>
      {coffees.map((c) => {
        const status = coffeeStatus(c.bags);
        return (
          <RailItem
            key={c.id}
            href={`/coffees/${c.id}`}
            name={c.name || "Untitled coffee"}
            // Country directly under the name, roaster beneath it — each on its own line, so a
            // long roaster name can no longer truncate the country away.
            meta={[c.country, c.roaster]}
            selected={c.id === selectedId}
            trailing={status ? <BagStatusBadge status={status} /> : undefined}
          />
        );
      })}
    </RailGroup>
  );
}
