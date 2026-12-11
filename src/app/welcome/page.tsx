import Link from "next/link";
import { Lockup } from "@/components/logo";
import { Button } from "@/components/ui/button";

// The public front door. Signed-out visitors to "/" are shown this page by the proxy (the
// address stays "/"); signed-in visitors never see it and get their launchpad instead.
// Same mark, type and colours as /login, on white.
export default function WelcomePage() {
  return (
    <main className="flex min-h-full flex-1 flex-col items-center justify-center gap-12 bg-white px-6 py-16">
      {/* The horizontal lockup at two sizes, so the name never has to wrap on a phone. */}
      <div className="sm:hidden">
        <Lockup size={56} textClassName="text-4xl" />
      </div>
      <div className="hidden sm:block">
        <Lockup size={88} textClassName="text-6xl" />
      </div>

      <nav className="flex w-full max-w-[var(--form-measure)] flex-col gap-3 sm:flex-row">
        {/* sm:flex-1 only: flex-1 in the stacked (column) layout would collapse each button's
            height to its text. */}
        <Button asChild size="touch" className="w-full rounded-full sm:w-auto sm:flex-1">
          <Link href="/login">Sign in</Link>
        </Button>
        <Button asChild size="touch" variant="outline" className="w-full rounded-full sm:w-auto sm:flex-1">
          <Link href="/menu">Menu</Link>
        </Button>
      </nav>
    </main>
  );
}
