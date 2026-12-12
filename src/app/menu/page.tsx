import { createClient } from "@/lib/supabase/server";
import type { PublicMenuItem } from "@/lib/db-types";
import { PublicMenuHeader } from "@/components/public-menu";
import { MenuBoard } from "./menu-board";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Menu · Café Jamestine",
  description: "Today's menu.",
};

// PUBLIC — no auth, outside the (app) group so it gets no app chrome.
//
// Everything here comes from SECURITY DEFINER functions. The anon role has no grant and no
// policy on menu_items / home_cafe_sessions / orders, so this page physically cannot read a
// coffee, a recipe, an order, or anything admin-only.
export default async function PublicMenuPage() {
  const supabase = await createClient();

  const [menuRes, openRes, dateRes] = await Promise.all([
    supabase.rpc("public_menu"),
    supabase.rpc("ordering_open"),
    supabase.rpc("active_cafe_session_date"),
  ]);

  // A backend that is paused, restoring, or mid-incident is an EXPECTED error for a public
  // page, so it is handled explicitly rather than thrown. Previously the error was discarded
  // and an unreachable backend rendered as "Nothing on the menu just yet" — telling visitors
  // the café was quiet when it was actually down. Never conflate the two again.
  const unreachable = Boolean(menuRes.error || openRes.error);
  const menu = (menuRes.data ?? []) as PublicMenuItem[];
  // Fail closed: if we cannot confirm a session is active, never offer the order form.
  const orderingOpen = !unreachable && openRes.data === true;
  // The open session's date: weekday, month and day, no year. A bare "YYYY-MM-DD" is read and
  // formatted in UTC so it can't shift a day with the server's own time zone.
  const sessionDate = typeof dateRes.data === "string" ? dateRes.data : null;
  const dateLabel =
    orderingOpen && sessionDate
      ? new Date(`${sessionDate}T00:00:00Z`).toLocaleDateString([], {
          weekday: "long",
          month: "long",
          day: "numeric",
          timeZone: "UTC",
        })
      : null;

  return (
    // Phone-first: one column at every width, roughly the same from sm up.
    <main className="mx-auto flex w-full max-w-[600px] flex-1 flex-col gap-5 px-5 pt-6 pb-10">
      <PublicMenuHeader
        dateLabel={dateLabel}
        status={unreachable ? "unreachable" : orderingOpen ? "open" : "closed"}
      />

      {unreachable ? (
        <p className="rounded-2xl border border-dashed border-[var(--slate-300)] bg-surface-sunken p-8 text-center text-sm text-muted-foreground">
          Can&apos;t load the menu right now — please try again shortly.
        </p>
      ) : menu.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[var(--slate-300)] bg-surface-sunken p-8 text-center text-sm text-muted-foreground">
          Nothing on the menu just yet.
        </p>
      ) : (
        <MenuBoard items={menu} orderingOpen={orderingOpen} />
      )}
    </main>
  );
}
