"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Coffee, GlassWater } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { RecipeType } from "@/lib/db-types";
import { Button } from "@/components/ui/button";
import { isRedirectError } from "@/components/action-button";
import { createSession } from "../actions";

type ActiveCoffee = { coffeeId: string; name: string; activeBagId: string };
type RecipeOpt = { id: string; name: string | null; is_standard: boolean; coffees: string[] };
type SessionOpt = { id: string; label: string };

const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString() : "draft");

export function NewSessionWizard() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [recipeType, setRecipeType] = useState<RecipeType | null>(null);
  const [coffee, setCoffee] = useState<ActiveCoffee | null>(null);
  const [busy, setBusy] = useState(false);

  const [activeCoffees, setActiveCoffees] = useState<ActiveCoffee[]>([]);
  const [recipes, setRecipes] = useState<RecipeOpt[]>([]);
  const [sessions, setSessions] = useState<SessionOpt[]>([]);

  // load active-bag coffees when entering the coffee step
  useEffect(() => {
    if (step !== 2) return;
    const supabase = createClient();
    supabase
      .from("coffee_bags")
      .select("id, coffee_id, coffees(name)")
      .eq("status", "active")
      .then(({ data }) => {
        const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
        const map = new Map<string, ActiveCoffee>();
        for (const r of rows) {
          const cid = String(r.coffee_id);
          const name = (r.coffees as { name: string | null } | null)?.name ?? "Untitled coffee";
          if (!map.has(cid)) map.set(cid, { coffeeId: cid, name, activeBagId: String(r.id) });
        }
        setActiveCoffees([...map.values()]);
      });
  }, [step]);

  // load sources when entering the source step
  useEffect(() => {
    if (step !== 3 || !recipeType) return;
    const supabase = createClient();
    supabase
      .from("recipes")
      .select("id, name, is_standard, recipe_coffees(coffees(name))")
      .eq("recipe_type", recipeType)
      .order("name")
      .then(({ data }) => {
        const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
        setRecipes(
          rows.map((r) => ({
            id: String(r.id),
            name: (r.name as string | null) ?? null,
            is_standard: Boolean(r.is_standard),
            // Many-to-many now: a recipe can be filed under any number of coffees.
            coffees: ((r.recipe_coffees as { coffees: { name: string | null } | null }[] | null) ?? [])
              .map((l) => l.coffees?.name)
              .filter((n): n is string => !!n)
              .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })),
          })),
        );
      });

    const sessionsQuery =
      recipeType === "brewed_coffee" && coffee
        ? supabase
            .from("sessions")
            .select("id, created_at, brewed_at, coffee_bags!inner(coffee_id, coffees(name)), brew_methods(name)")
            .eq("recipe_type", "brewed_coffee")
            .eq("coffee_bags.coffee_id", coffee.coffeeId)
            .order("created_at", { ascending: false })
        : supabase
            .from("sessions")
            .select("id, created_at, brewed_at, recipes(name)")
            .eq("recipe_type", recipeType)
            .order("created_at", { ascending: false })
            .limit(20);
    sessionsQuery.then(({ data }) => {
      const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
      setSessions(
        rows.map((r) => {
          const date = (r.brewed_at as string | null) ?? (r.created_at as string | null) ?? null;
          if (recipeType === "brewed_coffee") {
            const cn =
              (r.coffee_bags as { coffees: { name: string | null } | null } | null)?.coffees?.name ??
              coffee?.name ??
              "";
            const mn = (r.brew_methods as { name: string } | null)?.name ?? "";
            return { id: String(r.id), label: [fmtDate(date), cn, mn].filter(Boolean).join(" · ") };
          }
          const rn = (r.recipes as { name: string | null } | null)?.name ?? "";
          return { id: String(r.id), label: [fmtDate(date), rn].filter(Boolean).join(" · ") };
        }),
      );
    });
  }, [step, recipeType, coffee]);

  function chooseType(t: RecipeType) {
    setRecipeType(t);
    setStep(t === "brewed_coffee" ? 2 : 3);
  }

  async function start(source: "new" | "session" | "recipe", sourceId?: string) {
    if (!recipeType) return;
    setBusy(true);
    try {
      await createSession({
        recipeType,
        coffeeBagId: recipeType === "brewed_coffee" ? (coffee?.activeBagId ?? null) : null,
        source,
        sourceId: sourceId ?? null,
      });
    } catch (e) {
      if (isRedirectError(e)) return; // createSession redirected — navigation, not an error
      setBusy(false);
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="flex max-w-[var(--detail-measure)] flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <Link href="/sessions" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-heading">
          <ArrowLeft className="size-4" />
          Sessions
        </Link>
        <div className="flex items-center gap-3">
          <span className="eyebrow">Step {step} of 3</span>
          {step > 1 && (
            <Button variant="ghost" size="sm" onClick={() => setStep(step === 3 && recipeType === "brewed_coffee" ? 2 : 1)} disabled={busy}>
              Back
            </Button>
          )}
        </div>
      </div>

      {step === 1 && (
        <div className="flex flex-col gap-4">
          <h1 className="text-3xl">Start a session</h1>
          <p className="text-sm text-muted-foreground">What are you making? (This sets the type — permanent.)</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <TypeTile
              icon={<Coffee className="size-8 text-primary" />}
              label="Brewed coffee"
              description="Pour-over and similar: a coffee, a recipe, timed pours."
              onClick={() => chooseType("brewed_coffee")}
            />
            <TypeTile
              icon={<GlassWater className="size-8 text-primary" />}
              label="Specialty drink"
              description="Lattes and signature drinks: ingredients and prose steps."
              onClick={() => chooseType("specialty_drink")}
            />
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="flex flex-col gap-4">
          <h1 className="text-3xl">Select coffee</h1>
          <p className="text-sm text-muted-foreground">Only coffees with an active bag can be brewed.</p>
          {activeCoffees.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No coffees have an active bag. Set a bag to active on a coffee first.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {activeCoffees.map((c) => (
                <li key={c.coffeeId}>
                  <ChoiceRow
                    title={c.name}
                    onClick={() => { setCoffee(c); setStep(3); }}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {step === 3 && (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h1 className="text-3xl">Parameter source</h1>
            <p className="text-sm text-muted-foreground">
              {recipeType === "brewed_coffee" ? `Brewed coffee${coffee ? ` · ${coffee.name}` : ""}` : "Specialty drink"}
            </p>
          </div>

          <Button size="hero" onClick={() => start("new")} disabled={busy} className="w-full justify-start">
            Build new (blank)
          </Button>

          <section className="flex flex-col gap-2">
            <h2 className="eyebrow">Clone a recipe</h2>
            {recipes.length === 0 ? (
              <p className="text-sm text-muted-foreground">No recipes of this type.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {recipes.map((r) => (
                  <li key={r.id}>
                    <ChoiceRow
                      title={r.name || "Untitled recipe"}
                      trailing={
                        r.is_standard
                          ? "standard"
                          : r.coffees.length === 0
                            ? null
                            : r.coffees.length === 1
                              ? r.coffees[0]
                              : `${r.coffees.length} coffees`
                      }
                      disabled={busy}
                      onClick={() => start("recipe", r.id)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="eyebrow">Clone a prior session</h2>
            {sessions.length === 0 ? (
              <p className="text-sm text-muted-foreground">No prior sessions.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {sessions.map((s) => (
                  <li key={s.id}>
                    <ChoiceRow title={s.label} disabled={busy} onClick={() => start("session", s.id)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function TypeTile({
  icon,
  label,
  description,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-start gap-2 rounded-2xl border border-border bg-card p-6 text-left shadow-sm transition-colors hover:border-ring hover:bg-surface-selected"
    >
      {icon}
      <span className="font-display text-xl font-semibold tracking-snug text-heading">
        {label}
      </span>
      <span className="text-sm text-muted-foreground">{description}</span>
    </button>
  );
}

function ChoiceRow({
  title,
  meta,
  trailing,
  disabled,
  onClick,
}: {
  title: string;
  meta?: string | null;
  trailing?: string | null;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-left transition-colors hover:bg-surface-selected disabled:opacity-50"
    >
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium text-heading">{title}</span>
        {meta && <span className="text-sm text-muted-foreground">{meta}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-3">
        {trailing && <span className="text-sm text-muted-foreground">{trailing}</span>}
        <ArrowRight className="size-4 text-muted-foreground" />
      </span>
    </button>
  );
}
