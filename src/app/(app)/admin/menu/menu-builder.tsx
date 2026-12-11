"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  Coffee,
  Eye,
  GlassWater,
  ExternalLink,
  GripVertical,
  Leaf,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { MenuItem, MenuItemType, MenuSection } from "@/lib/db-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { actionError, thrownMessage } from "@/lib/action-result";
import { ActionButton } from "@/components/action-button";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import {
  createMenuItem,
  createMenuSection,
  deleteMenuItem,
  deleteMenuSection,
  moveMenuSection,
  renameMenuSection,
  setMenuOrder,
  updateMenuItem,
} from "../actions";

export type SourceOption = { id: string; label: string; meta: string | null };

/**
 * The whole card is the drag handle, so a press that lands on one of the card's own controls
 * (section picker, Edit, delete) must stay a press on that control. Anything interactive other
 * than the card itself opts out.
 */
const CONTROLS = "button, a, input, textarea, select, [role='combobox'], [role='menuitem'], [data-no-drag]";
function startsOnControl(event: { target: EventTarget | null; currentTarget: EventTarget | null }) {
  const hit = (event.target as Element | null)?.closest?.(CONTROLS);
  return !!hit && hit !== event.currentTarget;
}

/** Mouse: press anywhere on a card and move a few pixels. */
class CardMouseSensor extends MouseSensor {
  static activators: typeof MouseSensor.activators = [
    {
      eventName: "onMouseDown",
      handler: (event, ...rest) =>
        !startsOnControl(event) && MouseSensor.activators[0].handler(event, ...rest),
    },
  ];
}

/**
 * Touch: press and HOLD. A delay rather than a distance, so an ordinary swipe across the cards
 * still scrolls the page on the iPad; the card only lifts once the finger has rested on it.
 */
class CardTouchSensor extends TouchSensor {
  static activators: typeof TouchSensor.activators = [
    {
      eventName: "onTouchStart",
      handler: (event, ...rest) =>
        !startsOnControl(event) && TouchSensor.activators[0].handler(event, ...rest),
    },
  ];
}

