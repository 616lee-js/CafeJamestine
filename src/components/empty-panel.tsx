import { cn } from "@/lib/utils";

/** A dashed placeholder for "nothing here yet" / "select something" states. */
export function EmptyPanel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "flex min-h-40 items-center justify-center rounded-xl border border-dashed border-[var(--slate-300)] bg-surface-sunken p-6 text-center text-sm text-muted-foreground",
        className,
      )}
    >
      {children}
    </div>
  );
}
