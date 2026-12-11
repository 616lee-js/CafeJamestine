"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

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
  /** The session overalls averaged and rounded to 0.5. Null if no session gave one. */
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

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 className="font-display text-lg font-semibold tracking-snug text-heading">Feedback</h2>
        <p className="text-sm text-muted-foreground">
          Each category starts as the average of this coffee&apos;s completed sessions. Override
          any of them to describe the coffee in your own words.
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {rows.map((row) => (
          <li key={row.categoryId}>
            {editing === row.categoryId ? (
              <CategoryEditor coffeeId={coffeeId} row={row} onDone={() => setEditing(null)} />
            ) : (
              <CategoryView
                coffeeId={coffeeId}
                row={row}
                onEdit={() => setEditing(row.categoryId)}
              />
            )}
          </li>
        ))}
        {/* Overall enjoyment closes the categories, as it does in a session's Feedback. */}
        <li>
          {editing === OVERALL ? (
            <OverallEditor coffeeId={coffeeId} overall={overall} onDone={() => setEditing(null)} />
          ) : (
            <OverallView coffeeId={coffeeId} overall={overall} onEdit={() => setEditing(OVERALL)} />
          )}
        </li>
      </ul>
    </section>
  );
}

function OverallView({
  coffeeId,
  overall,
  onEdit,
}: {
  coffeeId: string;
  overall: OverallFeedback;
  onEdit: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);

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
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex items-start justify-between gap-3 rounded-lg border border-border bg-card p-4">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-base font-semibold text-heading">Overall enjoyment</span>
        <span className="text-xs text-muted-foreground">
          {overall.override != null
            ? "Your rating"
            : overall.ratedCount > 0
              ? `Average of ${overall.ratedCount} session${overall.ratedCount === 1 ? "" : "s"}`
              : "Not rated in any session yet"}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <span className="mr-2 text-sm tabular-nums text-heading">
          {(overall.override ?? overall.average) != null
            ? `${fmt((overall.override ?? overall.average) as number)}/10`
            : "—"}
        </span>
        {overall.override != null && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy || pending}
            onClick={reset}
            aria-label="Reset overall enjoyment to the session average"
          >
            <RotateCcw />
            Reset
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onEdit}
          disabled={busy || pending}
          aria-label="Edit overall enjoyment"
        >
          <Pencil />
          Edit
        </Button>
      </div>
    </div>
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

  async function save() {
    let next: number | null = null;
    if (value.trim() !== "") {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 1 || n > 10) {
        toast.error("Overall enjoyment must be between 1 and 10.");
        return;
      }
      next = Math.round(n * 2) / 2;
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
    <div className="flex flex-col gap-4 rounded-lg border border-edit-border bg-edit-surface p-4">
      <span className="text-base font-semibold text-heading">Overall enjoyment</span>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="fb-overall">Rating (1–10)</Label>
        <Input
          id="fb-overall"
          inputMode="decimal"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={overall.average != null ? `Average: ${fmt(overall.average)}` : "No average yet"}
          className="h-11 w-40"
        />
        <p className="text-xs text-muted-foreground">Leave empty to use the session average. 0.5 steps.</p>
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone} disabled={busy || pending}>
          Cancel
        </Button>
        <Button type="button" size="sm" onClick={save} disabled={busy || pending}>
          Save
        </Button>
      </div>
    </div>
  );
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function CategoryView({
  coffeeId,
  row,
  onEdit,
}: {
  coffeeId: string;
  row: FeedbackRow;
  onEdit: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);

  const rating = row.ratingOverride ?? row.autoRating;
  const notes = row.notesOverride ?? row.autoNotes;
  const overridden = row.ratingOverride != null || row.notesOverride != null;

  async function reset() {
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase
      .from("coffee_feedback")
      .delete()
      .eq("coffee_id", coffeeId)
      .eq("category_id", row.categoryId);
    setBusy(false);
    if (error) {
      toast.error(`Could not reset ${row.display}: ${error.message}`);
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-base font-semibold text-heading">{row.display}</span>
          <span className="text-xs text-muted-foreground">
            {row.ratingOverride != null
              ? "Your rating"
              : row.ratedCount > 0
                ? `Average of ${row.ratedCount} session${row.ratedCount === 1 ? "" : "s"}`
                : "Not rated in any session yet"}
            {row.notesOverride != null ? " · your notes" : ""}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <span className="mr-2 text-sm tabular-nums text-heading">
            {rating != null ? `${fmt(rating)}/5` : "—"}
          </span>
          {overridden && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy || pending}
              onClick={reset}
              aria-label={`Reset ${row.display} to the session average`}
            >
              <RotateCcw />
              Reset
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onEdit}
            disabled={busy || pending}
            aria-label={`Edit ${row.display}`}
          >
            <Pencil />
            Edit
          </Button>
        </div>
      </div>
      {notes ? (
        <p className="whitespace-pre-wrap text-sm text-body">{notes}</p>
      ) : (
        <p className="text-sm text-muted-foreground">No notes yet.</p>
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
    <div className="flex flex-col gap-4 rounded-lg border border-edit-border bg-edit-surface p-4">
      <div className="flex flex-col gap-0.5">
        <span className="text-base font-semibold text-heading">{row.display}</span>
        <span className="text-xs text-muted-foreground">{row.guidance}</span>
      </div>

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

      <div className="flex gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone} disabled={busy || pending}>
          Cancel
        </Button>
        <Button type="button" size="sm" onClick={save} disabled={busy || pending}>
          Save
        </Button>
      </div>
    </div>
  );
}
