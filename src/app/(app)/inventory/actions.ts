"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { fail } from "@/lib/action-result";

export async function createInventoryItem() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data, error } = await supabase
    .from("inventory_items")
    .insert({})
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message ?? "create failed");
  // The rail lives in inventory/layout.tsx; revalidate it so the new item shows immediately.
  revalidatePath("/inventory", "layout");
  redirect(`/inventory/${data.id}?new=1`);
}

export async function deleteInventoryItem(id: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Delete the ROW first and the photo only once that has succeeded. The other order would
  // leave a surviving item with a dead photo whenever the delete is refused.
  const prefix = `${user.id}/inventory/${id}`;
  const { data: files } = await supabase.storage.from("images").list(prefix);

  const { error } = await supabase.from("inventory_items").delete().eq("id", id);
  if (error) {
    // 23503: a menu item still points at it (menu items are ON DELETE RESTRICT).
    if (error.code === "23503") {
      return fail("This item is on the café menu. Remove it from the menu first.");
    }
    return fail(error.message);
  }

  if (files && files.length) {
    await supabase.storage.from("images").remove(files.map((f) => `${prefix}/${f.name}`));
  }
  revalidatePath("/inventory", "layout");
  redirect("/inventory");
}
