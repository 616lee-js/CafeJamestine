"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ImagePlus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { InventoryItem, InventoryKind } from "@/lib/db-types";
import { INVENTORY_KINDS, INVENTORY_KIND_LABELS } from "@/lib/inventory";
import { formatMoney } from "@/lib/format";
import {
  DateField,
  Field,
  MoneyField,
  TextareaField,
  TextField,
  ViewRow,
} from "@/components/fields";
import { ImageUpload } from "@/components/image-upload";
import { ActionButton } from "@/components/action-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { deleteInventoryItem } from "../actions";

export function InventoryDetail({
  item,
  userId,
  imageUrl,
  isNew,
}: {
  item: InventoryItem;
  userId: string;
  imageUrl: string | null;
  isNew: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "edit">(isNew ? "edit" : "view");
  const [row, setRow] = useState<InventoryItem>(item);
  const [draft, setDraft] = useState<InventoryItem>(item);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<InventoryItem>) => setDraft((d) => ({ ...d, ...patch }));

  function startEdit() {
    setDraft(row);
    setMode("edit");
  }

  async function save() {
    setBusy(true);
    const patch = {
      name: draft.name,
      kind: draft.kind,
      brand: draft.brand,
      origin: draft.origin,
      price: draft.price,
      purchased_on: draft.purchased_on,
      best_by: draft.best_by,
      in_stock: draft.in_stock,
      image_path: draft.image_path,
      notes: draft.notes,
    };
    const { error } = await createClient().from("inventory_items").update(patch).eq("id", row.id);
    setBusy(false);
    if (error) return toast.error(`Save failed: ${error.message}`);
    setRow({ ...row, ...patch });
    setMode("view");
    router.refresh();
  }

  async function cancel() {
    if (isNew) {
      await deleteInventoryItem(row.id); // removes the empty draft and returns to the list
      return;
    }
    setDraft(row);
    setMode("view");
  }

  // Stock is the thing tracked most often, so it flips from the read view in one tap rather
  // than going through Edit.
  async function toggleStock() {
    const next = !row.in_stock;
    setBusy(true);
    const { error } = await createClient()
      .from("inventory_items")
      .update({ in_stock: next })
      .eq("id", row.id);
    setBusy(false);
    if (error) return toast.error(`Could not update stock: ${error.message}`);
    setRow((r) => ({ ...r, in_stock: next }));
    router.refresh();
  }

  const subline = [INVENTORY_KIND_LABELS[row.kind], row.brand].filter(Boolean).join(" · ");

  return (
    <div className="flex flex-col gap-8">
      {/* The rail is the navigation on wide screens; this back link is the mobile way out. */}
      <Link
        href="/inventory"
        className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-heading min-[60rem]:hidden"
      >
        <ArrowLeft className="size-4" />
        Inventory
      </Link>

      {mode === "view" ? (
        <div className="flex flex-col gap-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-4">
              {imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={imageUrl}
                  alt=""
                  className="size-24 shrink-0 rounded-xl border border-border object-cover"
                />
              ) : (
                <div
                  aria-hidden
                  className="flex size-24 shrink-0 items-center justify-center rounded-xl border border-border bg-muted"
                >
                  <ImagePlus className="size-6 text-muted-foreground" />
                </div>
              )}
              <div className="flex min-w-0 flex-col gap-1">
                <h1 className="text-3xl">{row.name || "Untitled item"}</h1>
                {subline && <p className="text-base text-muted-foreground">{subline}</p>}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button size="sm" variant="outline" onClick={startEdit}>
                <Pencil />
                Edit
              </Button>
              <ActionButton
                variant="ghost"
                size="sm"
                className="text-destructive"
                confirm={{
                  title: `Delete “${row.name || "Untitled item"}”?`,
                  confirmLabel: "Delete",
                }}
                onAction={() => deleteInventoryItem(row.id)}
              >
                <Trash2 />
                Delete
              </ActionButton>
            </div>
          </div>

          <div className="flex min-h-11 w-fit items-center gap-3 rounded-lg border border-border bg-card px-3 py-2">
            <span className="text-sm text-muted-foreground">Stock</span>
            <Button
              type="button"
              size="sm"
              variant={row.in_stock ? "default" : "outline"}
              aria-pressed={row.in_stock}
              disabled={busy}
              onClick={toggleStock}
            >
              {row.in_stock ? "In stock" : "Out of stock"}
            </Button>
          </div>

          {/* Read grid — empty fields render nothing at all. */}
          <div className="grid gap-x-8 gap-y-2 sm:grid-cols-2 min-[60rem]:grid-cols-3">
            <ViewRow label="Type" value={INVENTORY_KIND_LABELS[row.kind]} />
            <ViewRow label="Brand" value={row.brand} />
            <ViewRow label="Origin" value={row.origin} />
            <ViewRow label="Price" value={row.price != null ? formatMoney(row.price) : undefined} />
            <ViewRow label="Purchased" value={row.purchased_on} />
            <ViewRow label="Best by" value={row.best_by} />
          </div>
          <ViewRow label="Notes" value={row.notes} />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Badge tone="bag-resting">Editing</Badge>
              <span className="text-sm text-muted-foreground">
                Changes save when you press Save.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" onClick={cancel} disabled={busy}>
                Cancel
              </Button>
              <Button size="sm" onClick={save} disabled={busy}>
                Save
              </Button>
            </div>
          </div>

          <div className="grid gap-5 rounded-2xl border border-edit-border bg-edit-surface p-6 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <TextField
                label="Name"
                defaultValue={draft.name}
                placeholder="e.g. Ippodo Sayaka"
                onCommit={(v) => set({ name: v })}
              />
            </div>
            <Field label="Type">
              <Select
                value={draft.kind}
                onValueChange={(v) => set({ kind: v as InventoryKind })}
              >
                <SelectTrigger size="touch" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INVENTORY_KINDS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {INVENTORY_KIND_LABELS[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Stock">
              <Button
                type="button"
                variant={draft.in_stock ? "default" : "outline"}
                aria-pressed={draft.in_stock}
                className="h-11 w-fit"
                onClick={() => set({ in_stock: !draft.in_stock })}
              >
                {draft.in_stock ? "In stock" : "Out of stock"}
              </Button>
            </Field>
            <TextField label="Brand" defaultValue={draft.brand} onCommit={(v) => set({ brand: v })} />
            <TextField
              label="Origin"
              defaultValue={draft.origin}
              placeholder="e.g. Uji, Kyoto"
              onCommit={(v) => set({ origin: v })}
            />
            <MoneyField label="Price" defaultValue={draft.price} onCommit={(v) => set({ price: v })} />
            <div />
            <DateField
              label="Purchased"
              defaultValue={draft.purchased_on}
              onCommit={(v) => set({ purchased_on: v })}
            />
            <DateField label="Best by" defaultValue={draft.best_by} onCommit={(v) => set({ best_by: v })} />
            <div className="sm:col-span-2">
              <ImageUpload
                label="Photo"
                pathPrefix={`${userId}/inventory/${row.id}`}
                currentPath={row.image_path}
                currentUrl={imageUrl}
                onChange={(path) => set({ image_path: path })}
              />
            </div>
            <div className="sm:col-span-2">
              <TextareaField label="Notes" defaultValue={draft.notes} onCommit={(v) => set({ notes: v })} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
