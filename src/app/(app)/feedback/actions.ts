"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin";
import { fail } from "@/lib/action-result";
import type { FeedbackStatus } from "@/lib/db-types";

// Triage is admin-only (0032). requireAdmin() is the readable gate; RLS is the real one.

export async function setFeedbackStatus(id: string, status: FeedbackStatus) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("feedback").update({ status }).eq("id", id);
  if (error) return fail(error.message);
  revalidatePath("/feedback");
}

export async function deleteFeedback(id: string) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("feedback").delete().eq("id", id);
  if (error) return fail(error.message);
  revalidatePath("/feedback");
}
