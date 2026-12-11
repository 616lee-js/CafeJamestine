import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { RecipeStep, Session } from "@/lib/db-types";
import { secondsToMMSS } from "@/lib/format";
import { BrewStep } from "@/components/brew-step";
import { CompleteButton } from "./complete-button";

export const dynamic = "force-dynamic";

type Joined = Session & {
  coffee_bags: { coffees: { name: string | null } | null } | null;
  recipes: { name: string | null } | null;
  brew_methods: { name: string | null } | null;
};

// Full-screen brew reference, read from an eye-level mount at 1–2 feet. Read-only: no
// inputs, and no timer — the user's own equipment owns timing.
export default async function BrewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data } = await supabase
    .from("sessions")
    .select("*, coffee_bags(coffees(name)), recipes(name), brew_methods(name)")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const session = data as unknown as Joined;

  // A completed session is a record to look back on, not something to brew again — send it to
  // its recap rather than locking the screen into the step list.
  if (session.status === "complete") {
    redirect(`/sessions/${id}`);
  }

  // Specialty drinks are made inside the workflow (the Make phase), not on the mount.
  if (session.recipe_type === "specialty_drink") {
    redirect(`/sessions/${id}?phase=make`);
  }

  const { data: grinder } = session.grinder_id
    ? await supabase.from("equipment").select("name").eq("id", session.grinder_id).maybeSingle()
    : { data: null };

  const { data: stepRows } = await supabase
    .from("recipe_steps")
    .select("*")
    .eq("session_id", id)
    .order("position", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true });
  const steps = (stepRows ?? []) as RecipeStep[];

  const title =
    session.coffee_bags?.coffees?.name ?? session.recipes?.name ?? "Session";
  const subtitle = [session.brew_methods?.name, grinder?.name].filter(Boolean).join(" · ");

  const params_ = [
    { caption: "Dose", value: session.dose_grams, unit: "g" },
    { caption: "Water", value: session.water_grams, unit: "g" },
    { caption: "Temp", value: session.water_temp_celsius, unit: "°C" },
    { caption: "Grind", value: session.grind_setting, unit: null },
  ];

  // Brew mode is read from a mount mid-pour, so the whole recipe must be visible at a glance.
  // Everything is a FIXED size (the brew-* type tokens and --brew-row), the same at every step
  // count: ten steps fit an iPad in landscape with room to spare. Should a recipe ever run
  // longer, the steps area scrolls rather than squeezing or cutting rows.
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      <header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-2">
        <Link
          href={`/sessions/${id}`}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-heading"
        >
          <ArrowLeft className="size-4" />
          Back to Plan
        </Link>
        <span className="flex items-center gap-2">
          <span aria-hidden className="size-2 rounded-full bg-phase-brew" />
          <span className="text-xs font-semibold uppercase tracking-wide text-phase-brew">
            Brew
          </span>
        </span>
      </header>

      <main className="mx-auto flex w-full min-h-0 max-w-[var(--brew-measure)] flex-1 flex-col gap-3 overflow-y-auto px-6 py-3">
        {/* Title and method share one baseline row. */}
        <div className="flex shrink-0 flex-wrap items-baseline gap-x-3">
          <h1 className="font-display text-brew-title font-semibold tracking-tight text-heading">
            {title}
          </h1>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>

        {/* Parameter tiles — the numbers you read from across the bar. */}
        <div className="grid shrink-0 grid-cols-2 gap-2 min-[40rem]:grid-cols-4">
          {params_.map((p) => (
            <div
              key={p.caption}
              className="flex items-baseline justify-between rounded-xl border border-border bg-card px-4 py-3"
            >
              <span className="text-brew-label font-semibold uppercase tracking-wide text-muted-foreground">
                {p.caption}
              </span>
              <span className="flex items-baseline gap-1">
                <span className="font-display text-brew-value font-semibold tabular-nums text-heading">
                  {p.value ?? "—"}
                </span>
                {p.unit && p.value != null && (
                  <span className="text-base font-medium text-muted-foreground">{p.unit}</span>
                )}
              </span>
            </div>
          ))}
        </div>

        <span className="shrink-0 text-brew-label font-semibold uppercase tracking-wide text-muted-foreground">
          Pour steps
        </span>
        {steps.length === 0 ? (
          <p className="text-brew-step text-muted-foreground">No steps recorded.</p>
        ) : (
          <ol className="grid shrink-0 gap-1">
            {steps.map((s) => (
              <BrewStep
                key={s.id}
                time={secondsToMMSS(s.timestamp_seconds) || "—"}
                description={s.description}
                amounts={[
                  s.target_weight_grams != null ? `${s.target_weight_grams} g` : null,
                  s.flow_rate_ml_s != null ? `${s.flow_rate_ml_s} ml/s` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
            ))}
          </ol>
        )}
      </main>

      <footer className="shrink-0 border-t border-border bg-background px-6 py-2">
        <div className="mx-auto w-full max-w-[var(--brew-measure)]">
          <CompleteButton sessionId={id} />
        </div>
      </footer>
    </div>
  );
}
