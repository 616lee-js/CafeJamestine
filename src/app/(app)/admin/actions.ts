"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin";
import type { MenuItemType, OrderStatus } from "@/lib/db-types";
import { fail } from "@/lib/action-result";

// Every action re-checks admin. RLS would refuse anyway (policies are written against
// public.is_admin()), but this turns a silent no-op into a clean redirect.

// ---- Menu sections ---------------------------------------------------------------------------

export async function createMenuSection(name: string) {
  await requireAdmin();
  const supabase = await createClient();

  const { data: last } = await supabase
    .from("menu_sections")
    .select("position")
    .order("position", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  const { error } = await supabase
    .from("menu_sections")
    .insert({ name: name.trim(), position: (last?.position ?? 0) + 1 });
  if (error) return fail(error.message);
  revalidatePath("/admin/menu");
  revalidatePath("/menu");
}

export async function renameMenuSection(id: string, name: string) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("menu_sections")
    .update({ name: name.trim() })
    .eq("id", id);
  if (error) return fail(error.message);
  revalidatePath("/admin/menu");
  revalidatePath("/menu");
}

/** Swaps `position` with the neighbour above/below — same approach as the item reorder. */
export async function moveMenuSection(id: string, direction: -1 | 1) {
  await requireAdmin();
  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("menu_sections")
    .select("id, position")
    .order("position", { ascending: true, nullsFirst: false });
  const list = rows ?? [];
  const i = list.findIndex((r) => r.id === id);
  const j = i + direction;
  if (i === -1 || j < 0 || j >= list.length) return;

  const a = list[i];
  const b = list[j];
  await supabase.from("menu_sections").update({ position: b.position ?? j + 1 }).eq("id", a.id);
  await supabase.from("menu_sections").update({ position: a.position ?? i + 1 }).eq("id", b.id);
  revalidatePath("/admin/menu");
  revalidatePath("/menu");
}

/**
 * Deleting a section never deletes its items — the FK is ON DELETE SET NULL, so they fall back
 * to the uncategorized bucket and stay on the menu.
 */
export async function deleteMenuSection(id: string) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("menu_sections").delete().eq("id", id);
  if (error) return fail(error.message);
  revalidatePath("/admin/menu");
  revalidatePath("/menu");
}

// ---- Menu items ------------------------------------------------------------------------------

/**
 * The three source columns for a menu item, with exactly one set — the one matching its type.
 * The DB constraint menu_items_source_matches_type enforces the same rule.
 */
function sourceColumns(itemType: MenuItemType, sourceId: string) {
  return {
    coffee_id: itemType === "coffee" ? sourceId : null,
    recipe_id: itemType === "specialty" ? sourceId : null,
    inventory_item_id: itemType === "inventory" ? sourceId : null,
  };
}

export async function createMenuItem(
  itemType: MenuItemType,
  sourceId: string,
  publicName: string,
  menuSectionId: string | null = null,
) {
  await requireAdmin();
  const supabase = await createClient();

  // Append to the end of the current ordering.
  const { data: last } = await supabase
    .from("menu_items")
    .select("position")
    .order("position", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  const position = (last?.position ?? 0) + 1;

  const { error } = await supabase.from("menu_items").insert({
    item_type: itemType,
    ...sourceColumns(itemType, sourceId),
    public_name: publicName,
    menu_section_id: menuSectionId,
    position,
  });
  if (error) return fail(error.message);
  revalidatePath("/admin/menu");
  revalidatePath("/menu");
}

export async function updateMenuItem(
  id: string,
  patch: {
    public_name?: string;
    public_description?: string | null;
    is_on_menu?: boolean;
    coffee_id?: string | null;
    recipe_id?: string | null;
    inventory_item_id?: string | null;
    menu_section_id?: string | null;
  },
) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("menu_items").update(patch).eq("id", id);
  if (error) return fail(error.message);
  revalidatePath("/admin/menu");
  revalidatePath("/menu");
}

export async function deleteMenuItem(id: string) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("menu_items").delete().eq("id", id);
  // Past orders are unaffected: each keeps its own snapshot of the item and a pointer to its
  // source (0031), and its link back to this menu item simply becomes null.
  if (error) return fail(error.message);
  revalidatePath("/admin/menu");
  revalidatePath("/menu");
}

/**
 * Writes a whole new menu order — what drag-and-drop produces.
 *
 * Replaces the old neighbour-swap: a drag can move an item anywhere, including into another
 * section, so the client sends the complete resulting sequence. It goes through the
 * set_menu_order RPC rather than a loop of UPDATEs so the whole reorder lands in ONE
 * transaction; a half-applied reorder would leave the menu in an order nobody chose.
 */
