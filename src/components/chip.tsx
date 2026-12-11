import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

/** A small rounded tag, optionally removable. */
export function Chip({
  children,
  onRemove,
  removeLabel = "Remove",
  disabled = false,
}: {
  children: React.ReactNode;
  onRemove?: () => void;
  removeLabel?: string;
  disabled?: boolean;
}) {
  return (
    <span className="inline-flex h-7 max-w-full items-center gap-1 rounded-full border border-border bg-card px-3 text-sm">
      <span className="min-w-0 truncate">{children}</span>
      {onRemove && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-mr-2 size-6 shrink-0 rounded-full text-muted-foreground"
          onClick={onRemove}
          disabled={disabled}
          aria-label={removeLabel}
        >
          <X className="size-3.5" />
        </Button>
      )}
    </span>
  );
}
