"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Coffee,
  Eye,
  GlassWater,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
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
import { ActionButton } from "@/components/action-button";
import { Logo } from "@/components/logo";
import {
  createMenuItem,
  createMenuSection,
  deleteMenuItem,
  deleteMenuSection,
  moveMenuItem,
  moveMenuSection,
  renameMenuSection,
  updateMenuItem,
} from "../actions";

export type SourceOption = { id: string; label: string; meta: string | null };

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
    await fn();
    return true;
  } catch (e) {
    toast.error((e as Error)?.message || failure);
    return false;
  }
}

type Group = { section: MenuSection | null; items: MenuItem[] };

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
  sourceLabels,
}: {
  items: MenuItem[];
  sections: MenuSection[];
  coffees: SourceOption[];
  specialties: SourceOption[];
  sourceLabels: Record<string, string>;
}) {
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [adding, setAdding] = useState<MenuItemType | null>(null);
  const [sourceId, setSourceId] = useState<string>("");
  const [editingId, setEditingId] = useState<string | null>(null);

  const options = adding === "coffee" ? coffees : specialties;
  const groups = groupItems(items, sections);

  return (
    <div className="flex max-w-[var(--detail-measure)] flex-col gap-6">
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
          <SectionManager sections={sections} items={items} />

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
          </div>

          {adding && (
            <AddPanel
              itemType={adding}
              options={options}
              sections={sections}
              sourceId={sourceId}
              setSourceId={setSourceId}
              onDone={() => {
                setAdding(null);
                setSourceId("");
              }}
            />
          )}

          {items.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[var(--slate-300)] bg-surface-sunken p-8 text-center text-sm text-muted-foreground">
              Nothing on the menu yet.
            </p>
          ) : (
            <div className="flex flex-col gap-6">
              {groups.map((g) => (
                <section key={g.section?.id ?? "unsectioned"} className="flex flex-col gap-2">
                  <h2 className="eyebrow">{g.section?.name ?? "Everything else"}</h2>
                  {g.items.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nothing in this section yet.</p>
                  ) : (
                    <ul className="flex flex-col gap-3">
                      {g.items.map((item, i) => (
                        <li key={item.id}>
                          {editingId === item.id ? (
                            <EditPanel
                              item={item}
                              sections={sections}
                              options={item.item_type === "coffee" ? coffees : specialties}
                              onDone={() => setEditingId(null)}
                            />
                          ) : (
                            <ReadRow
                              item={item}
                              sections={sections}
                              sourceLabel={sourceLabels[item.id]}
                              isFirst={i === 0}
                              isLast={i === g.items.length - 1}
                              onEdit={() => setEditingId(item.id)}
                            />
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>
          )}
        </>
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
  sections,
  sourceId,
  setSourceId,
  onDone,
}: {
  itemType: MenuItemType;
  options: SourceOption[];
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
        <Label>{itemType === "coffee" ? "Coffee (active only)" : "Specialty drink recipe"}</Label>
        {options.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {itemType === "coffee"
              ? "No coffees have an active bag. Set a bag to active first."
              : "No specialty-drink recipes yet."}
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

function ReadRow({
  item,
  sections,
  sourceLabel,
  isFirst,
  isLast,
  onEdit,
}: {
  item: MenuItem;
  sections: MenuSection[];
  sourceLabel: string;
  isFirst: boolean;
  isLast: boolean;
  onEdit: () => void;
}) {
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-border bg-card p-4">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-heading">{item.public_name}</span>
          <Badge variant="secondary">
            {item.item_type === "coffee" ? "Coffee" : "Specialty"}
          </Badge>
          {!item.is_on_menu && <Badge tone="bag-finished">Off menu</Badge>}
        </div>
        {item.public_description && (
          <p className="text-sm text-muted-foreground">{item.public_description}</p>
        )}
        <p className="text-xs text-muted-foreground">Links to {sourceLabel}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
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
        {/* Reordering is within the section — a move never jumps a section boundary. */}
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={isFirst || busy}
          aria-label="Move up"
          onClick={() => run(() => moveMenuItem(item.id, -1), "Could not reorder.")}
        >
          <ArrowUp />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={isLast || busy}
          aria-label="Move down"
          onClick={() => run(() => moveMenuItem(item.id, 1), "Could not reorder.")}
        >
          <ArrowDown />
        </Button>
        <Button variant="outline" size="sm" onClick={onEdit}>
          <Pencil />
          Edit
        </Button>
        <ActionButton
          variant="ghost"
          size="icon-sm"
          className="text-destructive"
          confirm={{
            title: `Remove “${item.public_name}” from the menu?`,
            description: "Visitors will no longer see it. This cannot be undone.",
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
  const [source, setSource] = useState(
    item.item_type === "coffee" ? (item.coffee_id ?? "") : (item.recipe_id ?? ""),
  );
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
        <Label>Linked {item.item_type === "coffee" ? "coffee" : "specialty recipe"}</Label>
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
                  ...(item.item_type === "coffee"
                    ? { coffee_id: source, recipe_id: null }
                    : { recipe_id: source, coffee_id: null }),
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
