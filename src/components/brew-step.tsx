import { cn } from "@/lib/utils";

const GRID = "grid grid-cols-[76px_minmax(0,1fr)_88px_96px] gap-5 px-4";

/** The column labels above the brew-mode pour steps, on the same grid as the rows. */
export function BrewStepLabels() {
  return (
    <div
      className={cn(GRID, "pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground")}
    >
      <span>Time</span>
      <span>Pour steps</span>
      <span className="text-right">Weight</span>
      <span className="text-right">Flow</span>
    </div>
  );
}

/**
 * One pour step in brew mode: time, description, weight, flow. No border — alternate rows take
 * a faint tint (passed in as className) so the eye can follow a row across. An empty value
 * leaves its cell empty, so the columns still line up. A description that wraps to two lines
 * grows the row instead of spilling out of it.
 */
export function BrewStep({
  time,
  description,
  weight,
  flow,
  className,
}: {
  time?: React.ReactNode;
  description?: React.ReactNode;
  weight?: React.ReactNode;
  flow?: React.ReactNode;
  className?: string;
}) {
  return (
    <li className={cn(GRID, "min-h-10 items-center rounded-lg", className)}>
      <span className="font-mono text-[19px] font-medium text-primary">{time}</span>
      <span className="line-clamp-2 text-lg leading-snug text-heading">{description}</span>
      <span className="text-right font-mono text-[17px] text-body">{weight}</span>
      <span className="text-right font-mono text-[15px] text-muted-foreground">{flow}</span>
    </li>
  );
}
