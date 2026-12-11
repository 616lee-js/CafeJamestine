"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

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
