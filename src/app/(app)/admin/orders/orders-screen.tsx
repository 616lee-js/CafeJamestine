"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, Pencil, Play, Plus, Star, Trash2, X } from "lucide-react";
import type {
  CafeSessionStatus,
  HomeCafeSession,
  MenuItemType,
  Order,
  RecipeStep,
} from "@/lib/db-types";
import { createClient } from "@/lib/supabase/client";
import { actionError, thrownMessage } from "@/lib/action-result";
import { toast } from "sonner";
import { secondsToMMSS } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ActionButton } from "@/components/action-button";
import { ListRail, RailGroup } from "@/components/list-rail";
import { cn } from "@/lib/utils";
import {
  activateHomeCafeSession,
  createHomeCafeSession,
  deleteHomeCafeSession,
  deleteOrder,
  endHomeCafeSession,
  setOrderStatus,
  updateHomeCafeSession,
} from "../actions";

// PARKED — future scope, deliberately NOT built (James's call, 2026-12-08):
//   - a calendar of planned sessions, with visitor RSVP
//   - publishing the menu in advance of a sitting
//   - password-gating the public /menu link
//   - moving /admin/menu to live as a submenu under /admin/orders
// The planned-session timestamp exists to support the first of these later; it is metadata
// today and drives nothing.

export type IngredientLine = { name: string; amount: string | null };

/** One brewed-coffee parameter as a label/value row — rendered exactly like an ingredient. */
export type BrewParam = { label: string; value: string };

export type ResolvedRecipe = {
  id: string;
  name: string | null;
  isFavorite: boolean;
  method: string | null;
  /** Brewer, grind, dose, water, temperature. Empty for specialty drinks. */
  params: BrewParam[];
  ingredients: IngredientLine[];
  steps: RecipeStep[];
};

export type OrderView = {
  order: Order;
  itemName: string;
  itemType: MenuItemType | null;
  /**
   * Coffee items: every recipe linked to the coffee, favourites first — the admin pages through
   * them. Specialty items: the one recipe the menu item points at. Empty when nothing resolves.
   */
  recipes: ResolvedRecipe[];
  /** Inventory items only: the item's own notes, shown in place of a recipe. */
  itemNotes: string | null;
};

const STATUS_LABEL: Record<CafeSessionStatus, string> = {
  planned: "Planned",
  active: "Taking orders",
  ended: "Ended",
};

/** An ISO timestamp as a value a <input type="datetime-local"> will accept, in local time. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function sessionLabel(s: HomeCafeSession): string {
  if (s.name) return s.name;
  if (s.scheduled_at) {
    return new Date(s.scheduled_at).toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }
  return new Date(s.created_at).toLocaleDateString();
}

/** "[item] — [visitor name]", with a graceful fallback when the visitor gave no name. */
function orderTitle(v: OrderView): string {
  return `${v.itemName} — ${v.order.visitor_name?.trim() || "(no name)"}`;
}

/**
 * Keeps the open order list in step with reality while a sitting is live.
 *
 * Realtime is the fast path: Postgres Changes on `orders`, narrowed to this session, triggering
 * a server re-render so the newly arrived order comes back fully resolved (menu item, recipe,
 * ingredients) rather than half-built from the payload. RLS still applies to the subscription,
 * so this can only ever deliver rows the admin policy already allows.
 *
 * The interval is a deliberate backstop, not redundancy for its own sake: Realtime needs the
 * table in the supabase_realtime publication AND a working socket, and if either is missing the
 * failure is silent — the admin would stand at the bar watching a list that never moves. A
 * refresh every 20s while a sitting is open is the cheapest insurance against that.
 */
