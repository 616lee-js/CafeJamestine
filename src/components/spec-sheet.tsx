import { cn } from "@/lib/utils";

/**
 * The read-view spec sheet: a definition grid of label-over-value cells, each ruled underneath
 * with a faint hairline. Two columns, widening from 60rem (four for a recipe, three for a coffee).
 */
export function SpecSheet({
  columns = 4,
  className,
  children,
}: {
  columns?: 3 | 4;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <dl
      className={cn(
        "grid grid-cols-2 gap-x-8",
        columns === 4 ? "min-[60rem]:grid-cols-4" : "min-[60rem]:grid-cols-3",
        className,
      )}
    >
      {children}
    </dl>
  );
}

/** One cell. Empty values render nothing. Measurements pass `mono`; free text passes `prose`. */
export function SpecItem({
  label,
  value,
  mono = false,
  prose = false,
  wide = false,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
  /** Free text: keeps line breaks and spans the full row. */
  prose?: boolean;
  /** Span the full row without prose wrapping rules. */
  wide?: boolean;
}) {
  if (value == null || value === "") return null;
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-0.5 border-b border-rule-faint py-2.5",
        (prose || wide) && "col-span-full",
      )}
    >
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className={cn("text-[15px] text-heading", mono && "font-mono", prose && "whitespace-pre-wrap")}>
        {value}
      </dd>
    </div>
  );
}
