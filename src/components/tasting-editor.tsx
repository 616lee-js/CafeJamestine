"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { TastingCategory } from "@/lib/db-types";
import { OverallRatingInput } from "@/components/fields";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { EditPanel } from "@/components/edit-panel";
import { cn } from "@/lib/utils";

type EntryState = { id?: string; rating: number | null; notes: string };

export function TastingEditor({
  sessionId,
  categories,
  readOnly = false,
  nextTimeField,
}: {
  sessionId: string;
  categories: TastingCategory[];
  readOnly?: boolean;
  /** Next-time adjustments lives on the session row, so the owner passes it in to sit in
   *  the left panel. */
  nextTimeField?: React.ReactNode;
}) {
  const [tastingId, setTastingId] = useState<string | null>(null);
  const [overall, setOverall] = useState<number | null>(null);
  const [entries, setEntries] = useState<Record<string, EntryState>>({});
  // The inputs below take their starting value once, on mount, so they wait for the load:
  // mounted early they would start empty, and a blur would then save that emptiness over the
  // stored notes and score.
  const [loaded, setLoaded] = useState(false);
  const tastingPromise = useRef<Promise<string> | null>(null);

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data: t } = await supabase
        .from("tastings")
        .select("id, overall_rating")
        .eq("session_id", sessionId)
        .maybeSingle();
      if (!t) {
        setLoaded(true);
        return;
      }
      const { data: es } = await supabase
        .from("tasting_entries")
        .select("id, category_id, rating, notes")
        .eq("tasting_id", t.id);
      const map: Record<string, EntryState> = {};
      for (const e of (es ?? []) as Array<{ id: string; category_id: string; rating: number | null; notes: string | null }>) {
        map[e.category_id] = { id: e.id, rating: e.rating, notes: e.notes ?? "" };
      }
      setTastingId(t.id);
      setOverall((t as { overall_rating: number | null }).overall_rating);
      setEntries(map);
      setLoaded(true);
    })();
  }, [sessionId]);

  async function ensureTasting(): Promise<string> {
    if (tastingId) return tastingId;
    if (!tastingPromise.current) {
      tastingPromise.current = (async () => {
        const supabase = createClient();
        const { data, error } = await supabase
          .from("tastings")
          .insert({ session_id: sessionId })
          .select("id")
          .single();
        if (error || !data) throw new Error(error?.message ?? "tasting create failed");
        setTastingId(data.id);
        return data.id as string;
      })();
    }
    return tastingPromise.current;
  }

  async function writeEntry(categoryId: string, patch: Partial<EntryState>) {
    const supabase = createClient();
    const current = entries[categoryId] ?? { rating: null, notes: "" };
    const next = { ...current, ...patch };
    setEntries((p) => ({ ...p, [categoryId]: next }));
    try {
      const tid = await ensureTasting();
      if (next.id) {
        const { error } = await supabase
          .from("tasting_entries")
          .update({ rating: next.rating, notes: next.notes || null })
          .eq("id", next.id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from("tasting_entries")
          .insert({ tasting_id: tid, category_id: categoryId, rating: next.rating, notes: next.notes || null })
          .select("id")
          .single();
        if (error) throw error;
        setEntries((p) => ({ ...p, [categoryId]: { ...next, id: data.id } }));
      }
    } catch (e) {
      toast.error(`Save failed: ${(e as Error).message}`);
    }
  }

  async function saveOverall(v: number | null) {
    setOverall(v);
    try {
      const tid = await ensureTasting();
      const supabase = createClient();
      await supabase.from("tastings").update({ overall_rating: v }).eq("id", tid);
    } catch (e) {
      toast.error(`Save failed: ${(e as Error).message}`);
    }
  }

  // Categories on the left, the forward-looking note on the right.
  return (
    <div className="grid items-start gap-5 min-[60rem]:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex flex-col gap-3">
        {loaded && (
          <ul className="rounded-xl border border-border bg-card">
            {categories.map((c, i) => {
              const e = entries[c.id] ?? { rating: null, notes: "" };
              return (
                <li
                  key={c.id}
                  className={cn("flex flex-col gap-1.5 px-4 py-3", i > 0 && "border-t border-rule-faint")}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-col">
                      <span className="text-[15px] font-semibold text-heading">{c.display}</span>
                      <span className="text-[13px] text-muted-foreground">{c.guidance}</span>
                    </div>
                    <RatingControl
                      label={c.display}
                      value={e.rating}
                      readOnly={readOnly}
                      onChange={(r) => writeEntry(c.id, { rating: r })}
                    />
                  </div>
                  {readOnly ? (
                    e.notes ? <p className="whitespace-pre-wrap text-sm">{e.notes}</p> : null
                  ) : (
                    <NotesInput initial={e.notes} onCommit={(n) => writeEntry(c.id, { notes: n })} />
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">SCA flavor wheel (reference)</summary>
          <p className="pt-1">
            Use the SCA flavor wheel to help name notes (fruity, floral, nutty/cocoa, spices,
            etc.) — a writing aid, not a required structure.
          </p>
        </details>

        {/* Overall enjoyment closes the categories: one score, set directly, after the
            per-category read. */}
        {loaded && (
          <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3.5">
            <div className="flex min-w-0 flex-col">
              <label htmlFor="overall-enjoyment" className="text-[15px] font-semibold text-heading">
                Overall enjoyment
              </label>
              <span className="text-[13px] text-muted-foreground">Standalone, whole numbers 0–10</span>
            </div>
            {readOnly ? (
              <span className="font-mono text-sm text-heading">
                {overall != null ? `${overall} / 10` : "—"}
              </span>
            ) : (
              <OverallRatingInput id="overall-enjoyment" defaultValue={overall} onCommit={saveOverall} />
            )}
          </div>
        )}
      </div>

      {/* The forward-looking note. Editable: the shared lavender EditPanel (it autosaves, so
          no header); read-only: a plain card. */}
      {readOnly ? (
        <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4">
          {nextTimeField}
        </div>
      ) : (
        <EditPanel>{nextTimeField}</EditPanel>
      )}
    </div>
  );
}

function RatingControl({
  label,
  value,
  onChange,
  readOnly,
}: {
  label: string;
  value: number | null;
  onChange: (r: number | null) => void;
  readOnly: boolean;
}) {
  if (readOnly) {
    return (
      <span className="shrink-0 font-mono text-sm text-muted-foreground">
        {value != null ? `${value} / 5` : "—"}
      </span>
    );
  }
  return (
    <div role="group" aria-label={`${label}, 1–5`} className="flex shrink-0 gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <Button
          key={n}
          type="button"
          size="icon"
          variant={value === n ? "default" : "outline"}
          aria-pressed={value === n}
          className="size-9 rounded-lg font-mono text-sm"
          onClick={() => onChange(value === n ? null : n)}
        >
          {n}
        </Button>
      ))}
    </div>
  );
}

function NotesInput({ initial, onCommit }: { initial: string; onCommit: (n: string) => void }) {
  const [v, setV] = useState(initial);
  return (
    <Textarea
      value={v}
      placeholder="Notes (optional)"
      onChange={(e) => setV(e.target.value)}
      onBlur={() => onCommit(v)}
      className="min-h-9"
    />
  );
}
