import { cn } from "@/lib/utils";

/** A large pick-one option: icon tile, label, description. */
export function ChoiceTile({
  icon,
  label,
  description,
  selected = false,
  disabled = false,
  type = "button",
  onClick,
}: {
  icon: React.ReactNode;
  label: React.ReactNode;
  description?: React.ReactNode;
  selected?: boolean;
  disabled?: boolean;
  /** "submit" when the tile submits a form (e.g. a server action). */
  type?: "button" | "submit";
  onClick?: () => void;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        "flex min-h-16 w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors hover:bg-surface-selected disabled:opacity-50",
        selected ? "border-primary bg-surface-selected" : "border-border bg-card",
      )}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary [&_svg]:size-5">
        {icon}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-base font-semibold text-heading">{label}</span>
        {description && <span className="text-sm text-muted-foreground">{description}</span>}
      </span>
    </button>
  );
}
