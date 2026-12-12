"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EditPanel } from "@/components/edit-panel";
import { RatingDots } from "@/components/rating-dots";
import { SectionHeading } from "@/components/section-heading";
import { cn } from "@/lib/utils";

/**
 * One tasting category as it applies to a coffee. The auto* values are computed by the page from
 * the coffee's completed sessions and never stored; the *Override values come from
 * coffee_feedback and win whenever they are set.
 */
export type FeedbackRow = {
  categoryId: string;
  display: string;
  guidance: string;
  /** Average of the sessions' 1–5 ratings, rounded to 0.5. Null if no session rated it. */
  autoRating: number | null;
  /** How many completed sessions rated this category. */
  ratedCount: number;
  /** The sessions' notes for this category, appended oldest first. Empty if none. */
  autoNotes: string;
  ratingOverride: number | null;
  notesOverride: string | null;
};

/**
 * The coffee's own feedback: each category starts as the average of its sessions, and any
 * category can be overridden with your own number, your own words, or both — or reset back.
 */
/**
 * Overall enjoyment for the coffee. Backed by the existing coffee rating: the 1–10 session
 * overalls averaged (computed by the page) unless `coffees.rating_override` is set.
 */
export type OverallFeedback = {
  /** The session overalls averaged and rounded to a whole number. Null if no session gave one. */
  average: number | null;
  /** How many completed sessions gave an overall. */
  ratedCount: number;
  override: number | null;
};

const OVERALL = "__overall__";

export function CoffeeFeedback({
  coffeeId,
  rows,
  overall,
}: {
  coffeeId: string;
  rows: FeedbackRow[];
  overall: OverallFeedback;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  const overallValue = overall.override ?? overall.average;

  return (
    <section className="flex flex-col gap-3">
      <SectionHeading open={open} onToggle={() => setOpen((o) => !o)} controls="coffee-feedback">
        Feedback
      </SectionHeading>
      {open && (
        <div id="coffee-feedback" className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Each category starts as the average of this coffee&apos;s completed sessions. Override
            any of them to describe the coffee in your own words.
          </p>
          {/* One ruled list. A row opens its editor; the source of each value (session average
              or your own) and the reset live in that editor, not here. */}
          <ul className="overflow-hidden rounded-xl border border-border bg-card">
            {rows.map((row, i) => (
              <li key={row.categoryId} className={cn(i > 0 && "border-t border-rule-faint")}>
                {editing === row.categoryId ? (
                  <div className="p-2">
                    <CategoryEditor coffeeId={coffeeId} row={row} onDone={() => setEditing(null)} />
                  </div>
                ) : (
                  <CategoryView row={row} onEdit={() => setEditing(row.categoryId)} />
                )}
              </li>
            ))}
            {/* Overall enjoyment closes the categories, as it does in a session's Feedback. */}
            <li className={cn(rows.length > 0 && "border-t border-rule-faint")}>
              {editing === OVERALL ? (
                <div className="p-2">
                  <OverallEditor coffeeId={coffeeId} overall={overall} onDone={() => setEditing(null)} />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditing(OVERALL)}
                  aria-label="Edit overall enjoyment"
                  className={ROW}
                >
                  <span className="text-[15px] font-semibold text-heading">Overall enjoyment</span>
                  <span className="shrink-0 font-mono text-sm text-heading">
                    {overallValue != null ? `${fmt(overallValue)} / 10` : "—"}
                  </span>
                </button>
              )}
            </li>
          </ul>
        </div>
      )}
    </section>
  );
}

const ROW =
  "flex w-full items-center justify-between gap-4 px-4 py-[11px] text-left transition-colors hover:bg-surface-selected/60";

/** Where a value comes from: the session average, or your own. Shown in the editors only. */
function sourceLine(override: boolean, ratedCount: number, notesOverride = false) {
  return (
    (override
      ? "Your rating"
      : ratedCount > 0
        ? `Average of ${ratedCount} session${ratedCount === 1 ? "" : "s"}`
        : "Not rated in any session yet") + (notesOverride ? " · your notes" : "")
  );
}

