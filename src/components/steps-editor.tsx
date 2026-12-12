"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { RecipeStep, RecipeType } from "@/lib/db-types";
import { secondsToMMSS, mmssToSeconds } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const num = (s: string): number | null => {
  if (s.trim() === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

// Ordered steps belonging to EITHER a recipe or a session (exactly one parent).
export function StepsEditor({
  parentField,
  parentId,
  mode,
  readOnly = false,
  size = "default",
  hideHeading = false,
}: {
  parentField: "recipe_id" | "session_id";
  parentId: string;
  mode: RecipeType;
  readOnly?: boolean;
  /** "brew" renders the read view at doing-distance scale (the Make phase). */
  size?: "default" | "brew";
  /** Read view only: the caller draws its own "Steps" heading. */
  hideHeading?: boolean;
}) {
  const [steps, setSteps] = useState<RecipeStep[]>([]);

  async function load() {
    const supabase = createClient();
    const { data } = await supabase
      .from("recipe_steps")
      .select("*")
      .eq(parentField, parentId)
      .order("position", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: true });
    setSteps((data ?? []) as RecipeStep[]);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parentField, parentId]);

  async function addStep() {
    const supabase = createClient();
    const nextPos = steps.reduce((m, s) => Math.max(m, s.position ?? 0), 0) + 1;
    const { error } = await supabase
      .from("recipe_steps")
      .insert({ [parentField]: parentId, position: nextPos });
    if (error) return toast.error(error.message);
    load();
  }

  async function updateStep(id: string, patch: Partial<RecipeStep>) {
    const supabase = createClient();
    const { error } = await supabase.from("recipe_steps").update(patch).eq("id", id);
    if (error) return toast.error(`Save failed: ${error.message}`);
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  async function deleteStep(id: string) {
    const supabase = createClient();
    const { error } = await supabase.from("recipe_steps").delete().eq("id", id);
    if (error) return toast.error(`Delete failed: ${error.message}`);
    setSteps((prev) => prev.filter((s) => s.id !== id));
  }

  async function move(index: number, dir: -1 | 1) {
    const j = index + dir;
    if (j < 0 || j >= steps.length) return;
    const a = steps[index];
    const b = steps[j];
    const posA = a.position ?? index + 1;
    const posB = b.position ?? j + 1;
    const supabase = createClient();
    await supabase.from("recipe_steps").update({ position: posB }).eq("id", a.id);
    await supabase.from("recipe_steps").update({ position: posA }).eq("id", b.id);
    const next = [...steps];
    next[index] = { ...b, position: posA };
    next[j] = { ...a, position: posB };
    next.sort((x, y) => (x.position ?? 0) - (y.position ?? 0));
    setSteps(next);
  }

  const brewed = mode === "brewed_coffee";

  if (readOnly) {
    const big = size === "brew";
    return (
      <div className="flex flex-col gap-3">
        {!hideHeading && (
          <h2 className="font-display text-lg font-semibold tracking-snug text-heading">Steps</h2>
        )}
        {steps.length === 0 ? (
          <p className="text-sm text-muted-foreground">None.</p>
        ) : brewed ? (
          // Brewed-coffee steps: brew mode's row layout at 16px — column labels over unbordered
          // rows, alternate rows faintly tinted. An empty value leaves its cell empty.
          <div className="flex flex-col">
            <div className="grid grid-cols-[64px_minmax(0,1fr)_80px_88px] gap-5 px-4 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <span>Time</span>
              <span>Step</span>
              <span className="text-right">Weight</span>
              <span className="text-right">Flow</span>
            </div>
            <ol className="flex flex-col gap-0.5">
              {steps.map((s, i) => (
                <li
                  key={s.id}
                  className={cn(
                    "grid min-h-10 grid-cols-[64px_minmax(0,1fr)_80px_88px] items-center gap-5 rounded-lg px-4",
                    i % 2 === 1 && "bg-surface-sunken",
                  )}
                >
                  <span className="font-mono text-base text-primary">
                    {secondsToMMSS(s.timestamp_seconds)}
                  </span>
                  <span className="text-base leading-snug text-heading">{s.description}</span>
                  <span className="text-right font-mono text-base text-body">
                    {s.target_weight_grams != null ? `${s.target_weight_grams} g` : null}
                  </span>
                  <span className="text-right font-mono text-sm text-muted-foreground">
                    {s.flow_rate_ml_s != null ? `${s.flow_rate_ml_s} ml/s` : null}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ) : (
          // Specialty prose steps render as an ordered list. The Make phase reads it at
          // doing-distance, at BrewStep's numbers (20px index, 16px text) — but at natural
          // height, not BrewStep's fixed row: prose instructions must never be clamped.
          <ol className="flex flex-col gap-2">
            {steps.map((s, i) => (
              <li
                key={s.id}
                className={
                  big
                    ? "flex items-baseline gap-4 rounded-lg border border-border bg-card px-3 py-2"
                    : "rounded-lg border border-border bg-card px-3 py-2 text-sm"
                }
              >
                <span
                  className={
                    big
                      ? "font-display text-xl font-semibold tabular-nums text-primary"
                      : "mr-2 font-display text-base font-semibold"
                  }
                >
                  {big ? i + 1 : `${i + 1}.`}
                </span>
                <span className={big ? "text-base text-heading" : undefined}>
                  {s.description}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{brewed ? "Steps" : "Ingredients & steps"}</h2>
        <Button size="sm" variant="outline" onClick={addStep}>
          <Plus className="size-4" />
          {brewed ? "Add step" : "Add line"}
        </Button>
      </div>

      {steps.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {steps.map((step, i) => (
            <StepRow
              key={step.id}
              index={i}
              count={steps.length}
              step={step}
              brewed={brewed}
              onUpdate={updateStep}
              onDelete={deleteStep}
              onMove={move}
              numParse={num}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

function StepRow({
  index,
  count,
  step,
  brewed,
  onUpdate,
  onDelete,
  onMove,
  numParse,
}: {
  index: number;
  count: number;
  step: RecipeStep;
  brewed: boolean;
  onUpdate: (id: string, patch: Partial<RecipeStep>) => void;
  onDelete: (id: string) => void;
  onMove: (index: number, dir: -1 | 1) => void;
  numParse: (s: string) => number | null;
}) {
  const [time, setTime] = useState(secondsToMMSS(step.timestamp_seconds));
  const [tw, setTw] = useState(step.target_weight_grams?.toString() ?? "");
  const [flow, setFlow] = useState(step.flow_rate_ml_s?.toString() ?? "");
  const [desc, setDesc] = useState(step.description ?? "");

  // Masked m:ss — digits format from the right (345 → 3:45), iPad keypad friendly.
  function maskTime(raw: string) {
    const d = raw.replace(/\D/g, "").slice(0, 4);
    if (d === "") return setTime("");
    const s = d.slice(-2).padStart(2, "0");
    const m = d.slice(0, -2);
    setTime(`${m === "" ? "0" : String(parseInt(m, 10))}:${s}`);
  }

  return (
    <li className="flex items-start gap-2 rounded-lg border border-border px-3 py-2">
      <span className="mt-2 w-5 text-center text-sm text-muted-foreground">{index + 1}</span>
      <div className="flex flex-col">
        <Button type="button" variant="ghost" size="icon" className="size-8" disabled={index === 0} onClick={() => onMove(index, -1)} aria-label="Move up">
          <ArrowUp className="size-3.5" />
        </Button>
        <Button type="button" variant="ghost" size="icon" className="size-8" disabled={index === count - 1} onClick={() => onMove(index, 1)} aria-label="Move down">
          <ArrowDown className="size-3.5" />
        </Button>
      </div>
      <div className="flex flex-1 flex-col gap-2">
        {brewed && (
          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col gap-1">
              <Label className="text-xs text-muted-foreground">Time (from start)</Label>
              <Input inputMode="numeric" placeholder="m:ss" value={time} onChange={(e) => maskTime(e.target.value)} onBlur={() => onUpdate(step.id, { timestamp_seconds: time.trim() === "" ? null : mmssToSeconds(time) })} className="h-10" />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs text-muted-foreground">To weight (g)</Label>
              <Input inputMode="decimal" placeholder="e.g. 50" value={tw} onChange={(e) => setTw(e.target.value)} onBlur={() => onUpdate(step.id, { target_weight_grams: numParse(tw) })} className="h-10" />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs text-muted-foreground">Flow (ml/s)</Label>
              <Input inputMode="decimal" placeholder="optional" value={flow} onChange={(e) => setFlow(e.target.value)} onBlur={() => onUpdate(step.id, { flow_rate_ml_s: numParse(flow) })} className="h-10" />
            </div>
          </div>
        )}
        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground">
            {brewed ? "Technique / description" : "Ingredient or step"}
          </Label>
          <Textarea
            placeholder={brewed ? "e.g. center pour, slow" : "e.g. 18 g espresso, then 120 g steamed milk"}
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            onBlur={() => onUpdate(step.id, { description: desc.trim() || null })}
            className="min-h-10"
          />
        </div>
      </div>
      <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 text-destructive" onClick={() => onDelete(step.id)} aria-label="Delete">
        <Trash2 className="size-3.5" />
      </Button>
    </li>
  );
}