/** Wide enough for the item panel to sit beside the list instead of replacing the row. */
const WIDE = "(min-width: 60rem)";
function useIsWide() {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(WIDE);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

const TYPE_LABEL: Record<MenuItemType, string> = {
  coffee: "Coffee",
  specialty: "Specialty",
  inventory: "Inventory",
};

/** The id of whatever this menu item points at, whichever of the three types it is. */
function sourceIdOf(item: MenuItem): string {
  if (item.item_type === "coffee") return item.coffee_id ?? "";
  if (item.item_type === "specialty") return item.recipe_id ?? "";
  return item.inventory_item_id ?? "";
}

/** The value a Select uses for "no section"; Radix cannot hold an empty-string value. */
const NO_SECTION = "__none__";

/**
 * Runs a server action and SHOWS the failure.
 *
 * Every action call in this file used to be a bare `onClick={() => action()}` or an
 * `await` in a try/finally with no catch, so a rejected action produced an unhandled
 * promise and absolutely nothing on screen — the row simply did not change. ActionButton
 * does this properly for the destructive buttons; this is the same courtesy for the rest.
 */
async function run(fn: () => Promise<unknown>, failure: string) {
  try {
    const err = actionError(await fn());
    if (err) {
      toast.error(err);
      return false;
    }
    return true;
  } catch (e) {
    toast.error(thrownMessage(e, failure));
    return false;
  }
}

type Group = { section: MenuSection | null; items: MenuItem[] };

/** Droppable id for the trailing "Everything else" bucket, which has no section row. */
const UNSECTIONED = "__unsectioned__";

/**
 * Which container an item is displayed in. An item pointing at a section that no longer exists
 * counts as unsectioned, matching groupItems — otherwise a stale pointer would make the item
 * vanish from the rebuilt order instead of falling into the bucket.
 */
function containerOf(item: MenuItem, sections: MenuSection[]): string {
  const id = item.menu_section_id;
  if (!id) return UNSECTIONED;
  return sections.some((s) => s.id === id) ? id : UNSECTIONED;
}

/**
 * Items grouped the way the public menu groups them: sections in the admin's order, then the
 * unsectioned items in a trailing bucket. The bucket only appears when something is in it, so
 * a fully-filed menu shows no stray heading.
 */
function groupItems(items: MenuItem[], sections: MenuSection[]): Group[] {
  const groups: Group[] = sections.map((s) => ({
    section: s,
    items: items.filter((i) => i.menu_section_id === s.id),
  }));
  const loose = items.filter(
    (i) => i.menu_section_id === null || !sections.some((s) => s.id === i.menu_section_id),
  );
  if (loose.length > 0) groups.push({ section: null, items: loose });
  return groups;
}

// One persistent menu, edited over time. Follows the app's view/edit model: rows read flat on
// paper, editing is an explicit lavender panel.
export function MenuBuilder({
  items,
  sections,
  coffees,
  specialties,
  inventory,
  sourceLabels,
}: {
  items: MenuItem[];
  sections: MenuSection[];
  coffees: SourceOption[];
  specialties: SourceOption[];
  inventory: SourceOption[];
  sourceLabels: Record<string, string>;
}) {
  const optionsFor = (t: MenuItemType) =>
    t === "coffee" ? coffees : t === "specialty" ? specialties : inventory;
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [adding, setAdding] = useState<MenuItemType | null>(null);
  const [sourceId, setSourceId] = useState<string>("");
  // The item open for editing. On a wide screen it opens in the panel beside the list (with
  // what it links to); on a narrow one it replaces its row, as before.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const wide = useIsWide();

  // Drag is optimistic: the list reorders under the finger and the write follows.
  //
  // `items` arrives fresh on every server render, so the local copy has to resynchronise to
  // server truth after each save — and after a FAILED one, which is how a rejected reorder
  // snaps back. This is React's adjust-state-during-render pattern rather than an effect:
  // setState inside useEffect would cascade an extra render pass on every server update, and
  // the lint rule rightly rejects it.
  const [ordered, setOrdered] = useState(items);
  const [syncedTo, setSyncedTo] = useState(items);
  if (syncedTo !== items) {
    setSyncedTo(items);
    setOrdered(items);
  }
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const sensors = useSensors(
    // Mouse: a few pixels of movement before a drag starts, so a plain click still opens the
    // item. Touch: a short press-and-hold, so a swipe still scrolls.
    useSensor(CardMouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(CardTouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // The add dropdown offers only what is NOT already on the menu. Read from `items` (server
  // truth), so an item drops out of the list as soon as its add has been saved.
  const onMenu = new Set(
    items
      .filter((i) => i.item_type === adding)
      .map(sourceIdOf)
      .filter((v) => v !== ""),
  );
  const allOptions = adding ? optionsFor(adding) : [];
  const options = allOptions.filter((o) => !onMenu.has(o.id));
  const groups = groupItems(ordered, sections);
  const containerIds = [...sections.map((sec) => sec.id), UNSECTIONED];

  /**
   * Resolves the drop into a whole new list, then persists every position in one call.
   *
   * `over` is either another item (drop between rows) or a container (drop into an empty
   * section). Positions are recomputed across the entire menu rather than patched locally,
   * because section order participates in the final sequence — a local patch would leave two
   * sections interleaved.
   */
  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setDraggingId(null);
    if (!over || active.id === over.id) return;

    const moving = ordered.find((i) => i.id === active.id);
    if (!moving) return;

    const overItem = ordered.find((i) => i.id === over.id);
    const target = overItem ? containerOf(overItem, sections) : String(over.id);
    if (!containerIds.includes(target)) return;

    const without = ordered.filter((i) => i.id !== active.id);
    const targetList = without.filter((i) => containerOf(i, sections) === target);
    const index = overItem
      ? Math.max(0, targetList.findIndex((i) => i.id === overItem.id))
      : targetList.length;

    const next: MenuItem[] = [];
    for (const cid of containerIds) {
      const list = without.filter((i) => containerOf(i, sections) === cid);
      if (cid === target) {
        list.splice(index, 0, {
          ...moving,
          menu_section_id: cid === UNSECTIONED ? null : cid,
        });
      }
      // Normalise as we go: an item in the bucket because its section was deleted gets its
      // stale pointer cleared rather than carried forward.
      for (const it of list) {
        next.push({ ...it, menu_section_id: cid === UNSECTIONED ? null : cid });
      }
    }

    setOrdered(next);
    void (async () => {
      const saved = await run(
        () =>
          setMenuOrder(
            next.map((it, i) => ({
              id: it.id,
              position: i + 1,
              menu_section_id: it.menu_section_id,
            })),
          ),
        "Could not save the new order.",
      );
      // Put the list back the way the server still has it, so what is on screen is never a
      // reorder that did not actually persist.
      if (!saved) setOrdered(items);
    })();
  }

  const selected = ordered.find((i) => i.id === selectedId) ?? null;
  const showPane = wide && mode === "edit";

  return (
    <div
      className={cn(
        "flex flex-col gap-6",
        showPane
          ? // The panel gets a real working width; the list takes whatever is left.
            "grid grid-cols-[minmax(0,1fr)_minmax(18rem,26rem)] items-start gap-8"
          : "max-w-[var(--detail-measure)]",
      )}
    >
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl">Menu</h1>
          <p className="text-sm text-muted-foreground">
            What visitors see at <span className="font-mono">/menu</span>. Presence on the menu
            is availability — remove an item to take it off.
          </p>
        </div>

        {/* Edit vs. preview: the edit view shows the machinery, the preview shows the menu. */}
        <div className="flex items-center gap-1 rounded-full border border-border bg-surface-sunken p-1">
          <Button
            size="sm"
            variant={mode === "edit" ? "default" : "ghost"}
            aria-pressed={mode === "edit"}
            onClick={() => setMode("edit")}
          >
            <Pencil />
            Edit
          </Button>
          <Button
            size="sm"
            variant={mode === "preview" ? "default" : "ghost"}
            aria-pressed={mode === "preview"}
            onClick={() => setMode("preview")}
          >
            <Eye />
            Preview
          </Button>
        </div>
      </div>

      {mode === "preview" ? (
        <MenuPreview groups={groups} />
      ) : (
        <>
          <SectionManager sections={sections} items={ordered} />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={adding === "coffee" ? "default" : "outline"}
              onClick={() => {
                setAdding(adding === "coffee" ? null : "coffee");
                setSourceId("");
              }}
            >
              <Coffee />
              Add coffee
            </Button>
            <Button
              size="sm"
              variant={adding === "specialty" ? "default" : "outline"}
              onClick={() => {
                setAdding(adding === "specialty" ? null : "specialty");
                setSourceId("");
              }}
            >
              <GlassWater />
              Add specialty
            </Button>
            <Button
              size="sm"
              variant={adding === "inventory" ? "default" : "outline"}
              onClick={() => {
                setAdding(adding === "inventory" ? null : "inventory");
                setSourceId("");
              }}
            >
              <Leaf />
              Add from inventory
            </Button>
          </div>

          {adding && (
            <AddPanel
              itemType={adding}
              options={options}
              allAdded={allOptions.length > 0 && options.length === 0}
              sections={sections}
              sourceId={sourceId}
              setSourceId={setSourceId}
              onDone={() => {
                setAdding(null);
                setSourceId("");
              }}
            />
          )}

          {ordered.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[var(--slate-300)] bg-surface-sunken p-8 text-center text-sm text-muted-foreground">
              Nothing on the menu yet.
            </p>
          ) : (
            <DndContext
              sensors={sensors}
              // closestCorners, not closestCenter: with several lists stacked vertically it is
              // what reliably picks the list the pointer is actually over.
              collisionDetection={closestCorners}
              modifiers={[restrictToVerticalAxis]}
              onDragStart={(e: DragStartEvent) => setDraggingId(String(e.active.id))}
              onDragCancel={() => setDraggingId(null)}
              onDragEnd={handleDragEnd}
            >
              <div className="flex flex-col gap-6">
                {groups.map((g) => {
                  const containerId = g.section?.id ?? UNSECTIONED;
                  return (
                    <section key={containerId} className="flex flex-col gap-2">
                      <h2 className="eyebrow">{g.section?.name ?? "Everything else"}</h2>
                      <SortableContext
                        id={containerId}
                        items={g.items.map((i) => i.id)}
                        strategy={verticalListSortingStrategy}
                      >
                        <GroupDropZone id={containerId} empty={g.items.length === 0}>
                          {g.items.map((item) => (
                            <SortableRow
                              key={item.id}
                              item={item}
                              sections={sections}
                              sourceLabel={sourceLabels[item.id]}
                              selected={selectedId === item.id}
                              inline={!wide && selectedId === item.id}
                              onSelect={() => setSelectedId(item.id)}
                              editPanel={
                                <EditPanel
                                  item={item}
                                  sections={sections}
                                  options={optionsFor(item.item_type)}
                                  onDone={() => setSelectedId(null)}
                                />
                              }
                            />
                          ))}
                        </GroupDropZone>
                      </SortableContext>
                    </section>
                  );
                })}
              </div>

              {/* What follows the finger. Without it the row only shifts on drop, which reads
                  as nothing happening on a touch screen. */}
              <DragOverlay>
                {draggingId ? (
                  <div className="rounded-lg border border-primary bg-card p-4 shadow-md">
                    <span className="font-medium text-heading">
                      {ordered.find((i) => i.id === draggingId)?.public_name}
                    </span>
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          )}
        </>
      )}
    </div>

      {/* The right-hand panel: the open item's editor, and what it links to. Sticky, so it
          stays in view while the list scrolls. */}
      {showPane && (
        <aside className="sticky top-[calc(var(--topbar-height)+1.5rem)] flex min-w-0 flex-col gap-4">
          {selected ? (
            <>
              <EditPanel
                key={selected.id}
                item={selected}
                sections={sections}
                options={optionsFor(selected.item_type)}
                onDone={() => setSelectedId(null)}
              />
              <LinkedSource key={`${selected.item_type}:${sourceIdOf(selected)}`} item={selected} />
            </>
          ) : (
            <div className="flex min-h-60 items-center justify-center rounded-2xl border border-dashed border-[var(--slate-300)] bg-surface-sunken p-6 text-center">
              <p className="text-sm text-muted-foreground">
                Select an item to edit it and see what it links to.
              </p>
            </div>
          )}
        </aside>
      )}
    </div>
  );
}

/**
 * A read-only rendering of the menu as visitors meet it — grouped, in order, off-menu items
 * absent. It approximates /menu rather than importing MenuBoard: MenuBoard is the ordering
 * surface, and a preview that can place real orders would be a trap.
 */
function MenuPreview({ groups }: { groups: Group[] }) {
  const live = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => i.is_on_menu) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        How <span className="font-mono">/menu</span> reads to a visitor. Off-menu items are
        hidden here, as they are there. Nothing on this page places an order.
      </p>

      <div className="rounded-2xl border border-border bg-surface-sunken p-6">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
          <header className="flex flex-col items-center gap-3 text-center">
            <Logo size={56} />
            <h2 className="text-4xl leading-[1.05] tracking-tight">Café Jamestine</h2>
            <p className="text-base text-muted-foreground">
              Pick something and we&apos;ll get it going.
            </p>
          </header>

          {live.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[var(--slate-300)] bg-surface-sunken p-8 text-center text-sm text-muted-foreground">
              Nothing on the menu just yet.
            </p>
          ) : (
            <div className="flex flex-col gap-8">
              {live.map((g) => (
                <section key={g.section?.id ?? "unsectioned"} className="flex flex-col gap-3">
                  {g.section && (
                    <h3 className="font-display text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      {g.section.name}
                    </h3>
                  )}
                  <ul className="flex flex-col gap-3">
                    {g.items.map((item) => (
                      <li
                        key={item.id}
                        className="flex w-full items-center justify-between gap-4 rounded-xl border border-border bg-card px-6 py-5 shadow-sm"
                      >
                        <span className="flex min-w-0 flex-col gap-1">
                          <span className="font-display text-lg font-semibold tracking-snug text-heading">
                            {item.public_name}
                          </span>
                          {item.public_description && (
                            <span className="text-sm text-muted-foreground">
                              {item.public_description}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SectionManager({ sections, items }: { sections: MenuSection[]; items: MenuItem[] }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-surface-sunken p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="eyebrow">Sections</span>
        <Button size="xs" variant="ghost" onClick={() => setAdding((v) => !v)}>
          <Plus />
          New section
        </Button>
      </div>

      {adding && (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
            placeholder="Pour-overs"
            className="h-9 w-48"
            autoFocus
          />
          <Button
            size="sm"
            disabled={busy || name.trim() === ""}
            onClick={async () => {
              setBusy(true);
              const created = await run(
                () => createMenuSection(name),
                "Could not create that section.",
              );
              setBusy(false);
              if (created) {
                setName("");
                setAdding(false);
              }
            }}
          >
            Add
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setAdding(false)} disabled={busy}>
            Cancel
          </Button>
        </div>
      )}

      {sections.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No sections yet — every item sits in one ungrouped list.
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {sections.map((s, i) => (
            <li
              key={s.id}
              className="flex items-center justify-between gap-2 rounded-md bg-card px-3 py-1.5"
            >
              {renamingId === s.id ? (
                <RenameRow section={s} onDone={() => setRenamingId(null)} />
              ) : (
                <>
                  <span className="flex min-w-0 items-baseline gap-2">
                    <span className="truncate text-sm font-medium text-heading">{s.name}</span>
                    {/* The count makes "I made a section and nothing happened" legible. */}
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                      {items.filter((i) => i.menu_section_id === s.id).length} items
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={i === 0}
                      aria-label="Move section up"
                      onClick={() => run(() => moveMenuSection(s.id, -1), "Could not reorder.")}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={i === sections.length - 1}
                      aria-label="Move section down"
                      onClick={() => run(() => moveMenuSection(s.id, 1), "Could not reorder.")}
                    >
                      <ArrowDown />
                    </Button>
                    <Button variant="ghost" size="xs" onClick={() => setRenamingId(s.id)}>
                      Rename
                    </Button>
                    <ActionButton
                      variant="ghost"
                      size="icon-sm"
                      className="text-destructive"
                      confirm={{
                        title: `Delete the “${s.name}” section?`,
                        description:
                          "Its items stay on the menu and move to “Everything else”. Only the grouping is removed.",
                        confirmLabel: "Delete section",
                      }}
                      onAction={() => deleteMenuSection(s.id)}
                    >
                      <Trash2 />
                    </ActionButton>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RenameRow({ section, onDone }: { section: MenuSection; onDone: () => void }) {
  const [name, setName] = useState(section.name);
  const [busy, setBusy] = useState(false);

  return (
    <span className="flex flex-1 flex-wrap items-center gap-2">
      <Input
        value={name}
        maxLength={120}
        onChange={(e) => setName(e.target.value)}
        className="h-9 w-48"
        autoFocus
      />
      <Button
        size="sm"
        disabled={busy || name.trim() === ""}
        onClick={async () => {
          setBusy(true);
          const renamed = await run(
            () => renameMenuSection(section.id, name),
            "Could not rename that section.",
          );
          setBusy(false);
          if (renamed) onDone();
        }}
      >
        Save
      </Button>
      <Button size="sm" variant="ghost" onClick={onDone} disabled={busy}>
        Cancel
      </Button>
    </span>
  );
}

function SectionField({
  id,
  value,
  onChange,
  sections,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  sections: MenuSection[];
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Section</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} size="touch" className="w-full">
          <SelectValue placeholder="Everything else" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_SECTION}>Everything else</SelectItem>
          {sections.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function AddPanel({
  itemType,
  options,
  allAdded,
  sections,
  sourceId,
  setSourceId,
  onDone,
}: {
  itemType: MenuItemType;
  options: SourceOption[];
  /** Options exist, but every one is already on the menu. */
  allAdded: boolean;
  sections: MenuSection[];
  sourceId: string;
  setSourceId: (v: string) => void;
  onDone: () => void;
}) {
  const [name, setName] = useState("");
  const [section, setSection] = useState<string>(NO_SECTION);
  const [busy, setBusy] = useState(false);
  const picked = options.find((o) => o.id === sourceId);

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-edit-border bg-edit-surface p-6">
      <div className="flex flex-col gap-1.5">
        <Label>
          {itemType === "coffee"
            ? "Coffee (active only)"
            : itemType === "specialty"
              ? "Specialty drink recipe"
              : "Inventory item (in stock only)"}
        </Label>
        {options.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {allAdded
              ? itemType === "coffee"
                ? "Every active coffee is already on the menu."
                : itemType === "specialty"
                  ? "Every specialty-drink recipe is already on the menu."
                  : "Every in-stock inventory item is already on the menu."
              : itemType === "coffee"
                ? "No coffees have an active bag. Set a bag to active first."
                : itemType === "specialty"
                  ? "No specialty-drink recipes yet."
                  : "Nothing in Inventory is marked in stock."}
          </p>
        ) : (
          <Select
            value={sourceId}
            onValueChange={(v) => {
              setSourceId(v);
              if (name.trim() === "") setName(options.find((o) => o.id === v)?.label ?? "");
            }}
          >
            <SelectTrigger size="touch" className="w-full">
              <SelectValue placeholder="Select…" />
            </SelectTrigger>
            <SelectContent>
              {options.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.label}
                  {o.meta ? ` · ${o.meta}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {picked && (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="add-public-name">Menu name</Label>
            <Input
              id="add-public-name"
              value={name}
              maxLength={200}
              onChange={(e) => setName(e.target.value)}
              placeholder="What visitors see"
            />
          </div>
          <SectionField
            id="add-section"
            value={section}
            onChange={setSection}
            sections={sections}
          />
        </>
      )}

      <div className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={busy || !sourceId || name.trim() === ""}
          onClick={async () => {
            setBusy(true);
            const added = await run(
              () =>
                createMenuItem(
                  itemType,
                  sourceId,
                  name.trim(),
                  section === NO_SECTION ? null : section,
                ),
              "Could not add that item.",
            );
            setBusy(false);
            if (added) {
              setName("");
              onDone();
            }
          }}
        >
          <Plus />
          Add to menu
        </Button>
      </div>
    </div>
  );
}

/**
 * A section's drop target. It must be droppable in its own right, not merely a SortableContext,
 * or an EMPTY section could never receive anything — there would be no row inside it to drop
 * onto, which is exactly the case when you have just created one.
 */
function GroupDropZone({
  id,
  empty,
  children,
}: {
  id: string;
  empty: boolean;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <ul
      ref={setNodeRef}
      className={cn(
        "flex list-none flex-col gap-3 rounded-lg transition-colors",
        empty && "min-h-20 items-center justify-center border border-dashed border-[var(--slate-300)] bg-surface-sunken",
        isOver && "bg-surface-selected",
      )}
    >
      {empty ? (
        <li className="list-none px-4 py-6 text-sm text-muted-foreground">
          Drag an item here.
        </li>
      ) : (
        children
      )}
    </ul>
  );
}

/**
 * One menu item in the builder. The WHOLE card is the drag handle: press anywhere on it and
 * move (mouse), or press and hold (touch). Its own controls — section picker, Edit, delete —
 * stay ordinary controls, and a plain click opens the item.
 */
function SortableRow({
  item,
  sections,
  sourceLabel,
  selected,
  inline,
  onSelect,
  editPanel,
}: {
  item: MenuItem;
  sections: MenuSection[];
  sourceLabel: string;
  selected: boolean;
  /** Narrow screens: the editor replaces the row instead of opening in the side panel. */
  inline: boolean;
  onSelect: () => void;
  editPanel: React.ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id, disabled: inline });

  return (
    <li
      ref={setNodeRef}
      // Translate only — CSS.Transform would also scale the row to the drop target's size.
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("list-none", isDragging && "relative z-10 opacity-50")}
    >
      {inline ? (
        editPanel
      ) : (
        <ReadRow
          item={item}
          sections={sections}
          sourceLabel={sourceLabel}
          selected={selected}
          onSelect={onSelect}
          dragRef={setActivatorNodeRef}
          dragProps={{ ...attributes, ...listeners }}
        />
      )}
    </li>
  );
}

function ReadRow({
  item,
  sections,
  sourceLabel,
  selected,
  onSelect,
  dragRef,
  dragProps,
}: {
  item: MenuItem;
  sections: MenuSection[];
  sourceLabel: string;
  selected: boolean;
  onSelect: () => void;
  dragRef: (el: HTMLElement | null) => void;
  dragProps: React.HTMLAttributes<HTMLElement>;
}) {
  const [busy, setBusy] = useState(false);

  return (
    <div
      ref={dragRef}
      {...dragProps}
      aria-label={`${item.public_name}. Drag to reorder or move between sections.`}
      aria-current={selected ? "true" : undefined}
      // A click on the card itself opens it; clicks on its own controls do only what they say.
      onClick={(e) => {
        if (!startsOnControl(e)) onSelect();
      }}
      className={cn(
        // select-none + no touch callout: a press-and-hold is a drag here, not a text selection.
        "flex cursor-grab items-start justify-between gap-3 rounded-lg border bg-card p-4 select-none [-webkit-touch-callout:none] active:cursor-grabbing focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
        selected ? "border-primary bg-surface-selected" : "border-border hover:bg-muted/40",
      )}
    >
      {/* No longer the only place to grab — just a cue that the card moves. */}
      <GripVertical aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-heading">{item.public_name}</span>
          <Badge variant="secondary">{TYPE_LABEL[item.item_type]}</Badge>
          {!item.is_on_menu && <Badge tone="bag-finished">Off menu</Badge>}
        </div>
        {item.public_description && (
          <p className="text-sm text-muted-foreground">{item.public_description}</p>
        )}
        <p className="text-xs text-muted-foreground">Links to {sourceLabel}</p>
      </div>
      <div className="flex shrink-0 cursor-default items-center gap-1">
        {/* Filing an item is the common operation, so it belongs on the row itself. It used to
            live only inside the Edit panel, which meant grouping eight items took eight trips
            through a form — the reason sections looked like they did nothing. */}
        {sections.length > 0 && (
          <Select
            value={item.menu_section_id ?? NO_SECTION}
            disabled={busy}
            onValueChange={async (v) => {
              setBusy(true);
              await run(
                () => updateMenuItem(item.id, { menu_section_id: v === NO_SECTION ? null : v }),
                "Could not move that item.",
              );
              setBusy(false);
            }}
          >
            <SelectTrigger size="sm" className="w-40" aria-label="Section">
              <SelectValue placeholder="Everything else" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_SECTION}>Everything else</SelectItem>
              {sections.map((sec) => (
                <SelectItem key={sec.id} value={sec.id}>
                  {sec.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Button variant="outline" size="sm" onClick={onSelect}>
          <Pencil />
          Edit
        </Button>
        <ActionButton
          variant="ghost"
          size="icon-sm"
          className="text-destructive"
          confirm={{
            title: `Remove “${item.public_name}” from the menu?`,
            description: "Visitors will no longer see it. Past orders keep their record. This cannot be undone.",
            confirmLabel: "Remove",
          }}
          onAction={() => deleteMenuItem(item.id)}
        >
          <Trash2 />
        </ActionButton>
      </div>
    </div>
  );
}

function EditPanel({
  item,
  sections,
  options,
  onDone,
}: {
  item: MenuItem;
  sections: MenuSection[];
  options: SourceOption[];
  onDone: () => void;
}) {
  const [name, setName] = useState(item.public_name);
  const [description, setDescription] = useState(item.public_description ?? "");
  const [onMenu, setOnMenu] = useState(item.is_on_menu);
  const [section, setSection] = useState(item.menu_section_id ?? NO_SECTION);
  const [source, setSource] = useState(sourceIdOf(item));
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-edit-border bg-edit-surface p-6">
      <div className="flex items-center gap-3">
        <Badge tone="bag-resting">Editing</Badge>
        <span className="text-sm text-muted-foreground">
          Changes save when you press Save.
        </span>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`name-${item.id}`}>Menu name</Label>
        <Input
          id={`name-${item.id}`}
          value={name}
          maxLength={200}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`desc-${item.id}`}>Menu description</Label>
        <Textarea
          id={`desc-${item.id}`}
          value={description}
          maxLength={2000}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Customer-facing — separate from your inventory notes."
          className="min-h-20"
        />
      </div>

      <SectionField
        id={`section-${item.id}`}
        value={section}
        onChange={setSection}
        sections={sections}
      />

      {/* Relink is constrained to the same item_type; the DB CHECK enforces it too. */}
      <div className="flex flex-col gap-1.5">
        <Label>
          Linked{" "}
          {item.item_type === "coffee"
            ? "coffee"
            : item.item_type === "specialty"
              ? "specialty recipe"
              : "inventory item"}
        </Label>
        <Select value={source} onValueChange={setSource}>
          <SelectTrigger size="touch" className="w-full">
            <SelectValue placeholder="Select…" />
          </SelectTrigger>
          <SelectContent>
            {options.map((o) => (
              <SelectItem key={o.id} value={o.id}>
                {o.label}
                {o.meta ? ` · ${o.meta}` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex min-h-11 items-center justify-between gap-4 rounded-lg border border-border bg-card px-3 py-2">
        <Label>On the menu</Label>
        <Button
          type="button"
          size="sm"
          variant={onMenu ? "default" : "outline"}
          aria-pressed={onMenu}
          onClick={() => setOnMenu((v) => !v)}
        >
          {onMenu ? "Showing" : "Hidden"}
        </Button>
      </div>

      <div className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={busy || name.trim() === ""}
          onClick={async () => {
            setBusy(true);
            const saved = await run(
              () =>
                updateMenuItem(item.id, {
                  public_name: name.trim(),
                  public_description: description.trim() === "" ? null : description.trim(),
                  is_on_menu: onMenu,
                  menu_section_id: section === NO_SECTION ? null : section,
                  coffee_id: item.item_type === "coffee" ? source : null,
                  recipe_id: item.item_type === "specialty" ? source : null,
                  inventory_item_id: item.item_type === "inventory" ? source : null,
                }),
              "Could not save that item.",
            );
            setBusy(false);
            if (saved) onDone();
          }}
        >
          Save
        </Button>
      </div>
    </div>
  );
}

type LinkedView = {
  kind: string;
  name: string;
  href: string;
  /** Short facts, one line each, in reading order. Empty ones are left out. */
  lines: string[];
  /** A labelled list (a specialty drink's ingredients). */
  list?: { name: string; amount: string | null }[];
  notes: string | null;
};

/**
 * What a menu item points at — the coffee, recipe or inventory item behind it — read live, so
 * the panel shows the source as it is now, with a link through to it.
 */
function LinkedSource({ item }: { item: MenuItem }) {
  const [view, setView] = useState<LinkedView | null>(null);
  const [missing, setMissing] = useState(false);
  const sourceId = sourceIdOf(item);

  useEffect(() => {
    let cancelled = false;
    loadLinked(item.item_type, sourceId).then((v) => {
      if (cancelled) return;
      if (v) setView(v);
      else setMissing(true);
    });
    return () => {
      cancelled = true;
    };
  }, [item.item_type, sourceId]);

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
      <span className="eyebrow">Linked {view?.kind ?? TYPE_LABEL[item.item_type].toLowerCase()}</span>
      {missing ? (
        <p className="text-sm text-muted-foreground">The linked item can&apos;t be found.</p>
      ) : !view ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="font-display text-lg font-semibold tracking-snug text-heading">
                {view.name}
              </span>
              {view.lines.map((l, i) => (
                <span key={i} className="text-sm text-muted-foreground">
                  {l}
                </span>
              ))}
            </div>
            <Button asChild size="sm" variant="outline" className="shrink-0">
              <Link href={view.href}>
                Open
                <ExternalLink />
              </Link>
            </Button>
          </div>
          {view.list && view.list.length > 0 && (
            <dl className="flex flex-col gap-1">
              {view.list.map((row, i) => (
                <div
                  key={i}
                  className="flex items-baseline justify-between gap-4 border-b border-dotted border-border pb-1 last:border-0"
                >
                  <dt className="text-sm text-heading">{row.name}</dt>
                  <dd className="shrink-0 text-sm tabular-nums text-muted-foreground">
                    {row.amount ?? "—"}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {view.notes && <p className="whitespace-pre-wrap text-sm text-body">{view.notes}</p>}
        </>
      )}
    </section>
  );
}

type Named = { name: string | null } | null;

async function loadLinked(type: MenuItemType, id: string): Promise<LinkedView | null> {
  if (!id) return null;
  const supabase = createClient();

  if (type === "coffee") {
    const { data } = await supabase
      .from("coffees")
      .select("id, name, flavor_notes, roasters(name), countries(name)")
      .eq("id", id)
      .maybeSingle();
    if (!data) return null;
    const c = data as unknown as {
      id: string;
      name: string | null;
      flavor_notes: string | null;
      roasters: Named;
      countries: Named;
    };
    return {
      kind: "coffee",
      name: c.name || "Untitled coffee",
      href: `/coffees/${c.id}`,
      lines: [c.roasters?.name, c.countries?.name].filter((v): v is string => !!v),
      notes: c.flavor_notes,
    };
  }

  if (type === "specialty") {
    const [{ data }, { data: ings }] = await Promise.all([
      supabase.from("recipes").select("id, name, notes").eq("id", id).maybeSingle(),
      supabase
        .from("recipe_ingredients")
        .select("name, quantity, position, units(name)")
        .eq("recipe_id", id)
        .order("position", { ascending: true, nullsFirst: false }),
    ]);
    if (!data) return null;
    const r = data as { id: string; name: string | null; notes: string | null };
    return {
      kind: "recipe",
      name: r.name || "Untitled recipe",
      href: `/recipes/${r.id}`,
      lines: [],
      list: ((ings ?? []) as unknown as { name: string | null; quantity: number | null; units: Named }[]).map(
        (i) => ({
          name: i.name || "—",
          amount: [i.quantity, i.units?.name].filter((v) => v != null && v !== "").join(" ") || null,
        }),
      ),
      notes: r.notes,
    };
  }

  const { data } = await supabase
    .from("inventory_items")
    .select("id, name, in_stock, notes, inventory_types(name), inventory_brands(name), inventory_origins(name)")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const v = data as unknown as {
    id: string;
    name: string | null;
    in_stock: boolean;
    notes: string | null;
    inventory_types: Named;
    inventory_brands: Named;
    inventory_origins: Named;
  };
  return {
    kind: "inventory item",
    name: v.name || "Untitled item",
    href: `/inventory/${v.id}`,
    lines: [
      [v.inventory_types?.name, v.inventory_brands?.name].filter(Boolean).join(" · "),
      v.inventory_origins?.name ?? "",
      v.in_stock ? "In stock" : "Out of stock",
    ].filter((l) => l !== ""),
    notes: v.notes,
  };
}
