import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The lavender edit surface. With onCancel/onSave it carries its own header (title + Cancel /
 * Save); panels that autosave pass neither and get the surface alone. `description` carries any
 * existing helper line so no copy is lost.
 */
export function EditPanel({
  title,
  description,
  onCancel,
  onSave,
  saving = false,
  saveDisabled = false,
  saveLabel = "Save",
  className,
  children,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  onCancel?: () => void;
  onSave?: () => void;
  saving?: boolean;
  saveDisabled?: boolean;
  saveLabel?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const hasHeader = title != null || onCancel != null || onSave != null;
  return (
    <div
      className={cn(
        "flex flex-col gap-4 rounded-xl border border-edit-border bg-edit-surface p-5",
        className,
      )}
    >
      {hasHeader && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            {title != null && <h2 className="text-lg">{title}</h2>}
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
          {(onCancel || onSave) && (
            <div className="flex shrink-0 items-center gap-2">
              {onCancel && (
                <Button type="button" size="sm" variant="ghost" onClick={onCancel} disabled={saving}>
                  Cancel
                </Button>
              )}
              {onSave && (
                <Button type="button" size="sm" onClick={onSave} disabled={saving || saveDisabled}>
                  {saveLabel}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {children}
    </div>
  );
}