function OverallEditor({
  coffeeId,
  overall,
  onDone,
}: {
  coffeeId: string;
  overall: OverallFeedback;
  onDone: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState(overall.override != null ? fmt(overall.override) : "");

  async function reset() {
    setBusy(true);
    const { error } = await createClient()
      .from("coffees")
      .update({ rating_override: null })
      .eq("id", coffeeId);
    setBusy(false);
    if (error) {
      toast.error(`Could not reset overall enjoyment: ${error.message}`);
      return;
    }
    onDone();
    startTransition(() => router.refresh());
  }

  async function save() {
    let next: number | null = null;
    if (value.trim() !== "") {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 0 || n > 10) {
        toast.error("Overall enjoyment must be between 0 and 10.");
        return;
      }
      next = Math.round(n);
    }
    setBusy(true);
    const { error } = await createClient()
      .from("coffees")
      .update({ rating_override: next })
      .eq("id", coffeeId);
    setBusy(false);
    if (error) {
      toast.error(`Could not save overall enjoyment: ${error.message}`);
      return;
    }
    onDone();
    startTransition(() => router.refresh());
  }

  return (
    <EditPanel
      title="Overall enjoyment"
      onCancel={onDone}
      onSave={save}
      saving={busy || pending}
    >
      <SourceRow
        text={sourceLine(overall.override != null, overall.ratedCount)}
        onReset={overall.override != null ? reset : undefined}
        resetLabel="Reset overall enjoyment to the session average"
        disabled={busy || pending}
      />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="fb-overall">Rating (0–10)</Label>
        <Input
          id="fb-overall"
          type="number"
          inputMode="numeric"
          min={0}
          max={10}
          step={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={overall.average != null ? `Average: ${fmt(overall.average)}` : "No average yet"}
          className="h-11 w-40"
        />
        <p className="text-xs text-muted-foreground">Leave empty to use the session average. Standalone, whole numbers 0–10.</p>
      </div>
    </EditPanel>
  );
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function CategoryView({ row, onEdit }: { row: FeedbackRow; onEdit: () => void }) {
  const rating = row.ratingOverride ?? row.autoRating;
  const notes = row.notesOverride ?? row.autoNotes;
  return (
    <button type="button" onClick={onEdit} aria-label={`Edit ${row.display}`} className={ROW}>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[15px] font-medium text-heading">{row.display}</span>
        {notes && <span className="whitespace-pre-wrap text-[13px] text-muted-foreground">{notes}</span>}
      </span>
      <RatingDots value={rating} className="shrink-0" />
    </button>
  );
}

/** The editor's first line: where the value comes from, and Reset when it's your own. */
function SourceRow({
  text,
  onReset,
  resetLabel,
  disabled,
}: {
  text: string;
  onReset?: () => void;
  resetLabel: string;
  disabled: boolean;
}) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-3">
      <span className="text-xs text-muted-foreground">{text}</span>
      {onReset && (
        <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={onReset} aria-label={resetLabel}>
          <RotateCcw />
          Reset
        </Button>
      )}
    </div>
  );
}

/**
 * Edits one category's override. Each half is judged on its own:
 *   rating — empty means "use the average"; any number is your override.
 *   notes  — starts as what is shown now; saving text identical to the appended session notes
 *            stores no override, so later sessions keep flowing in until you actually change it.
 */
function CategoryEditor({
  coffeeId,
  row,
  onDone,
}: {
  coffeeId: string;
  row: FeedbackRow;
  onDone: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState(row.ratingOverride != null ? fmt(row.ratingOverride) : "");
  const [notes, setNotes] = useState(row.notesOverride ?? row.autoNotes);
  const overridden = row.ratingOverride != null || row.notesOverride != null;

  async function reset() {
    setBusy(true);
    const { error } = await createClient()
      .from("coffee_feedback")
      .delete()
      .eq("coffee_id", coffeeId)
      .eq("category_id", row.categoryId);
    setBusy(false);
    if (error) {
      toast.error(`Could not reset ${row.display}: ${error.message}`);
      return;
    }
    onDone();
    startTransition(() => router.refresh());
  }

  async function save() {
    let ratingOverride: number | null = null;
    if (rating.trim() !== "") {
      const n = Number(rating);
      if (!Number.isFinite(n) || n < 1 || n > 5) {
        toast.error("Rating must be between 1 and 5.");
        return;
      }
      ratingOverride = Math.round(n * 2) / 2;
    }
    const notesOverride = notes === row.autoNotes ? null : notes;

    setBusy(true);
    const supabase = createClient();
    const { error } =
      ratingOverride == null && notesOverride == null
        ? // Nothing differs from the default: that IS the reset state.
          await supabase
            .from("coffee_feedback")
            .delete()
            .eq("coffee_id", coffeeId)
            .eq("category_id", row.categoryId)
        : await supabase.from("coffee_feedback").upsert(
            {
              coffee_id: coffeeId,
              category_id: row.categoryId,
              rating_override: ratingOverride,
              notes_override: notesOverride,
            },
            { onConflict: "coffee_id,category_id" },
          );
    setBusy(false);
    if (error) {
      toast.error(`Could not save ${row.display}: ${error.message}`);
      return;
    }
    onDone();
    startTransition(() => router.refresh());
  }

  const ratingId = `fb-rating-${row.categoryId}`;
  const notesId = `fb-notes-${row.categoryId}`;

  return (
    <EditPanel
      title={row.display}
      description={row.guidance}
      onCancel={onDone}
      onSave={save}
      saving={busy || pending}
    >
      <SourceRow
        text={sourceLine(row.ratingOverride != null, row.ratedCount, row.notesOverride != null)}
        onReset={overridden ? reset : undefined}
        resetLabel={`Reset ${row.display} to the session average`}
        disabled={busy || pending}
      />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={ratingId}>Rating (1–5)</Label>
        <Input
          id={ratingId}
          inputMode="decimal"
          value={rating}
          onChange={(e) => setRating(e.target.value)}
          placeholder={row.autoRating != null ? `Average: ${fmt(row.autoRating)}` : "No average yet"}
          className="h-11 w-40"
        />
        <p className="text-xs text-muted-foreground">Leave empty to use the session average. 0.5 steps.</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={notesId}>Notes</Label>
        <Textarea
          id={notesId}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Your description of this category"
          className="min-h-24"
        />
        {row.notesOverride == null && row.autoNotes && (
          <p className="text-xs text-muted-foreground">
            Pre-filled from your sessions. Edit it to make it yours.
          </p>
        )}
      </div>
    </EditPanel>
  );
}
