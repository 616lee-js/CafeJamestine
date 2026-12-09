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

const EMPTY: Filters = { q: "", status: "all", type: "all", from: "", to: "" };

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

/** A session's own date: when it was brewed, or when it was started if it never completed. */
function rowDate(s: SessionRow): string {
  return (s.brewed_at ?? s.created_at).slice(0, 10);
}

// The sessions index. No list rail: the app discourages incomplete sessions, so there is
// rarely a set of in-flight items worth a persistent column — the list IS the page. Search and
// filters live in a bar that stays collapsed until asked for, so the default view is the
// sessions themselves rather than controls for them.
export function SessionsBrowser({ rows }: { rows: SessionRow[] }) {
  const [filters, setFilters] = useState<Filters>(EMPTY);

  const set = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    setFilters((f) => ({ ...f, [key]: value }));

  const matched = useMemo(() => {
    const needle = filters.q.trim().toLowerCase();
    return rows.filter((s) => {
      if (needle && !`${s.title} ${s.method ?? ""}`.toLowerCase().includes(needle)) return false;
      if (filters.status !== "all" && s.status !== filters.status) return false;
      if (filters.type !== "all" && s.recipe_type !== filters.type) return false;
      const d = rowDate(s);
      if (filters.from && d < filters.from) return false;
      if (filters.to && d > filters.to) return false;
      return true;
    });
  }, [rows, filters]);

  const active = matched.filter((r) => r.status === "active");
  const history = matched.filter((r) => r.status === "complete");
  const groups: { label: string; items: SessionRow[] }[] = [];
  if (filters.status !== "complete") groups.push({ label: "Active", items: active });
  if (filters.status !== "active") groups.push({ label: "History", items: history });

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
        set={set}
        onClear={() => setFilters(EMPTY)}
        resultCount={matched.length}
        totalCount={rows.length}
      />

      {groups.map((g) => (
        <section key={g.label} className="flex flex-col gap-2">
          <h2 className="eyebrow">{g.label}</h2>
          {g.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">No {g.label.toLowerCase()} sessions.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {g.items.map((s) => (
                <Item key={s.id} s={s} />
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

/**
 * Collapsed by default. Collapsed it is a single row that still reports what is being filtered,
 * so a narrowed list can never look like an empty one.
 */
function FilterBar({
  filters,
  set,
  onClear,
  resultCount,
  totalCount,
}: {
  filters: Filters;
  set: <K extends keyof Filters>(key: K, value: Filters[K]) => void;
  onClear: () => void;
  resultCount: number;
  totalCount: number;
}) {
  const [open, setOpen] = useState(false);

  const activeCount =
    (filters.q.trim() !== "" ? 1 : 0) +
    (filters.status !== "all" ? 1 : 0) +
    (filters.type !== "all" ? 1 : 0) +
    (filters.from !== "" ? 1 : 0) +
    (filters.to !== "" ? 1 : 0);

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
              Clear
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

          {/* Dates match on the session's own date — brewed_at, or created_at if never brewed. */}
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
