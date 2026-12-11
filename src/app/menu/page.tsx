import { createClient } from "@/lib/supabase/server";
import type { PublicMenuItem } from "@/lib/db-types";
import { Logo } from "@/components/logo";
import { MenuBoard } from "./menu-board";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Menu · Café Jamestine",
  description: "Today's menu.",
};

// PUBLIC — no auth, outside the (app) group so it gets no app chrome.
//
// Everything here comes from two SECURITY DEFINER functions. The anon role has no grant and no
// policy on menu_items / home_cafe_sessions / orders, so this page physically cannot read a
// coffee, a recipe, an order, or anything admin-only.
export default async function PublicMenuPage() {
  const supabase = await createClient();

  const [menuRes, openRes] = await Promise.all([
    supabase.rpc("public_menu"),
    supabase.rpc("ordering_open"),
  ]);

  // A backend that is paused, restoring, or mid-incident is an EXPECTED error for a public
  // page, so it is handled explicitly rather than thrown. Previously the error was discarded
  // and an unreachable backend rendered as "Nothing on the menu just yet" — telling visitors
  // the café was quiet when it was actually down. Never conflate the two again.
  const unreachable = Boolean(menuRes.error || openRes.error);
  const menu = (menuRes.data ?? []) as PublicMenuItem[];
  // Fail closed: if we cannot confirm a session is active, never offer the order form.
  const orderingOpen = !unreachable && openRes.data === true;

  return (
    // Phone-first: most visitors arrive by scanning a code at the table, so the small-screen
    // layout is compact (tight header, slim gutters) and the roomier one starts at sm.
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 px-4 pt-6 pb-12 sm:gap-8 sm:px-6 sm:pt-12 sm:pb-20">
      <header className="flex flex-col items-center gap-1.5 text-center sm:gap-3">
        <Logo size={36} className="sm:hidden" />
        <Logo size={56} className="hidden sm:block" />
        <h1 className="text-2xl leading-[1.05] tracking-tight sm:text-4xl">Café Jamestine</h1>
        <p className="text-sm text-muted-foreground sm:text-base">
          {unreachable
            ? "We're having trouble loading the menu."
            : orderingOpen
              ? "Pick something and we'll get it going."
              : "Not currently taking orders."}
        </p>
      </header>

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
