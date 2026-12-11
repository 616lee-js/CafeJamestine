import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Toaster } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { Lockup } from "@/components/logo";
import { MobileNav, PrimaryNav, SecondaryNav } from "@/components/main-nav";
import { signOut } from "./actions";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: adminFlag } = await supabase.rpc("is_admin");
  const admin = adminFlag === true;

  return (
    <div className="flex min-h-full flex-1 flex-col">
      {/* Global bar. Translucent + blurred so it stays visually distinct from any opaque
          in-section sub-bar that sticks beneath it (the session phase stepper). */}
      <header className="sticky top-0 z-20 border-b border-border bg-background/88 backdrop-blur-[10px]">
        {/* The full bar from 64rem up; below that every destination folds behind one menu
            button (MobileNav) instead of scrolling sideways. */}
        <div className="mx-auto flex h-[var(--topbar-height)] w-full max-w-[var(--shell-max)] items-center gap-6 px-[var(--shell-gutter)]">
          {/* Brand routes to the launchpad, never to a section. */}
          <Link href="/" className="shrink-0">
            <Lockup size={22} />
          </Link>
          <div className="hidden min-w-0 flex-1 items-center gap-6 lg:flex">
            <PrimaryNav />
            <div className="ml-auto flex shrink-0 items-center gap-3">
              <SecondaryNav isAdmin={admin} />
              <span aria-hidden className="h-5 w-px bg-border" />
              <form action={signOut}>
                <Button variant="ghost" size="sm" type="submit">
                  Sign out
                </Button>
              </form>
            </div>
          </div>
          <div className="ml-auto lg:hidden">
            <MobileNav isAdmin={admin} />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[var(--shell-max)] flex-1 px-[var(--shell-gutter)] pt-6 pb-12">
        {children}
      </main>
      <Toaster />
    </div>
  );
}
