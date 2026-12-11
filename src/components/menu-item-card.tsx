import { ChevronRight } from "lucide-react";

const BASE =
  "flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-left shadow-xs";

/** One item on the menu. A button when it can be ordered, a plain card otherwise. */
export function MenuItemCard({
  name,
  description,
  onClick,
}: {
  name: React.ReactNode;
  description?: React.ReactNode;
  onClick?: () => void;
}) {
  const text = (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="font-display text-base font-semibold text-heading">{name}</span>
      {description && <span className="line-clamp-2 text-sm text-muted-foreground">{description}</span>}
    </span>
  );
  if (!onClick) return <div className={BASE}>{text}</div>;
  return (
    <button type="button" onClick={onClick} className={`${BASE} transition-colors hover:bg-surface-selected`}>
      {text}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}
