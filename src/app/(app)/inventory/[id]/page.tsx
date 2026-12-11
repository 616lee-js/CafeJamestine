import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { InventoryItem } from "@/lib/db-types";
import { InventoryDetail } from "./inventory-detail";

export const dynamic = "force-dynamic";

export default async function InventoryItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ new?: string }>;
}) {
  const { id } = await params;
  const { new: isNewParam } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data } = await supabase.from("inventory_items").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const item = data as InventoryItem;

  let imageUrl: string | null = null;
  if (item.image_path) {
    const { data: signed } = await supabase.storage
      .from("images")
      .createSignedUrl(item.image_path, 3600);
    imageUrl = signed?.signedUrl ?? null;
  }

  return (
    <InventoryDetail
      item={item}
      userId={user.id}
      imageUrl={imageUrl}
      isNew={isNewParam === "1"}
    />
  );
}
