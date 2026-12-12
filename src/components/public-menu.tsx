"use client";

import { ChevronDown, Plus } from "lucide-react";
import type { PublicMenuItem } from "@/lib/db-types";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";

// The public menu's header and list, shared by /menu and the admin builder's preview so the
// preview can never drift from what visitors see. Phone-first: most visitors arrive by
// scanning a code at the table. One column at every width.

/** Picker values for "All" and the unsectioned bucket — sentinels no real section name would use. */
export const SHOW_ALL = "__all__";
const UNSECTIONED = "__unsectioned__";

export type PublicMenuGroup = { name: string | null; items: PublicMenuItem[] };
export type PublicMenuStatus = "open" | "closed" | "unreachable";

/**
 * Items in section order (public_menu() already returns them that way, unsectioned last) into
 * consecutive groups — no sorting here, and no section id needed to build them.
 */
export function groupPublicMenu(items: PublicMenuItem[]): PublicMenuGroup[] {
  const groups: PublicMenuGroup[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && last.name === item.section_name) last.items.push(item);
    else groups.push({ name: item.section_name, items: [item] });
  }
  return groups;
}

const keyOf = (g: { name: string | null }) => g.name ?? UNSECTIONED;

/** The picked section if it still exists, else All (a section may have gone). */
export function resolvePicked(groups: PublicMenuGroup[], picked: string): string {
  return groups.some((g) => keyOf(g) === picked) ? picked : SHOW_ALL;
}

export function PublicMenuHeader({
  dateLabel,
  status,
}: {
  /** The active café session's date, e.g. "Saturday, December 13". Shown only while open. */
  dateLabel: string | null;
  status: PublicMenuStatus;
}) {
  const line =
    status === "unreachable"
      ? "We're having trouble loading the menu."
      : status === "closed"
        ? "Not currently taking orders."
        : dateLabel;
  return (
    <header className="flex flex-col items-center gap-2 text-center">
      <Logo size={36} className="sm:hidden" />
      <Logo size={44} className="hidden sm:block" />
      <h1 className="font-display text-[26px] leading-tight tracking-tight sm:text-[30px]">
        Café Jamestine
      </h1>
      <p className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[.22em] text-[var(--lavender-600)]">
        <span aria-hidden className="h-px w-7 bg-[var(--lavender-200)]" />
        Menu
        <span aria-hidden className="h-px w-7 bg-[var(--lavender-200)]" />
      </p>
      {line && <p className="text-sm text-muted-foreground">{line}</p>}
    </header>
  );
}

/**
 * The section picker and the item rows. Rows are buttons only when `onSelect` is given (ordering
 * open); otherwise they are plain rows with no "+" badge. The picked section is controlled by the
 * caller, so it survives a trip through the order form and back.
 */
export function PublicMenuList({
  groups,
  onSelect,
  picked: pickedValue,
  onPick,
}: {
  groups: PublicMenuGroup[];
  onSelect?: (item: PublicMenuItem) => void;
  picked: string;
  onPick: (value: string) => void;
}) {
  const picked = resolvePicked(groups, pickedValue);
  const visible = picked === SHOW_ALL ? groups : groups.filter((g) => keyOf(g) === picked);
  const pickedLabel =
    picked === SHOW_ALL
      ? "All"
      : (groups.find((g) => keyOf(g) === picked)?.name ?? "Everything else");

  return (
    <div className="flex flex-col gap-5">
      {/* Section picker: All, or one section at a time. Underneath it's a native select laid
          invisibly over the visible label: phones open their own picker, and its 16px text keeps
          iOS from zooming in on tap. Focus and hover are drawn on the label (peer-*), since the
          select itself can't be seen. Sticky, so it's always at hand on a long menu. Only shown
          when there's more than one group to choose between. */}
      {groups.length > 1 && (
        <div className="sticky top-0 z-10 -mx-5 -mt-2 bg-background/95 px-5 py-2 backdrop-blur-[10px]">
          <div className="relative mx-auto flex w-fit max-w-full">
            <select
              aria-label="Menu section"
              value={picked}
              onChange={(e) => onPick(e.target.value)}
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
              // Equal padding both sides (room for the chevron) keeps the label truly centred.
              className="relative inline-flex min-h-11 min-w-[200px] max-w-full items-center justify-center rounded-full bg-surface-selected px-10 font-display text-base font-semibold text-heading transition-colors peer-hover:bg-[var(--lavender-100)] peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50"
            >
              <span className="truncate">{pickedLabel}</span>
              <ChevronDown className="absolute top-1/2 right-4 size-4 -translate-y-1/2 text-muted-foreground" />
            </span>
          </div>
        </div>
      )}

      {visible.map((group, gi) => (
        <section key={group.name ?? `unsectioned-${gi}`} className="flex flex-col">
          {/* Section names are headings in the All view. Viewing one section, the pinned picker
              already names it, so the heading would only repeat it. */}
          {picked === SHOW_ALL && group.name && (
            <h2 className="mb-1 flex items-center gap-3 font-display text-xl font-semibold tracking-snug text-heading">
              {group.name}
              <span aria-hidden className="h-px flex-1 bg-[var(--lavender-200)]" />
            </h2>
          )}
          <ul>
            {group.items.map((item, i) => (
              <li key={item.id} className={cn(i > 0 && "border-t border-dotted border-[var(--slate-300)]")}>
                {onSelect ? (
                  <button
                    type="button"
                    onClick={() => onSelect(item)}
                    className={cn(ROW, "rounded-lg transition-colors hover:bg-surface-selected/60 active:bg-surface-selected/60")}
                  >
                    <ItemText item={item} />
                    <span
                      aria-hidden
                      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-primary"
                    >
                      <Plus className="size-4" />
                    </span>
                  </button>
                ) : (
                  <div className={ROW}>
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

const ROW = "flex min-h-[52px] w-full items-center justify-between gap-4 px-0.5 py-[11px] text-left";

function ItemText({ item }: { item: PublicMenuItem }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="font-display text-[17px] leading-tight font-semibold text-heading">
        {item.public_name}
      </span>
      {item.public_description && (
        <span className="text-sm leading-relaxed text-muted-foreground">{item.public_description}</span>
      )}
    </span>
  );
}
