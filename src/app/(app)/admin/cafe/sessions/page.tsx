import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin";
import type { HomeCafeSession, OrderStatus } from "@/lib/db-types";
import { CafeSessionsScreen, type SessionRow } from "./sessions-screen";

export const dynamic = "force-dynamic";

/** A session's planned time, or when it was created if it has none. */
function sortKey(s: HomeCafeSession): number {
  return new Date(s.scheduled_at ?? s.created_at).getTime();
}

// Every café session, grouped by state. Planning, editing and moving a session along all
// happen here; the Cafe page is for working one sitting's orders.
export default async function CafeSessionsPage() {
  await requireAdmin();
  const supabase = await createClient();

  const [{ data: sessionRows }, { data: orderRows }] = await Promise.all([
    supabase.from("home_cafe_sessions").select("*"),
    supabase.from("orders").select("home_cafe_session_id, status"),
  ]);

  const counts = new Map<string, { orders: number; inProgress: number }>();
  for (const o of (orderRows ?? []) as { home_cafe_session_id: string; status: OrderStatus }[]) {
    const c = counts.get(o.home_cafe_session_id) ?? { orders: 0, inProgress: 0 };
    c.orders++;
    if (o.status === "active") c.inProgress++;
    counts.set(o.home_cafe_session_id, c);
  }

  const rows: SessionRow[] = ((sessionRows ?? []) as HomeCafeSession[])
    .sort((a, b) => sortKey(b) - sortKey(a))
    .map((session) => ({
      session,
      orders: counts.get(session.id)?.orders ?? 0,
      inProgress: counts.get(session.id)?.inProgress ?? 0,
    }));

  return <CafeSessionsScreen rows={rows} />;
}
