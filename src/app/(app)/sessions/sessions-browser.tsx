"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, Plus, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SessionStatusBadge } from "@/components/status-badge";
import { cn } from "@/lib/utils";

export type SessionRow = {
  id: string;
  status: "active" | "complete";
  recipe_type: "brewed_coffee" | "specialty_drink";
  created_at: string;
  brewed_at: string | null;
  title: string;
  method: string | null;
  rating: number | null;
};

type StatusScope = "all" | "active" | "complete";
type TypeScope = "all" | "brewed_coffee" | "specialty_drink";

type Filters = {
  q: string;
  status: StatusScope;
  type: TypeScope;
  from: string;
  to: string;
};

/** How far back history reaches before you ask for more. */
const HISTORY_WINDOW_DAYS = 30;

const STATUS_SCOPES: { v: StatusScope; label: string }[] = [
  { v: "all", label: "All" },
  { v: "active", label: "Active" },
  { v: "complete", label: "History" },
];

const TYPE_SCOPES: { v: TypeScope; label: string }[] = [
  { v: "all", label: "All" },
  { v: "brewed_coffee", label: "Brewed" },
  { v: "specialty_drink", label: "Specialty" },
];

/**
 * `days` ago as YYYY-MM-DD in LOCAL time.
 *
 * Built from local parts rather than toISOString(), which converts to UTC and would land on the
 * wrong calendar day for most of the evening in a negative-offset timezone. A whole number of
 * days back rather than one calendar month, so the window is the same length every month and
 * there is no "Mar 31 minus a month" ambiguity to reason about.
 */
function daysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function defaultFilters(): Filters {
  return { q: "", status: "all", type: "all", from: daysAgo(HISTORY_WINDOW_DAYS), to: "" };
}

/** A session's own date: when it was brewed, or when it was started if it never completed. */
function rowDate(s: SessionRow): string {
  return (s.brewed_at ?? s.created_at).slice(0, 10);
}

