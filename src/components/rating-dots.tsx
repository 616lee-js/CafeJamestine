import { cn } from "@/lib/utils";

/**
 * A 1–5 rating as five 12px dots: filled up to the value, half-filled for a .5, white after.
 * Unrated shows a dash.
 */
export function RatingDots({ value, className }: { value: number | null; className?: string }) {
  if (value == null) return <span className={cn("text-sm text-muted-foreground", className)}>—</span>;
  const label = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return (
    <span role="img" aria-label={`${label} out of 5`} className={cn("inline-flex items-center gap-[5px]", className)}>
      {[1, 2, 3, 4, 5].map((i) => {
        const full = value >= i;
        const half = !full && value >= i - 0.5;
        return (
          <span
            key={i}
            className={cn(
              "size-3 rounded-full border-[1.5px] border-primary",
              full ? "bg-primary" : !half && "bg-white",
            )}
            style={
              half ? { background: "linear-gradient(to right, var(--primary) 50%, #fff 50%)" } : undefined
            }
          />
        );
      })}
    </span>
  );
}
