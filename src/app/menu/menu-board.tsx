"use client";

import { useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { PublicMenuItem } from "@/lib/db-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/** Picker values for "All" and the unsectioned bucket — sentinels no real section name would use. */
const SHOW_ALL = "__all__";
const UNSECTIONED = "__unsectioned__";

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
  // Which section the list is showing. Kept here (not in the list view) so it survives a trip
  // through the order form and back.
  const [show, setShow] = useState<string>(SHOW_ALL);
  const listTop = useRef<HTMLDivElement>(null);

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

  // One picker option per group. Unsectioned items (last, no heading) are reachable as
  // "Everything else", the same name the admin sees for that bucket.
  const keyOf = (g: { name: string | null }) => g.name ?? UNSECTIONED;
  const picked = groups.some((g) => keyOf(g) === show) ? show : SHOW_ALL; // section may have gone
  const visible = picked === SHOW_ALL ? groups : groups.filter((g) => keyOf(g) === picked);
  const pickedLabel =
    picked === SHOW_ALL
      ? "All"
      : (groups.find((g) => keyOf(g) === picked)?.name ?? "Everything else");

  function choose(value: string) {
    setShow(value);
    // If the visitor had scrolled down, bring them back to the top of the list, so the choice
    // starts at its first item rather than somewhere in the middle of it.
    const el = listTop.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    if (window.scrollY > top) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
    }
  }

  return (
    <div ref={listTop} className="flex flex-col gap-6 sm:gap-8">
      {/* Section picker: All, or one section at a time. It reads as the page's heading — the
          current choice in the display face with a chevron, on a soft tint — rather than a form
          field, and in a single-section view it IS that section's header. Sticky, so it's
          always at hand on a long menu.

          Underneath it's still a native select, laid invisibly over the visible label: phones
          open their own picker, and its 16px text keeps iOS from zooming in on tap. Focus and
          hover are drawn on the label (peer-*), since the select itself can't be seen. Only
          shown when there's more than one group to choose between. */}
      {groups.length > 1 && (
        <div className="sticky top-0 z-10 -mx-4 -mt-2 bg-background/95 px-4 py-2 backdrop-blur-[10px] sm:-mx-6 sm:px-6">
          {/* Centred under the page title, and wide enough to read as a control, not a word. */}
          <div className="relative mx-auto flex w-fit max-w-full">
            <select
              aria-label="Menu section"
              value={picked}
              onChange={(e) => choose(e.target.value)}
              className="peer absolute inset-0 z-10 h-full w-full cursor-pointer appearance-none text-base opacity-0"
            >
              <option value={SHOW_ALL}>All</option>
              {groups.map((g) => (
                <option key={keyOf(g)} value={keyOf(g)}>
                  {g.name ?? "Everything else"}
                </option>
              ))}
            </select>
            <span
              aria-hidden
              // Label centred; the chevron sits on the right edge. Equal padding both sides
              // (room for the chevron) keeps the label truly centred.
              className="relative inline-flex min-h-11 min-w-56 max-w-full items-center justify-center rounded-lg bg-surface-selected px-10 py-1.5 font-display text-lg font-semibold tracking-snug text-heading transition-colors peer-hover:bg-[var(--lavender-100)] peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50"
            >
              <span className="truncate">{pickedLabel}</span>
              <ChevronDown className="absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            </span>
          </div>
        </div>
      )}

      {visible.map((group, gi) => (
        <section key={group.name ?? `unsectioned-${gi}`} className="flex flex-col gap-2 sm:gap-3">
          {/* Section names are headings in the All view. Viewing one section, the pinned picker
              already names it, so the heading would only repeat it. */}
          {picked === SHOW_ALL && group.name && (
            <h2 className="font-display text-lg font-semibold tracking-snug text-heading sm:text-xl">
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
