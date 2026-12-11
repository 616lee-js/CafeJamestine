"use client";

import { useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { PublicMenuItem } from "@/lib/db-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

// Visitors are anonymous and fire-and-forget: they place an order, get a confirmation, and can
// order again. There is no order status, no order list, and no way to read anything back —
// place_order() returns void and anon holds no read access to any table.
export function MenuBoard({
  items,
  orderingOpen,
}: {
  items: PublicMenuItem[];
  orderingOpen: boolean;
}) {
  const [selected, setSelected] = useState<PublicMenuItem | null>(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [placed, setPlaced] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!selected) return;
    setBusy(true);
    setError(null);
    const supabase = createClient();
    // The active session is resolved server-side inside place_order — nothing about it is sent
    // from here, so it cannot be tampered with.
    const { error: err } = await supabase.rpc("place_order", {
      p_menu_item_id: selected.id,
      p_visitor_name: name.trim() === "" ? null : name.trim(),
      p_visitor_note: note.trim() === "" ? null : note.trim(),
    });
    setBusy(false);
    if (err) {
      setError(
        err.message.includes("ordering is closed")
          ? "Ordering just closed. Sorry!"
          : "Something went wrong. Try again?",
      );
      return;
    }
    setPlaced(selected.public_name);
    setSelected(null);
    setName("");
    setNote("");
  }

  if (placed) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-card p-6 text-center shadow-sm sm:p-8">
        <span className="flex size-12 items-center justify-center rounded-full bg-success-soft text-success">
          <Check className="size-6" />
        </span>
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-xl font-semibold tracking-snug text-heading">
            Order placed
          </h2>
          <p className="text-sm text-muted-foreground">{placed} is on the way.</p>
        </div>
        <Button variant="outline" size="touch" onClick={() => setPlaced(null)}>
          Order something else
        </Button>
      </div>
    );
  }

  if (selected) {
    return (
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:gap-5 sm:p-6">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-xl font-semibold tracking-snug text-heading">
            {selected.public_name}
          </h2>
          {selected.public_description && (
            <p className="text-sm text-muted-foreground">{selected.public_description}</p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="visitor-name">Name (optional)</Label>
          <Input
            id="visitor-name"
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
            placeholder="Who's it for?"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="visitor-note">Note (optional)</Label>
          <Textarea
            id="visitor-note"
            value={note}
            maxLength={2000}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Oat milk, extra hot, decaf…"
            className="min-h-20"
          />
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex gap-2">
          <Button variant="ghost" size="touch" onClick={() => setSelected(null)} disabled={busy}>
            Back
          </Button>
          <Button size="touch" className="flex-1" onClick={submit} disabled={busy}>
            {busy ? "Placing…" : "Place order"}
          </Button>
        </div>
      </div>
    );
  }

  // public_menu() already returns the items in section order, unsectioned ones last, so the
  // groups are consecutive runs — no sorting here, and no section id needed to build them.
  const groups: { name: string | null; items: PublicMenuItem[] }[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && last.name === item.section_name) last.items.push(item);
    else groups.push({ name: item.section_name, items: [item] });
  }

  // Named sections get a jump link at the top. (Unsectioned items come last with no heading,
  // so there is nothing to name a link after.)
  const jumpable = groups
    .map((g, i) => ({ name: g.name, anchor: `section-${i}` }))
    .filter((g): g is { name: string; anchor: string } => !!g.name);

  function jumpTo(e: React.MouseEvent, anchor: string) {
    const el = document.getElementById(anchor);
    if (!el) return; // let the plain #anchor link do its thing
    e.preventDefault();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    history.replaceState(null, "", `#${anchor}`);
  }

  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      {/* Section names as jump links. Sticky, so they stay reachable while scrolling a long menu;
          scrolls sideways rather than wrapping when there are many. Only worth showing when
          there is more than one section to choose between. */}
      {jumpable.length > 1 && (
        <nav
          aria-label="Menu sections"
          className="sticky top-0 z-10 -mx-4 -mt-2 bg-background/95 px-4 py-2 backdrop-blur-[10px] sm:-mx-6 sm:px-6"
        >
          {/* No visible scrollbar: a chip cut off at the edge already says "there's more". */}
          <ul className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {jumpable.map((g) => (
              <li key={g.anchor} className="shrink-0">
                <a
                  href={`#${g.anchor}`}
                  onClick={(e) => jumpTo(e, g.anchor)}
                  className="flex h-10 items-center rounded-full border border-border bg-card px-4 text-sm font-medium whitespace-nowrap text-heading transition-colors hover:bg-surface-selected"
                >
                  {g.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {groups.map((group, gi) => (
        <section
          key={group.name ?? `unsectioned-${gi}`}
          id={`section-${gi}`}
          // Lands below the sticky jump bar rather than underneath it.
          className="flex scroll-mt-16 flex-col gap-2 sm:gap-3"
        >
          {group.name && (
            <h2 className="font-display text-xs font-semibold uppercase tracking-wide text-muted-foreground sm:text-sm">
              {group.name}
            </h2>
          )}
          <ul className="flex flex-col gap-2 sm:gap-3">
            {group.items.map((item) => (
              <li key={item.id}>
                {orderingOpen ? (
                  <button
                    type="button"
                    onClick={() => setSelected(item)}
                    // min-h-14 (56px): a reliable tap target even for a one-line item.
                    className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left shadow-sm transition-colors hover:bg-surface-selected sm:gap-4 sm:px-6 sm:py-5"
                  >
                    <ItemText item={item} />
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground sm:size-5" />
                  </button>
                ) : (
                  <div className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 sm:gap-4 sm:px-6 sm:py-5">
                    <ItemText item={item} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function ItemText({ item }: { item: PublicMenuItem }) {
  return (
    <span className="flex min-w-0 flex-col gap-0.5 sm:gap-1">
      <span className="font-display text-base font-semibold tracking-snug text-heading sm:text-lg">
        {item.public_name}
      </span>
      {item.public_description && (
        <span className="text-sm leading-snug text-muted-foreground">{item.public_description}</span>
      )}
    </span>
  );
}