// The sessions index. No list rail: the app discourages incomplete sessions, so there is
// rarely a set of in-flight items worth a persistent column — the list IS the page.
//
// Active is the working set and is always open. History is collapsed, and reaches back 30 days
// rather than forever: it is a record, consulted deliberately, and an unbounded list of every
// session ever pushes the live work off the screen.
export function SessionsBrowser({ rows }: { rows: SessionRow[] }) {
  // Captured once per mount so the window does not shift under a tab left open overnight, and
  // so "is this filter still the default?" stays a stable comparison.
  const [defaults] = useState(defaultFilters);
  const [filters, setFilters] = useState<Filters>(defaults);
  const [historyOpen, setHistoryOpen] = useState(false);

  const set = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    setFilters((f) => ({ ...f, [key]: value }));

  const { active, history, olderCount } = useMemo(() => {
    const needle = filters.q.trim().toLowerCase();

    const matchesText = (s: SessionRow) =>
      !needle || `${s.title} ${s.method ?? ""}`.toLowerCase().includes(needle);
    const matchesType = (s: SessionRow) =>
      filters.type === "all" || s.recipe_type === filters.type;
    const inRange = (s: SessionRow) => {
      const d = rowDate(s);
      if (filters.from && d < filters.from) return false;
      if (filters.to && d > filters.to) return false;
      return true;
    };

    const base = rows.filter((s) => matchesText(s) && matchesType(s));
    const completed = base.filter((s) => s.status === "complete");

    return {
      // Deliberately NOT date-filtered. An active session is in-flight work; dropping one out
      // of view because it was started five weeks ago would mean losing track of it, and its
      // date is meaningless anyway until it is brewed.
      active: base.filter((s) => s.status === "active"),
      history: completed.filter(inRange),
      olderCount: completed.length - completed.filter(inRange).length,
    };
  }, [rows, filters]);

  // Searching with History collapsed would otherwise look like a search that found nothing.
  const historyExpanded = historyOpen || filters.q.trim() !== "";

  const showActive = filters.status !== "complete";
  const showHistory = filters.status !== "active";

  const rangeLabel = filters.from
    ? filters.to
      ? `${filters.from} to ${filters.to}`
      : filters.from === defaults.from
        ? `last ${HISTORY_WINDOW_DAYS} days`
        : `since ${filters.from}`
    : filters.to
      ? `up to ${filters.to}`
      : "all time";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl">Sessions</h1>
        <Button asChild>
          <Link href="/sessions/new">
            <Plus />
            Start a session
          </Link>
        </Button>
      </div>

      <FilterBar
        filters={filters}
        defaults={defaults}
        set={set}
        onClear={() => setFilters(defaults)}
        resultCount={active.length + history.length}
        totalCount={rows.length}
        windowDays={HISTORY_WINDOW_DAYS}
      />

      {showActive && (
        <section className="flex flex-col gap-2">
          <h2 className="eyebrow">Active</h2>
          {active.length === 0 ? (
            <p className="text-sm text-muted-foreground">No active sessions.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {active.map((s) => (
                <Item key={s.id} s={s} />
              ))}
            </ul>
          )}
        </section>
      )}

      {showHistory && (
        <section className="flex flex-col gap-2">
          <button
            type="button"
            aria-expanded={historyExpanded}
            onClick={() => setHistoryOpen((v) => !v)}
            className="flex min-h-9 items-center gap-2 text-left"
          >
            <h2 className="eyebrow">History</h2>
            {/* The older count belongs in the COLLAPSED header too. Without it a window that
                happens to contain nothing reads as "History: 0" with no hint that there are
                sessions one click away — which is how a working filter gets mistaken for a
                broken page. */}
            <span className="text-xs tabular-nums text-muted-foreground">
              {history.length} · {rangeLabel}
              {olderCount > 0 && ` · ${olderCount} older`}
            </span>
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform",
                historyExpanded && "rotate-180",
              )}
            />
          </button>

          {historyExpanded && (
            <>
              {history.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No sessions in this range.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {history.map((s) => (
                    <Item key={s.id} s={s} />
                  ))}
                </ul>
              )}

              {/* Never hide rows silently: say how many are outside the window and offer the
                  one click that reveals them. */}
              {olderCount > 0 && (
                <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  {olderCount} older {olderCount === 1 ? "session" : "sessions"} outside this
                  range.
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      set("from", "");
                      set("to", "");
                    }}
                  >
                    Show all time
                  </Button>
                </p>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

/**
 * Collapsed by default. Collapsed it still reports what is being filtered, so a narrowed list
 * can never be mistaken for an empty one.
 */
function FilterBar({
  filters,
  defaults,
  set,
  onClear,
  resultCount,
  totalCount,
  windowDays,
}: {
  filters: Filters;
  defaults: Filters;
  set: <K extends keyof Filters>(key: K, value: Filters[K]) => void;
  onClear: () => void;
  resultCount: number;
  totalCount: number;
  windowDays: number;
}) {
  const [open, setOpen] = useState(false);

  // Counted against the DEFAULTS, not against empty: the 30-day window is the starting point,
  // so it is not something the user "applied" and should not read as an active filter.
  const activeCount = (Object.keys(defaults) as (keyof Filters)[]).filter(
    (k) => filters[k] !== defaults[k],
  ).length;

  return (
    <section className="rounded-xl border border-border bg-surface-sunken">
      <div className="flex items-center gap-2 px-4 py-2.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-9 flex-1 items-center gap-2 text-left text-sm font-medium text-body transition-colors hover:text-heading"
        >
          <Search className="size-4 shrink-0 text-muted-foreground" />
          Search &amp; filter
          {activeCount > 0 && (
            <Badge variant="secondary">
              {activeCount} {activeCount === 1 ? "filter" : "filters"}
            </Badge>
          )}
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180",
            )}
          />
        </button>

        {activeCount > 0 && (
          <>
            <span className="text-xs tabular-nums text-muted-foreground">
              {resultCount} of {totalCount}
            </span>
            <Button size="xs" variant="ghost" onClick={onClear}>
              <X />
              Reset
            </Button>
          </>
        )}
      </div>

      {open && (
        <div className="flex flex-col gap-4 border-t border-border px-4 py-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sessions-q">Search</Label>
            <Input
              id="sessions-q"
              value={filters.q}
              onChange={(e) => set("q", e.target.value)}
              placeholder="Coffee, recipe, or method"
            />
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:gap-8">
            <div className="flex flex-col gap-1.5">
              <Label>Status</Label>
              <div className="flex flex-wrap gap-1.5">
                {STATUS_SCOPES.map((s) => (
                  <Button
                    key={s.v}
                    size="xs"
                    variant={filters.status === s.v ? "default" : "outline"}
                    aria-pressed={filters.status === s.v}
                    onClick={() => set("status", s.v)}
                  >
                    {s.label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label>Type</Label>
              <div className="flex flex-wrap gap-1.5">
                {TYPE_SCOPES.map((t) => (
                  <Button
                    key={t.v}
                    size="xs"
                    variant={filters.type === t.v ? "default" : "outline"}
                    aria-pressed={filters.type === t.v}
                    onClick={() => set("type", t.v)}
                  >
                    {t.label}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sessions-from">Brewed from</Label>
                <Input
                  id="sessions-from"
                  type="date"
                  value={filters.from}
                  max={filters.to || undefined}
                  onChange={(e) => set("from", e.target.value)}
                  className="w-auto"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sessions-to">Brewed to</Label>
                <Input
                  id="sessions-to"
                  type="date"
                  value={filters.to}
                  min={filters.from || undefined}
                  onChange={(e) => set("to", e.target.value)}
                  className="w-auto"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Defaults to the last {windowDays} days, and applies to History only — active
              sessions always show. Clear both dates for all time.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

function Item({ s }: { s: SessionRow }) {
  const date = s.brewed_at ?? s.created_at;
  const meta = [
    date ? new Date(date).toLocaleDateString() : null,
    s.method,
    s.rating != null ? `${s.rating}/10` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <li>
      <Link
        href={`/sessions/${s.id}`}
        className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 transition-colors hover:bg-surface-selected"
      >
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium text-heading">{s.title}</span>
          {meta && <span className="text-sm text-muted-foreground">{meta}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <Badge variant="secondary">
            {s.recipe_type === "brewed_coffee" ? "Brewed" : "Specialty"}
          </Badge>
          <SessionStatusBadge status={s.status} />
        </span>
      </Link>
    </li>
  );
}
