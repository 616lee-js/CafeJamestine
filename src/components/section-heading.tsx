"use client";

import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The house section heading: the display face at 18px, then a 1px lavender rule filling the rest
 * of the row. An action (Edit, Add bag…) sits at the right end of the rule.
 *
 * With `onToggle` the title becomes a disclosure button: a chevron that turns −90° when closed,
 * and `aria-expanded` for assistive tech.
 */
export function SectionHeading({
  children,
  action,
  open,
  onToggle,
  controls,
  className,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
  /** Collapsible sections only: whether the body is showing. */
  open?: boolean;
  onToggle?: () => void;
  /** Collapsible sections only: the id of the body this heading shows and hides. */
  controls?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex min-h-8 items-center gap-3", className)}>
      <h2 className="shrink-0 font-display text-lg font-semibold tracking-snug text-heading">
        {onToggle ? (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            aria-controls={controls}
            className="-ml-1 flex min-h-11 items-center gap-1.5 rounded-md px-1"
          >
            <ChevronDown
              aria-hidden
              className={cn(
                "size-4 text-muted-foreground transition-transform",
                !open && "-rotate-90",
              )}
            />
            {children}
          </button>
        ) : (
          children
        )}
      </h2>
      <span aria-hidden className="h-px flex-1 bg-[var(--lavender-200)]" />
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}