export async function setMenuOrder(
  rows: { id: string; position: number; menu_section_id: string | null }[],
) {
  await requireAdmin();
  if (rows.length === 0) return;
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_menu_order", { p_items: rows });
  if (error) return fail(error.message);
  revalidatePath("/admin/menu");
  revalidatePath("/menu");
}

// ---- Home-café session lifecycle -------------------------------------------------------------
//
// planned -> active -> ended, with reactivation back to active.
//
// `scheduled_at` is planning metadata and ENFORCES NOTHING. A session does not open when its
// time arrives and does not close when its time lapses; running long past the estimate keeps it
// active. Every transition below is an explicit admin action, deliberately.

export async function createHomeCafeSession(name: string | null, scheduledAt: string | null) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("home_cafe_sessions").insert({
    name: name && name.trim() !== "" ? name.trim() : null,
    scheduled_at: scheduledAt && scheduledAt !== "" ? new Date(scheduledAt).toISOString() : null,
    status: "planned",
  });
  if (error) return fail(error.message);
  revalidatePath("/admin/cafe");
  revalidatePath("/admin/cafe/sessions");
}

export async function updateHomeCafeSession(
  id: string,
  patch: { name?: string | null; scheduled_at?: string | null },
) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("home_cafe_sessions")
    .update({
      ...(patch.name !== undefined
        ? { name: patch.name && patch.name.trim() !== "" ? patch.name.trim() : null }
        : {}),
      ...(patch.scheduled_at !== undefined
        ? {
            scheduled_at:
              patch.scheduled_at && patch.scheduled_at !== ""
                ? new Date(patch.scheduled_at).toISOString()
                : null,
          }
        : {}),
    })
    .eq("id", id);
  if (error) return fail(error.message);
  revalidatePath("/admin/cafe");
  revalidatePath("/admin/cafe/sessions");
}

/**
 * Activate a planned session, or reactivate an ended one — its orders stay intact either way.
 *
 * Refuses while another session is active rather than quietly closing it. Auto-ending the
 * incumbent would be an automatic state change, and the whole point of this lifecycle is that
 * only the admin ends a sitting. The partial unique index is the backstop; this is the message.
 */
export async function activateHomeCafeSession(id: string) {
  await requireAdmin();
  const supabase = await createClient();

  const { data: incumbent } = await supabase
    .from("home_cafe_sessions")
    .select("id, name")
    .eq("status", "active")
    .maybeSingle();
  if (incumbent && incumbent.id !== id) {
    return fail(`“${incumbent.name ?? "Untitled session"}” is still taking orders. End it first.`);
  }

  const { data: row } = await supabase
    .from("home_cafe_sessions")
    .select("started_at")
    .eq("id", id)
    .maybeSingle();

  const { error } = await supabase
    .from("home_cafe_sessions")
    .update({
      status: "active",
      ended_at: null,
      // started_at means "first opened" and survives reactivation.
      ...(row?.started_at ? {} : { started_at: new Date().toISOString() }),
    })
    .eq("id", id);
  if (error) return fail(error.message);
  revalidatePath("/admin/cafe");
  revalidatePath("/admin/cafe/sessions");
  revalidatePath("/menu");
}

/** Ending stops new orders. The orders already placed stay viewable under this session. */
export async function endHomeCafeSession(id: string) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("home_cafe_sessions")
    .update({ status: "ended", ended_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return fail(error.message);
  revalidatePath("/admin/cafe");
  revalidatePath("/admin/cafe/sessions");
  revalidatePath("/menu");
}

/**
 * Only for clearing a mistaken plan: refuses once any order exists, so a sitting's history can
 * never be deleted out from under its orders. (orders.home_cafe_session_id is ON DELETE
 * RESTRICT, so the database would refuse too — this is the readable version.)
 */
export async function deleteHomeCafeSession(id: string) {
  await requireAdmin();
  const supabase = await createClient();

  const { count } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("home_cafe_session_id", id);
  if ((count ?? 0) > 0) {
    return fail(
      `This session has ${count} order${count === 1 ? "" : "s"}. End it instead — its history is kept.`,
    );
  }

  const { error } = await supabase.from("home_cafe_sessions").delete().eq("id", id);
  if (error) return fail(error.message);
  revalidatePath("/admin/cafe");
  revalidatePath("/admin/cafe/sessions");
  revalidatePath("/menu");
}

// ---- Orders ----------------------------------------------------------------------------------

export async function setOrderStatus(id: string, status: OrderStatus) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("orders").update({ status }).eq("id", id);
  if (error) return fail(error.message);
  revalidatePath("/admin/cafe");
}

export async function deleteOrder(id: string) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("orders").delete().eq("id", id);
  if (error) return fail(error.message);
  revalidatePath("/admin/cafe");
}
