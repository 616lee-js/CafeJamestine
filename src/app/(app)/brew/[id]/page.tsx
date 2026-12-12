import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { RecipeStep, Session } from "@/lib/db-types";
import { secondsToMMSS } from "@/lib/format";
import { BrewStep, BrewStepLabels } from "@/components/brew-step";
import { CompleteButton } from "./complete-button";

export const dynamic = "force-dynamic";

type Joined = Session & {
  coffee_bags: { coffees: { name: string | null } | null } | null;
  recipes: { name: string | null } | null;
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
    .select("*, coffee_bags(coffees(name)), recipes(name)")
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

  const { data: stepRows } = await supabase
    .from("recipe_steps")
    .select("*")
    .eq("session_id", id)
    .order("position", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true });
  const steps = (stepRows ?? []) as RecipeStep[];

  const title =
    session.coffee_bags?.coffees?.name ?? session.recipes?.name ?? "Session";

  // The pour-steps view: read from a mount mid-pour, so it carries only what is needed while
  // pouring — the steps. Dose, water, temperature and grind belong to the Plan phase, not here.
  // It sits inside the app shell (the global header stays), and fills exactly the viewport left
  // beneath it: the negative margins cancel the shell's vertical padding. Sizes are fixed; a
  // recipe longer than the screen scrolls its steps rather than squeezing them.
  return (
    <div className="-mt-6 -mb-12 flex h-[calc(100dvh-var(--topbar-height))] flex-col overflow-hidden">
      {/* A div, not <main>: the app shell already provides the page's one <main>. */}
      <div className="mx-auto flex w-full min-h-0 max-w-[var(--brew-measure)] flex-1 flex-col gap-4 overflow-y-auto px-8 pt-3.5">
        <div className="grid min-h-12 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4">
          <Link
            href={`/sessions/${id}`}
            className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-muted-foreground hover:text-heading"
          >
            <ArrowLeft className="size-4" />
            Back to Plan
          </Link>
          <h1 className="text-center font-display text-brew-title font-semibold tracking-tight text-heading">
            {title}
          </h1>
          <span className="inline-flex items-center gap-[7px] justify-self-end rounded-full bg-phase-brew-soft px-3 py-[5px] text-xs font-semibold uppercase tracking-wide text-phase-brew">
            <span aria-hidden className="size-[7px] rounded-full bg-phase-brew" />
            Brew
          </span>
        </div>

        {steps.length === 0 ? (
          <p className="text-brew-step text-muted-foreground">No steps recorded.</p>
        ) : (
          <div className="flex shrink-0 flex-col">
            <BrewStepLabels />
            <ol className="flex flex-col gap-0.5">
              {steps.map((s, i) => (
                <BrewStep
                  key={s.id}
                  className={i % 2 === 1 ? "bg-surface-sunken" : undefined}
                  time={secondsToMMSS(s.timestamp_seconds) || null}
                  description={s.description}
                  weight={s.target_weight_grams != null ? `${s.target_weight_grams} g` : null}
                  flow={s.flow_rate_ml_s != null ? `${s.flow_rate_ml_s} ml/s` : null}
                />
              ))}
            </ol>
          </div>
        )}
      </div>

      <footer className="shrink-0 border-t border-border bg-background px-6 py-2">
        <div className="mx-auto w-full max-w-[var(--brew-measure)]">
          <CompleteButton sessionId={id} />
        </div>
      </footer>
    </div>
  );
}
