"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { signOut } from "@/app/(app)/actions";

// Coffees · Inventory · Sessions · Recipes carry the app; Equipment and Reference are
// low-frequency and sit in a quiet trailing group so they never compete for the same billing.
// Inventory sits beside Coffees: the two may later merge into one inventory section.
const PRIMARY = [
  { href: "/coffees", label: "Coffees" },
  { href: "/inventory", label: "Inventory" },
  { href: "/sessions", label: "Sessions" },
  { href: "/recipes", label: "Recipes" },
];

const SECONDARY: { href: string; label: string }[] = [
  { href: "/equipment", label: "Equipment" },
  { href: "/reference", label: "Reference" },
];

function useIsActive() {
  const pathname = usePathname();
  return (href: string) => pathname === href || pathname.startsWith(`${href}/`);
}

export function PrimaryNav() {
  const isActive = useIsActive();
  return (
    <nav className="flex shrink-0 items-center gap-1">
      {PRIMARY.map((item) => {
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-8 items-center rounded-md px-3 text-sm transition-colors",
              active
                ? "bg-surface-selected font-semibold text-heading"
                : "font-medium text-muted-foreground hover:bg-muted hover:text-heading"
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

// Menu and Orders only render for admins — non-admins would hit a redirect, and RLS would
// refuse the data anyway.
const ADMIN = [
  { href: "/admin/menu", label: "Menu" },
  { href: "/admin/orders", label: "Orders" },
  // Reading feedback is admin-only (0032); everyone signed in can still FILE it from the widget.
  { href: "/feedback", label: "Feedback" },
];

export function SecondaryNav({ isAdmin = false }: { isAdmin?: boolean }) {
  const isActive = useIsActive();
  const items = isAdmin ? [...ADMIN, ...SECONDARY] : SECONDARY;
  return (
    <nav className="flex shrink-0 items-center gap-1">
      {items.map((item) => {
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-8 items-center rounded-md px-3 text-sm transition-colors",
              active
                ? "bg-surface-selected font-semibold text-heading"
                : "font-medium text-muted-foreground hover:bg-muted hover:text-heading"
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Below 64rem the full bar doesn't fit, so every destination folds behind one menu button: a
 * panel drops under the header with the same links (admin ones included) and Sign out. It
 * closes on navigation, on Escape, and on a tap outside it.
 */
export function MobileNav({ isAdmin = false }: { isAdmin?: boolean }) {
  const isActive = useIsActive();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Close once the route changes (adjusting state during render, not in an effect).
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const groups = [PRIMARY, ...(isAdmin ? [ADMIN] : []), SECONDARY];

  return (
    <div ref={rootRef}>
      <Button
        type="button"
        variant="ghost"
        size="icon-touch"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        aria-controls="mobile-nav"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X className="size-5" /> : <Menu className="size-5" />}
      </Button>
      {open && (
        // Positioned against the sticky header, so it drops directly beneath the bar.
        <nav
          id="mobile-nav"
          aria-label="Main"
          className="absolute inset-x-0 top-full max-h-[calc(100dvh-var(--topbar-height))] overflow-y-auto border-b border-border bg-background shadow-md"
        >
          <div className="mx-auto flex w-full max-w-[var(--shell-max)] flex-col px-[var(--shell-gutter)] py-2">
            {groups.map((items, gi) => (
              <ul key={gi} className={cn("flex flex-col", gi > 0 && "mt-1 border-t border-border pt-1")}>
                {items.map((item) => {
                  const active = isActive(item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex h-11 items-center rounded-md px-3 text-sm transition-colors",
                          active
                            ? "bg-surface-selected font-semibold text-heading"
                            : "font-medium text-muted-foreground hover:bg-muted hover:text-heading",
                        )}
                      >
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ))}
            <form action={signOut} className="mt-1 border-t border-border pt-1">
              <Button type="submit" variant="ghost" className="h-11 w-full justify-start px-3 text-sm">
                Sign out
              </Button>
            </form>
          </div>
        </nav>
      )}
    </div>
  );
}
