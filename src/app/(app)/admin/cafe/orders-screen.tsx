"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Play, Star, Trash2, X } from "lucide-react";
import type { HomeCafeSession, MenuItemType, Order, RecipeStep } from "@/lib/db-types";
import { createClient } from "@/lib/supabase/client";
import { secondsToMMSS } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/action-button";
import { ListRail } from "@/components/list-rail";
import { cn } from "@/lib/utils";
import { OrderCard } from "@/components/order-card";
import { EmptyPanel } from "@/components/empty-panel";
import { activateHomeCafeSession, deleteOrder, endHomeCafeSession, setOrderStatus } from "../actions";
import { CafeStatusPill, formatWhen, sessionLabel } from "./session-panels";

// PARKED — future scope, deliberately NOT built (James's call, 2026-12-08):
//   - a calendar of planned sessions, with visitor RSVP
//   - publishing the menu in advance of a sitting
//   - password-gating the public /menu link
//   - moving /admin/menu to live as a submenu under /admin/cafe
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

/**
 * Cafe: ONE café session — its state, its actions, and its orders. Planning, editing and the
 * list of every session live on Cafe sessions.
 */
export function CafeScreen({
  session,
  orders,
}: {
  session: HomeCafeSession | null;
  orders: OrderView[];
}) {
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  useLiveOrders(session?.id ?? null, session?.status === "active");

  if (session === null) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="text-2xl">Cafe</h1>
        <EmptyPanel>
          <span className="flex flex-col items-center gap-2">
            No café sessions yet.
            <Link href="/admin/cafe/sessions" className="font-medium">
              Cafe sessions
            </Link>
          </span>
        </EmptyPanel>
      </div>
    );
  }

  // Orders still being made come first, oldest at the top — the order they arrived is the order
  // you work them. Completed and cancelled ones drop into Done straight away (the server sends
  // the list oldest first, so both halves keep that order).
  const inProgress = orders.filter((o) => o.order.status === "active");
  const done = orders.filter((o) => o.order.status !== "active");

  // Derived, not just remembered: a live refresh replaces the list, and the previously selected
  // order may have been deleted. The default is the first order still in progress.
  const selectedOrder =
    orders.find((o) => o.order.id === selectedOrderId) ?? inProgress[0] ?? orders[0] ?? null;

  const railItem = (o: OrderView) => {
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
                isSelected ? "font-semibold text-heading" : "font-medium text-body",
              )}
            >
              {orderTitle(o)}
            </span>
            <span className="truncate font-mono text-xs text-muted-foreground">
              {orderTime(o.order)}
            </span>
          </span>
          <span className="shrink-0">
            <OrderStatusBadge status={o.order.status} />
          </span>
        </button>
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <CafeHeader session={session} orderCount={orders.length} />

      <div className="flex flex-col gap-6 min-[60rem]:flex-row min-[60rem]:items-start min-[60rem]:gap-6">
        <div className="w-full shrink-0 min-[60rem]:w-[var(--list-pane)]">
          <ListRail title="Orders">
            {orders.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {session.status === "active"
                  ? "No orders yet — they appear here as they arrive."
                  : "No orders were placed in this session."}
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {inProgress.length > 0 && <ul className="flex flex-col gap-0.5">{inProgress.map(railItem)}</ul>}
                {done.length > 0 && (
                  <section
                    className={cn(
                      "flex flex-col gap-1.5",
                      inProgress.length > 0 && "border-t border-rule-faint pt-2",
                    )}
                  >
                    <h2 className="eyebrow">Done</h2>
                    <ul className="flex flex-col gap-0.5">{done.map(railItem)}</ul>
                  </section>
                )}
              </div>
            )}
          </ListRail>
        </div>

        <div className="min-w-0 flex-1">
          <div className="max-w-[var(--detail-measure)]">
            {selectedOrder ? (
              <OrderViewCard view={selectedOrder} />
            ) : (
              <EmptyPanel>Nothing to work on in this session.</EmptyPanel>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function orderTime(order: Order): string {
  return new Date(order.received_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/**
 * The sitting this page is about: its name, its state, and the one action that moves it on.
 * planned -> active -> ended, all by hand; the planned time is an estimate and drives nothing.
 */
function CafeHeader({ session, orderCount }: { session: HomeCafeSession; orderCount: number }) {
  return (
    <div className="flex flex-col gap-3">
      <Link
        href="/admin/cafe/sessions"
        className="flex w-fit items-center gap-1 text-sm font-medium text-muted-foreground hover:text-heading"
      >
        <ArrowLeft className="size-4" />
        All café sessions
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl">Cafe</h1>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] text-heading">
            <span className="font-medium">{sessionLabel(session)}</span>
            <CafeStatusPill status={session.status} />
            {session.status === "active" && (
              <span className="text-muted-foreground">
                {session.started_at && (
                  <>
                    since <span className="font-mono">{formatWhen(session.started_at)}</span> ·{" "}
                  </>
                )}
                {orderCount} order{orderCount === 1 ? "" : "s"}
              </span>
            )}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {session.status === "active" && (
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
              onAction={() => endHomeCafeSession(session.id)}
            >
              <X />
              End session
            </ActionButton>
          )}
          {session.status === "planned" && (
            <ActionButton size="touch" onAction={() => activateHomeCafeSession(session.id)}>
              <Play />
              Activate
            </ActionButton>
          )}
          {session.status === "ended" && (
            <ActionButton
              variant="outline"
              size="touch"
              onAction={() => activateHomeCafeSession(session.id)}
            >
              <Play />
              Reactivate
            </ActionButton>
          )}
        </div>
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
function OrderViewCard({ view }: { view: OrderView }) {
  // The item name is already inside orderTitle(view) — "[item] — [visitor name]".
  const { order, itemType } = view;
  const typeLabel =
    itemType === "coffee"
      ? "Coffee"
      : itemType === "specialty"
        ? "Specialty"
        : itemType === "inventory"
          ? "Inventory"
          : null;

  return (
    <OrderCard
      id={`order-${order.id}`}
      title={orderTitle(view)}
      meta={
        <>
          <span className="font-mono">{orderTime(order)}</span>
          {typeLabel && ` · ${typeLabel}`}
        </>
      }
      status={<OrderStatusBadge status={order.status} />}
      actions={
        <>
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
        </>
      }
      note={order.visitor_note}
      noteFrom={order.visitor_name?.trim() || null}
    >
      {itemType === "inventory" ? (
        // No recipe to brew from — the item's own notes are what there is to go on.
        <section className="flex flex-col gap-2 border-t border-rule-faint px-5 py-4">
          <span className="eyebrow">Item notes</span>
          {view.itemNotes ? (
            <p className="whitespace-pre-wrap text-sm text-heading">{view.itemNotes}</p>
          ) : (
            <p className="text-sm text-muted-foreground">This item has no notes in Inventory.</p>
          )}
        </section>
      ) : (
        /* Keyed by order: moving to another order starts that order's recipes at the first. */
        <RecipeCarousel key={order.id} recipes={view.recipes} itemType={itemType} />
      )}
    </OrderCard>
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

  return (
    <section
      aria-roledescription={count > 1 ? "carousel" : undefined}
      aria-label="Recipe"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      // Vertical scrolling and pinch-zoom stay native; horizontal pans come to the handlers.
      style={count > 1 ? { touchAction: "pan-y pinch-zoom" } : undefined}
      className="flex flex-col gap-4 border-t border-rule-faint px-5 py-4"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="eyebrow">Recipe</span>
        {count > 1 && (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="size-8"
              disabled={current === 0}
              onClick={() => go(-1)}
              aria-label="Previous recipe"
            >
              <ChevronLeft />
            </Button>
            <span className="min-w-12 text-center font-mono text-sm text-muted-foreground" aria-live="polite">
              {current + 1} / {count}
            </span>
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="size-8"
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
        <RecipeBody recipe={recipe} count={count} />
      )}
    </section>
  );
}

/**
 * One recipe: its name and method, then what goes in (brewed: brewer, grind, dose, water,
 * temperature; specialty: ingredients) on the left and the steps on the right.
 */
function RecipeBody({ recipe, count }: { recipe: ResolvedRecipe; count: number }) {
  const amounts: IngredientLine[] = [
    ...recipe.params.map((p) => ({ name: p.label, amount: p.value })),
    ...recipe.ingredients,
  ];
  const hasSteps = recipe.steps.length > 0;
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="flex items-center gap-1.5 text-[17px] font-semibold text-heading">
          {recipe.isFavorite && (
            <Star aria-label="Favorite" className="size-[14px] shrink-0 fill-favorite text-favorite" />
          )}
          {recipe.name || "Untitled recipe"}
        </span>
        {recipe.method && <span className="text-sm text-muted-foreground">{recipe.method}</span>}
      </div>

      {(amounts.length > 0 || hasSteps) && (
        <div
          className={cn(
            "grid items-start gap-5",
            amounts.length > 0 && hasSteps && "sm:grid-cols-[220px_minmax(0,1fr)]",
          )}
        >
          {amounts.length > 0 && <AmountList rows={amounts} />}
          {hasSteps && (
            <ol className="flex flex-col">
              {recipe.steps.map((s, i) => (
                <li
                  key={s.id}
                  className={cn(
                    "flex items-baseline gap-3 py-1.5 text-base",
                    i > 0 && "border-t border-rule-faint",
                  )}
                >
                  <span className="w-14 shrink-0 font-mono text-primary">
                    {secondsToMMSS(s.timestamp_seconds) || `${i + 1}.`}
                  </span>
                  <span className="flex-1 text-heading">{s.description}</span>
                  {s.target_weight_grams != null && (
                    <span className="shrink-0 font-mono text-body">{s.target_weight_grams} g</span>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {amounts.length === 0 && !hasSteps && (
        <p className="text-sm text-muted-foreground">
          This recipe has no parameters, ingredients or steps recorded.
        </p>
      )}

      {count > 1 && (
        <p className="text-xs text-muted-foreground">← → or swipe to see the other recipes.</p>
      )}
    </>
  );
}

function AmountList({ rows }: { rows: IngredientLine[] }) {
  return (
    <dl className="flex flex-col">
      {rows.map((row, i) => (
        <div
          key={i}
          className={cn(
            "flex items-baseline justify-between gap-4 py-1.5",
            i > 0 && "border-t border-rule-faint",
          )}
        >
          <dt className="text-base text-heading">{row.name}</dt>
          <dd className="shrink-0 font-mono text-[15px] text-body">{row.amount ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

function OrderStatusBadge({ status }: { status: Order["status"] }) {
  if (status === "completed") return <Badge tone="bag-active">completed</Badge>;
  if (status === "cancelled") return <Badge tone="bag-finished">cancelled</Badge>;
  return <Badge tone="session-active" dot>in progress</Badge>;
}
