/**
 * One pour step in brew mode: time, description, amounts. At least --brew-row tall; a
 * description that wraps to two lines grows the row instead of spilling out of it.
 */
export function BrewStep({
  time,
  description,
  amounts,
}: {
  time: React.ReactNode;
  description: React.ReactNode;
  amounts?: React.ReactNode;
}) {
  return (
    <li className="grid min-h-[var(--brew-row)] grid-cols-[4.5rem_1fr_auto] items-center gap-4 rounded-lg border border-border bg-card px-4 py-1">
      <span className="font-display text-brew-time font-semibold tabular-nums text-phase-brew">{time}</span>
      <span className="line-clamp-2 text-brew-step text-heading">{description}</span>
      <span className="text-sm font-semibold whitespace-nowrap tabular-nums text-muted-foreground">
        {amounts}
      </span>
    </li>
  );
}