function useLiveOrders(sessionId: string | null, live: boolean) {
  const router = useRouter();

  useEffect(() => {
    if (!sessionId || !live) return;

    const supabase = createClient();
    const channel = supabase
      .channel(`orders-${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `home_cafe_session_id=eq.${sessionId}`,
        },
        () => router.refresh(),
      )
      .subscribe();

    const poll = window.setInterval(() => router.refresh(), 20_000);

    return () => {
      window.clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [sessionId, live, router]);
}

export function OrdersScreen({
  sessions,
  selected,
  orders,
}: {
  sessions: HomeCafeSession[];
  selected: HomeCafeSession | null;
  orders: OrderView[];
}) {
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const activeSession = sessions.find((s) => s.status === "active") ?? null;

  useLiveOrders(selected?.id ?? null, selected?.status === "active");

  // The selected order has to be derived, not just remembered: a live refresh replaces the
  // list, and the previously selected order may have been completed, cancelled or deleted.
  const selectedOrder =
    orders.find((o) => o.order.id === selectedOrderId) ?? orders[0] ?? null;

  return (
    <div className="flex flex-col gap-6">
      <SessionLifecycle sessions={sessions} selected={selected} active={activeSession} />

      {selected === null ? (
        <p className="rounded-2xl border border-dashed border-[var(--slate-300)] bg-surface-sunken p-8 text-center text-sm text-muted-foreground">
          No café sessions yet. Plan one to start taking orders.
        </p>
      ) : (
        <div className="flex flex-col gap-6 min-[60rem]:flex-row min-[60rem]:items-start min-[60rem]:gap-8">
          <div className="w-full shrink-0 min-[60rem]:w-[var(--list-pane)]">
            <ListRail title="Orders">
              {orders.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {selected.status === "active"
                    ? "No orders yet — they appear here as they arrive."
                    : "No orders were placed in this session."}
                </p>
              ) : (
                // Receipt order, oldest at top — the order they arrived is the order you work
                // them, so a new order lands at the bottom of this list.
                <RailGroup label="Received">
                  {orders.map((o) => {
                    const isSelected = o.order.id === selectedOrder?.order.id;
                    return (
                      <li key={o.order.id}>
                        <button
                          type="button"
                          aria-current={isSelected ? "true" : undefined}
                          onClick={() => setSelectedOrderId(o.order.id)}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left transition-colors",
                            isSelected ? "bg-surface-selected" : "hover:bg-muted",
                          )}
                        >
                          <span className="flex min-w-0 flex-col">
                            <span
                              className={cn(
                                "truncate text-sm",
                                isSelected
                                  ? "font-semibold text-heading"
                                  : "font-medium text-body",
                              )}
                            >
                              {orderTitle(o)}
                            </span>
                            <span className="truncate text-xs text-muted-foreground">
                              {new Date(o.order.received_at).toLocaleTimeString([], {
                                hour: "numeric",
                                minute: "2-digit",
                              })}
                            </span>
                          </span>
                          <span className="shrink-0">
                            <OrderStatusBadge status={o.order.status} />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </RailGroup>
              )}
            </ListRail>
          </div>

          <div className="min-w-0 flex-1">
            <div className="max-w-[var(--detail-measure)]">
              {selectedOrder ? (
                <OrderCard view={selectedOrder} />
              ) : (
                <div className="flex min-h-60 items-center justify-center rounded-2xl border border-dashed border-[var(--slate-300)] bg-surface-sunken">
                  <p className="text-sm text-muted-foreground">
                    Nothing to work on in this session.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * planned -> active -> ended, all by hand.
 *
 * The planned time is shown as an estimate and nothing more: it does not open the session when
 * it arrives, and running past it does not close one. Selecting any session — whatever its
 * state — scopes the page to that session's orders, which is why each one is a link rather
 * than local state.
 */
function SessionLifecycle({
  sessions,
  selected,
  active,
}: {
  sessions: HomeCafeSession[];
  selected: HomeCafeSession | null;
  active: HomeCafeSession | null;
}) {
  const [planning, setPlanning] = useState(false);
  const [editing, setEditing] = useState(false);

  const groups: { label: string; status: CafeSessionStatus }[] = [
    { label: "Taking orders", status: "active" },
    { label: "Planned", status: "planned" },
    { label: "Ended", status: "ended" },
  ];

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl">Orders</h1>
          <p className="text-sm text-muted-foreground">
            {active
              ? `Ordering is OPEN — ${sessionLabel(active)}`
              : "Ordering is closed. Activate a session to take orders."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selected && selected.status !== "active" && (
            <ActionButton
              size="touch"
              onAction={() => activateHomeCafeSession(selected.id)}
            >
              <Play />
              {selected.status === "ended" ? "Reactivate" : "Activate"}
            </ActionButton>
          )}
          {selected?.status === "active" && (
            <ActionButton
              variant="outline"
              size="touch"
              confirm={{
                title: "End this session?",
                description:
                  "New orders stop immediately. The orders already placed stay here, and you can reactivate the session later.",
                confirmLabel: "End session",
              }}
              confirmVariant="default"
              onAction={() => endHomeCafeSession(selected.id)}
            >
              <X />
              End session
            </ActionButton>
          )}
          <Button
            size="touch"
            variant="ghost"
            onClick={() => {
              setPlanning((v) => !v);
              setEditing(false);
            }}
          >
            <Plus />
            Plan a session
          </Button>
        </div>
      </div>

      {planning && <PlanPanel onDone={() => setPlanning(false)} />}

      {/* Every session is selectable, so an ended sitting's orders stay reachable. */}
      <div className="flex flex-col gap-3">
        {groups.map((g) => {
          const rows = sessions.filter((s) => s.status === g.status);
          if (rows.length === 0) return null;
          return (
            <div key={g.status} className="flex flex-col gap-1.5">
              <span className="eyebrow">{g.label}</span>
              <div className="flex flex-wrap items-center gap-2">
                {rows.map((s) => {
                  const isSelected = s.id === selected?.id;
                  return (
                    <Link
                      key={s.id}
                      href={`/admin/orders?session=${s.id}`}
                      aria-current={isSelected ? "true" : undefined}
                      className={cn(
                        "flex min-h-9 items-center gap-2 rounded-full border px-3 text-sm transition-colors",
                        isSelected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-body hover:bg-surface-selected",
                      )}
                    >
                      {s.status === "active" && (
                        <span
                          aria-hidden
                          className={cn(
                            "size-2 rounded-full",
                            isSelected ? "bg-primary-foreground" : "bg-session-active",
                          )}
                        />
                      )}
                      {sessionLabel(s)}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {selected && (
        <div className="flex flex-col gap-3 border-t border-border pt-4">
          {editing ? (
            <EditPanel session={selected} onDone={() => setEditing(false)} />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-heading">{sessionLabel(selected)}</span>
                  <CafeStatusBadge status={selected.status} />
                </span>
                <span className="text-xs text-muted-foreground">
                  {selected.scheduled_at
                    ? `Planned for ${new Date(selected.scheduled_at).toLocaleString()} · estimate only`
                    : "No planned time"}
                  {selected.started_at
                    ? ` · opened ${new Date(selected.started_at).toLocaleString()}`
                    : ""}
                  {selected.ended_at
                    ? ` · ended ${new Date(selected.ended_at).toLocaleString()}`
                    : ""}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                  <Pencil />
                  Edit
                </Button>
                {selected.status === "planned" && (
                  <ActionButton
                    variant="ghost"
                    size="icon-sm"
                    className="text-destructive"
                    confirm={{
                      title: `Delete “${sessionLabel(selected)}”?`,
                      description:
                        "Only an unused plan can be deleted. This cannot be undone.",
                      confirmLabel: "Delete",
                    }}
                    onAction={() => deleteHomeCafeSession(selected.id)}
                  >
                    <Trash2 />
                  </ActionButton>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function PlanPanel({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-edit-border bg-edit-surface p-5">
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex flex-1 flex-col gap-1.5">
          <Label htmlFor="plan-name">Name</Label>
          <Input
            id="plan-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Saturday morning"
            autoFocus
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="plan-when">Planned for</Label>
          <Input
            id="plan-when"
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            className="w-auto"
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        An estimate for your own planning — it never opens or closes the session on its own.
      </p>
      <div className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const err = actionError(await createHomeCafeSession(name, when));
              if (err) return void toast.error(err);
              onDone();
            } catch (e) {
              toast.error(thrownMessage(e, "Could not plan that session."));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Plus />
          Plan session
        </Button>
      </div>
    </div>
  );
}

function EditPanel({
  session,
  onDone,
}: {
  session: HomeCafeSession;
  onDone: () => void;
}) {
  const [name, setName] = useState(session.name ?? "");
  const [when, setWhen] = useState(toLocalInput(session.scheduled_at));
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-edit-border bg-edit-surface p-5">
      <div className="flex items-center gap-3">
        <Badge tone="bag-resting">Editing</Badge>
        <span className="text-sm text-muted-foreground">Changes save when you press Save.</span>
      </div>
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex flex-1 flex-col gap-1.5">
          <Label htmlFor={`edit-name-${session.id}`}>Name</Label>
          <Input
            id={`edit-name-${session.id}`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Saturday morning"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`edit-when-${session.id}`}>Planned for</Label>
          <Input
            id={`edit-when-${session.id}`}
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            className="w-auto"
          />
        </div>
      </div>
      <div className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const err = actionError(
                await updateHomeCafeSession(session.id, { name, scheduled_at: when }),
              );
              if (err) return void toast.error(err);
              onDone();
            } catch (e) {
              toast.error(thrownMessage(e, "Could not save that session."));
            } finally {
              setBusy(false);
            }
          }}
        >
          Save
        </Button>
      </div>
    </div>
  );
}

/**
 * ONE card, not a stack of panels.
 *
 * Everything needed to make the drink reads top to bottom in a single surface: who it is for,
 * what they asked for, and the amounts. The previous version split this into separate bordered
 * blocks per concern, which made a four-line order look like a form to fill in. Internal
 * divisions here are hairlines inside one card, never nested cards.
 */
function OrderCard({ view }: { view: OrderView }) {
  // The item name is already inside orderTitle(view) — "[item] — [visitor name]".
  const { order, itemType } = view;

  return (
    <article
      id={`order-${order.id}`}
      className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 p-5">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-heading">
            {orderTitle(view)}
          </h2>
          <p className="text-sm text-muted-foreground">
            {[
              new Date(order.received_at).toLocaleTimeString([], {
                hour: "numeric",
                minute: "2-digit",
              }),
              itemType === "coffee"
                ? "Coffee"
                : itemType === "specialty"
                  ? "Specialty"
                  : itemType === "inventory"
                    ? "Inventory"
                    : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <OrderStatusBadge status={order.status} />
          {order.status !== "completed" && (
            <ActionButton size="sm" onAction={() => setOrderStatus(order.id, "completed")}>
              <Check />
              Complete
            </ActionButton>
          )}
          {order.status === "active" && (
            <ActionButton
              size="sm"
              variant="outline"
              confirm={{
                title: "Cancel this order?",
                description: "It stays in the list, marked cancelled.",
                confirmLabel: "Cancel order",
              }}
              onAction={() => setOrderStatus(order.id, "cancelled")}
            >
              <X />
              Cancel
            </ActionButton>
          )}
          <ActionButton
            size="sm"
            variant="ghost"
            className="text-destructive"
            confirm={{
              title: "Delete this order?",
              description: "It is removed for good. This cannot be undone.",
              confirmLabel: "Delete",
            }}
            onAction={() => deleteOrder(order.id)}
          >
            <Trash2 />
            Delete
          </ActionButton>
        </div>
      </header>

      {order.visitor_note && (
        <div className="flex flex-col gap-0.5 px-5 py-4">
          <span className="eyebrow">Note</span>
          <span className="whitespace-pre-wrap text-base text-heading">{order.visitor_note}</span>
        </div>
      )}

      {itemType === "inventory" ? (
        // No recipe to brew from — the item's own notes are what there is to go on.
        <section className="flex flex-col gap-2 px-5 py-4">
          <span className="eyebrow">Item notes</span>
          {view.itemNotes ? (
            <p className="whitespace-pre-wrap text-base text-heading">{view.itemNotes}</p>
          ) : (
            <p className="text-sm text-muted-foreground">This item has no notes in Inventory.</p>
          )}
        </section>
      ) : (
        /* Keyed by order: moving to another order starts that order's recipes at the first. */
        <RecipeCarousel key={order.id} recipes={view.recipes} itemType={itemType} />
      )}
    </article>
  );
}

/**
 * The recipe(s) to brew this order from.
 *
 * A coffee can have several linked recipes, so they are paged one at a time: ← / → on a
 * keyboard, a horizontal swipe on the iPad, or the chevron buttons, which are also what makes
 * the other two discoverable. Paging clamps at the ends rather than wrapping — with a visible
 * "2 / 3" a wrap reads as a jump, not a step.
 */
function RecipeCarousel({
  recipes,
  itemType,
}: {
  recipes: ResolvedRecipe[];
  itemType: MenuItemType | null;
}) {
  const [index, setIndex] = useState(0);
  const count = recipes.length;
  // A live refresh can shrink the list underneath us (a recipe unlinked mid-sitting); clamp
  // instead of rendering nothing.
  const current = count === 0 ? 0 : Math.min(index, count - 1);
  const recipe = recipes[current] ?? null;

  const go = useCallback(
    (delta: number) =>
      setIndex((i) => {
        // Step from what is SHOWN, which after a shrink can be less than the stored index.
        const from = Math.min(i, count - 1);
        return Math.max(0, Math.min(count - 1, from + delta));
      }),
    [count],
  );

  // Arrow keys work page-wide while more than one recipe is on offer — the admin's hands are
  // usually busy, and focus is wherever they last tapped. Typing fields, open menus and confirm
  // dialogs keep their own arrow keys.
  useEffect(() => {
    if (count < 2) return;
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const t = e.target as HTMLElement | null;
      if (t) {
        if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
        if (t.closest('[role="dialog"],[role="alertdialog"],[role="listbox"],[role="menu"],[role="slider"]')) return;
      }
      e.preventDefault();
      go(e.key === "ArrowLeft" ? -1 : 1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count, go]);

  // Swipe: measured between touchstart and touchend, and only counted when the gesture is
  // clearly horizontal, so a vertical scroll through a long recipe never pages by accident.
  const touch = useRef<{ x: number; y: number } | null>(null);
  function onTouchStart(e: React.TouchEvent) {
    // A second finger means pinch-zoom, not a swipe.
    touch.current =
      count > 1 && e.touches.length === 1
        ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
        : null;
  }
  function onTouchEnd(e: React.TouchEvent) {
    const start = touch.current;
    touch.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    go(dx < 0 ? 1 : -1);
  }

  const heading =
    itemType === "coffee" ? (count > 1 ? "Recipes for this coffee" : "Recipe for this coffee") : "Recipe";

  return (
    <section
      aria-roledescription={count > 1 ? "carousel" : undefined}
      aria-label={heading}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      // Vertical scrolling and pinch-zoom stay native; horizontal pans come to the handlers.
      style={count > 1 ? { touchAction: "pan-y pinch-zoom" } : undefined}
      className="flex flex-col gap-4 px-5 py-4"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="eyebrow">{heading}</span>
        {count > 1 && (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-11"
              disabled={current === 0}
              onClick={() => go(-1)}
              aria-label="Previous recipe"
            >
              <ChevronLeft />
            </Button>
            <span className="min-w-12 text-center text-sm tabular-nums text-muted-foreground" aria-live="polite">
              {current + 1} / {count}
            </span>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-11"
              disabled={current === count - 1}
              onClick={() => go(1)}
              aria-label="Next recipe"
            >
              <ChevronRight />
            </Button>
          </div>
        )}
      </div>

      {recipe === null ? (
        <p className="text-sm text-muted-foreground">
          {itemType === "coffee"
            ? "No recipe is linked to this coffee yet. Link one from its recipe page — brew it however you like for now."
            : "That recipe is no longer available."}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-3">
            <span className="flex items-center gap-1.5 font-medium text-heading">
              {recipe.isFavorite && (
                <Star aria-label="Favorite" className="size-[14px] shrink-0 fill-favorite text-favorite" />
              )}
              {recipe.name || "Untitled recipe"}
            </span>
            {recipe.method && <span className="text-sm text-muted-foreground">{recipe.method}</span>}
          </div>

          {/* Brewed coffee: its parameters. Specialty: its ingredients. Same row shape for both,
              so either reads as "what goes in, and how much". */}
          {recipe.params.length > 0 && (
            <AmountList rows={recipe.params.map((p) => ({ name: p.label, amount: p.value }))} />
          )}
          {recipe.ingredients.length > 0 && <AmountList rows={recipe.ingredients} />}

          {recipe.steps.length > 0 && (
            <ol className="flex flex-col gap-1">
              {recipe.steps.map((s, i) => (
                <li key={s.id} className="flex items-baseline gap-3 text-base">
                  <span className="w-14 shrink-0 tabular-nums text-muted-foreground">
                    {secondsToMMSS(s.timestamp_seconds) || `${i + 1}.`}
                  </span>
                  <span className="flex-1 text-heading">{s.description}</span>
                  {s.target_weight_grams != null && (
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {s.target_weight_grams} g
                    </span>
                  )}
                </li>
              ))}
            </ol>
          )}

          {recipe.params.length === 0 &&
            recipe.ingredients.length === 0 &&
            recipe.steps.length === 0 && (
              <p className="text-sm text-muted-foreground">
                This recipe has no parameters, ingredients or steps recorded.
              </p>
            )}

          {count > 1 && (
            <p className="text-xs text-muted-foreground">← → or swipe to see the other recipes.</p>
          )}
        </>
      )}
    </section>
  );
}

function AmountList({ rows }: { rows: IngredientLine[] }) {
  return (
    <dl className="flex flex-col gap-1">
      {rows.map((row, i) => (
        <div
          key={i}
          className="flex items-baseline justify-between gap-4 border-b border-dotted border-border pb-1 last:border-0"
        >
          <dt className="text-base text-heading">{row.name}</dt>
          <dd className="shrink-0 text-base tabular-nums text-muted-foreground">{row.amount ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

function CafeStatusBadge({ status }: { status: CafeSessionStatus }) {
  if (status === "active")
    return (
      <Badge tone="session-active" dot>
        {STATUS_LABEL.active}
      </Badge>
    );
  if (status === "ended") return <Badge tone="session-complete">{STATUS_LABEL.ended}</Badge>;
  return <Badge variant="secondary">{STATUS_LABEL.planned}</Badge>;
}

function OrderStatusBadge({ status }: { status: Order["status"] }) {
  if (status === "completed") return <Badge tone="bag-active">completed</Badge>;
  if (status === "cancelled") return <Badge tone="bag-finished">cancelled</Badge>;
  return <Badge tone="session-active" dot>active</Badge>;
}
