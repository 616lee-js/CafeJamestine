"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import {
  BAG_STATUSES,
  type BagStatus,
  type CoffeeBag,
  type CoffeeBagStatusEvent,
} from "@/lib/db-types";
import { bagCountsByStatus, daysRested, priceRange } from "@/lib/compute";
import { DateField, MoneyField, TextareaField, ViewRow } from "@/components/fields";
import { formatMoney } from "@/lib/format";
import { ActionButton } from "@/components/action-button";
import { EditPanel } from "@/components/edit-panel";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/section-heading";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const latestStatus = (events: CoffeeBagStatusEvent[]): BagStatus | null => {
  if (events.length === 0) return null;
  return [...events].sort(
    (a, b) => new Date(b.changed_at).getTime() - new Date(a.changed_at).getTime(),
  )[0].status;
};

export function BagsSection({ coffeeId }: { coffeeId: string }) {
  const [bags, setBags] = useState<CoffeeBag[]>([]);
  const [events, setEvents] = useState<Record<string, CoffeeBagStatusEvent[]>>({});
  const [newBagId, setNewBagId] = useState<string | null>(null);
  const [open, setOpen] = useState(true);

  async function load() {
    const supabase = createClient();
    const { data: bagRows } = await supabase
      .from("coffee_bags")
      .select("*")
      .eq("coffee_id", coffeeId)
      .order("created_at", { ascending: false });
    const list = (bagRows ?? []) as CoffeeBag[];
    setBags(list);
    if (list.length) {
      const { data: evRows } = await supabase
        .from("coffee_bag_status_events")
        .select("*")
        .in("coffee_bag_id", list.map((b) => b.id))
        .order("changed_at", { ascending: true });
      const grouped: Record<string, CoffeeBagStatusEvent[]> = {};
      for (const e of (evRows ?? []) as CoffeeBagStatusEvent[]) {
        (grouped[e.coffee_bag_id] ??= []).push(e);
      }
      setEvents(grouped);
    } else {
      setEvents({});
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coffeeId]);

  // Keep bag.status synced to the latest event (so coffee-level rollups stay correct).
  async function syncStatus(bagId: string, evs: CoffeeBagStatusEvent[]) {
    const latest = latestStatus(evs);
    if (!latest) return;
    const supabase = createClient();
    await supabase.from("coffee_bags").update({ status: latest }).eq("id", bagId);
    setBags((prev) => prev.map((b) => (b.id === bagId ? { ...b, status: latest } : b)));
  }

  async function addBag() {
    const supabase = createClient();
    // New bag opens directly in edit; the user sets status + effective date in the log.
    const { data, error } = await supabase
      .from("coffee_bags")
      .insert({ coffee_id: coffeeId, status: "resting" })
      .select("id")
      .single();
    if (error || !data) return toast.error(error?.message ?? "Add failed");
    setNewBagId(data.id);
    load();
  }

  // Auto-resting: a roast date implies resting begins then. Create the first resting event at
  // the roast date if none, else move the earliest resting event to match.
  async function ensureRestingAtRoast(bagId: string, roastDate: string | null) {
    if (!roastDate) return;
    const iso = new Date(`${roastDate}T00:00:00`).toISOString();
    const supabase = createClient();
    const resting = (events[bagId] ?? [])
      .filter((e) => e.status === "resting")
      .sort((a, b) => new Date(a.changed_at).getTime() - new Date(b.changed_at).getTime());
    if (resting.length === 0) {
      await supabase
        .from("coffee_bag_status_events")
        .insert({ coffee_bag_id: bagId, status: "resting", changed_at: iso });
    } else if (resting[0].changed_at !== iso) {
      await supabase
        .from("coffee_bag_status_events")
        .update({ changed_at: iso })
        .eq("id", resting[0].id);
    }
  }

  async function saveBag(id: string, patch: Partial<CoffeeBag>) {
    const supabase = createClient();
    const { error } = await supabase.from("coffee_bags").update(patch).eq("id", id);
    if (error) return toast.error(`Save failed: ${error.message}`);
    setBags((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
    if ("roast_date" in patch) {
      await ensureRestingAtRoast(id, patch.roast_date ?? null);
      load();
    }
  }

  async function deleteBag(id: string) {
    const supabase = createClient();
    const { error } = await supabase.from("coffee_bags").delete().eq("id", id);
    if (error) {
      return toast.error(
        error.message.toLowerCase().includes("foreign key")
          ? "Can't delete: this bag has sessions (history preserved)."
          : `Delete failed: ${error.message}`,
      );
    }
    setBags((prev) => prev.filter((b) => b.id !== id));
  }

  async function addEvent(bagId: string, status: BagStatus, changedAtISO: string) {
    const supabase = createClient();
    const { error } = await supabase
      .from("coffee_bag_status_events")
      .insert({ coffee_bag_id: bagId, status, changed_at: changedAtISO });
    if (error) return toast.error(error.message);
    const evs = [...(events[bagId] ?? []), { id: "tmp", coffee_bag_id: bagId, status, changed_at: changedAtISO } as CoffeeBagStatusEvent];
    await syncStatus(bagId, evs);
    load();
  }

  async function updateEvent(bagId: string, eventId: string, patch: Partial<CoffeeBagStatusEvent>) {
    const supabase = createClient();
    const { error } = await supabase.from("coffee_bag_status_events").update(patch).eq("id", eventId);
    if (error) return toast.error(error.message);
    const evs = (events[bagId] ?? []).map((e) => (e.id === eventId ? { ...e, ...patch } : e));
    setEvents((prev) => ({ ...prev, [bagId]: evs }));
    await syncStatus(bagId, evs);
  }

  async function deleteEvent(bagId: string, eventId: string) {
    const supabase = createClient();
    const { error } = await supabase.from("coffee_bag_status_events").delete().eq("id", eventId);
    if (error) return toast.error(error.message);
    const evs = (events[bagId] ?? []).filter((e) => e.id !== eventId);
    setEvents((prev) => ({ ...prev, [bagId]: evs }));
    await syncStatus(bagId, evs);
  }

  const counts = bagCountsByStatus(bags);
  const range = priceRange(bags);
  // e.g. "2 bags · 1 active, 1 frozen · $24.00–$26.00"
  const summary = [
    `${bags.length} bag${bags.length === 1 ? "" : "s"}`,
    BAG_STATUSES.filter((s) => counts[s] > 0)
      .map((s) => `${counts[s]} ${s}`)
      .join(", "),
    range
      ? range.min === range.max
        ? formatMoney(range.min)
        : `${formatMoney(range.min)}–${formatMoney(range.max)}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="flex flex-col gap-3">
      <SectionHeading
        open={open}
        onToggle={() => setOpen((o) => !o)}
        controls="coffee-bags"
        action={
          <Button size="sm" variant="outline" onClick={addBag}>
            <Plus />
            Add bag
          </Button>
        }
      >
        Bags
      </SectionHeading>

      {open && (
        <div id="coffee-bags" className="flex flex-col gap-3">
          {bags.length === 0 ? (
            <p className="text-sm text-muted-foreground">No bags yet.</p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">{summary}</p>
              <ul className="overflow-hidden rounded-xl border border-border bg-card">
                {bags.map((bag, i) => (
                  <BagCard
                    key={bag.id}
                    bag={bag}
                    ruled={i > 0}
                    events={events[bag.id] ?? []}
                    initialEditing={bag.id === newBagId}
                    onSave={saveBag}
                    onDelete={deleteBag}
                    onAddEvent={addEvent}
                    onUpdateEvent={updateEvent}
                    onDeleteEvent={deleteEvent}
                  />
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function BagCard({
  bag,
  ruled,
  events,
  initialEditing = false,
  onSave,
  onDelete,
  onAddEvent,
  onUpdateEvent,
  onDeleteEvent,
}: {
  bag: CoffeeBag;
  /** Every bag after the first is ruled off from the one above. */
  ruled: boolean;
  events: CoffeeBagStatusEvent[];
  initialEditing?: boolean;
  onSave: (id: string, patch: Partial<CoffeeBag>) => void;
  onDelete: (id: string) => void;
  onAddEvent: (bagId: string, status: BagStatus, iso: string) => void;
  onUpdateEvent: (bagId: string, eventId: string, patch: Partial<CoffeeBagStatusEvent>) => void;
  onDeleteEvent: (bagId: string, eventId: string) => void;
}) {
  const [open, setOpen] = useState(initialEditing);
  const [editing, setEditing] = useState(initialEditing);
  const [draft, setDraft] = useState<Partial<CoffeeBag>>(bag);

  // add-status controls
  const [newStatus, setNewStatus] = useState<BagStatus>(bag.status);
  const [newAt, setNewAt] = useState(toLocalInput(new Date()));

  const rested = daysRested(bag.roast_date, events);
  const ordered = [...events].sort(
    (a, b) => new Date(a.changed_at).getTime() - new Date(b.changed_at).getTime(),
  );

  function startEdit() {
    setDraft(bag);
    setEditing(true);
    setOpen(true);
  }
  function save() {
    onSave(bag.id, {
      roast_date: draft.roast_date ?? null,
      price: draft.price ?? null,
      notes: draft.notes ?? null,
    });
    setEditing(false);
  }

  const description = [
    bag.price != null ? formatMoney(bag.price) : null,
    rested != null ? `${rested} days rested` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className={cn("flex flex-col", ruled && "border-t border-rule-faint")}>
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3">
        <div className="flex min-w-0 flex-col">
          <span className="text-[15px] font-semibold text-heading">
            {bag.roast_date ? `Roasted ${bag.roast_date}` : "No roast date"}
          </span>
          {description && (
            <span className="text-[13px] text-muted-foreground">{description}</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {/* Quick status change — logs an event at now, exactly like the timeline below,
              so days-rested stays derived from the same source. The current status is the
              highlighted segment, so the row needs no separate status badge. */}
          <div
            role="group"
            aria-label="Bag status"
            className="inline-flex overflow-hidden rounded-lg border border-border bg-card"
          >
            {BAG_STATUSES.map((s, i) => (
              <button
                key={s}
                type="button"
                aria-pressed={s === bag.status}
                disabled={s === bag.status}
                onClick={() => onAddEvent(bag.id, s, new Date().toISOString())}
                className={cn(
                  "h-7 px-2.5 text-xs font-medium transition-colors",
                  i > 0 && "border-l border-border",
                  s === bag.status
                    ? "bg-primary text-primary-foreground"
                    : "text-body hover:bg-surface-selected",
                )}
              >
                {s}
              </button>
            ))}
          </div>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8"
            aria-expanded={open}
            aria-label={open ? "Hide details" : "Details"}
            onClick={() => setOpen((o) => !o)}
          >
            <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
          </Button>
        </div>
      </div>

      {open && (
        <div className="flex flex-col gap-5 border-t border-rule-faint p-4">
          {/* Scalars: view / edit */}
          {!editing ? (
            <div className="flex flex-col gap-2">
              <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                <ViewRow label="Roast date" value={bag.roast_date} />
                <ViewRow label="Price" value={bag.price != null ? formatMoney(bag.price) : undefined} />
                <ViewRow label="Total days rested" value={rested ?? undefined} />
              </div>
              <ViewRow label="Notes" value={bag.notes} prose />
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={startEdit}>
                  <Pencil className="size-4" />
                  Edit
                </Button>
                <ActionButton
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  confirm={{ title: "Delete this bag?", confirmLabel: "Delete" }}
                  onAction={() => onDelete(bag.id)}
                >
                  <Trash2 className="size-4" />
                  Delete bag
                </ActionButton>
              </div>
            </div>
          ) : (
            <EditPanel onCancel={() => setEditing(false)} onSave={save}>
              <div className="grid gap-4 sm:grid-cols-2">
                <DateField
                  label="Roast date"
                  defaultValue={draft.roast_date ?? null}
                  onCommit={(v) => setDraft((d) => ({ ...d, roast_date: v }))}
                />
                <MoneyField
                  label="Price"
                  defaultValue={draft.price ?? null}
                  onCommit={(v) => setDraft((d) => ({ ...d, price: v }))}
                />
              </div>
              <TextareaField
                label="Notes"
                defaultValue={draft.notes ?? null}
                onCommit={(v) => setDraft((d) => ({ ...d, notes: v }))}
              />
            </EditPanel>
          )}

          {/* Status timeline */}
          <div className="flex flex-col gap-2 rounded-lg bg-muted/40 p-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Status timeline
            </span>
            {/* roast_date anchor: display-only, not a status event */}
            <div className="text-sm text-muted-foreground">
              {bag.roast_date ? `Roasted — ${bag.roast_date}` : "Roast date not set"}
            </div>
            {ordered.map((e) => (
              <div key={e.id} className="flex flex-wrap items-center gap-2">
                <Select
                  value={e.status}
                  onValueChange={(v) =>
                    onUpdateEvent(bag.id, e.id, { status: v as BagStatus })
                  }
                >
                  <SelectTrigger className="h-9 w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BAG_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <input
                  type="datetime-local"
                  value={toLocalInput(new Date(e.changed_at))}
                  onChange={(ev) =>
                    onUpdateEvent(bag.id, e.id, {
                      changed_at: new Date(ev.target.value).toISOString(),
                    })
                  }
                  className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 text-destructive"
                  onClick={() => onDeleteEvent(bag.id, e.id)}
                  aria-label="Delete event"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
            {/* add a status event */}
            <div className="flex flex-wrap items-end gap-2 border-t border-border pt-2">
              <Select value={newStatus} onValueChange={(v) => setNewStatus(v as BagStatus)}>
                <SelectTrigger className="h-9 w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BAG_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <input
                type="datetime-local"
                value={newAt}
                onChange={(e) => setNewAt(e.target.value)}
                className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onAddEvent(bag.id, newStatus, new Date(newAt).toISOString())}
              >
                <Plus className="size-4" />
                Add status
              </Button>
            </div>
          </div>
        </div>
      )}
    </li>
  );
}
