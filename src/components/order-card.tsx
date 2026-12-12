/**
 * One order: a header (title, meta line, status, actions), an optional visitor note as a lavender
 * band, then whatever the order needs to be made (`children` — the recipe section or the item's
 * notes, each bringing its own top hairline). Sections are divided rather than boxed, so the
 * order reads as one card.
 */
export function OrderCard({
  id,
  title,
  meta,
  status,
  actions,
  note,
  noteFrom,
  children,
}: {
  id?: string;
  title: React.ReactNode;
  meta?: React.ReactNode;
  status?: React.ReactNode;
  actions?: React.ReactNode;
  note?: string | null;
  /** Who left the note, for its "Note from …" label. */
  noteFrom?: string | null;
  children?: React.ReactNode;
}) {
  return (
    <article
      id={id}
      className="flex flex-col overflow-hidden rounded-xl border border-border bg-card"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 px-5 py-[18px]">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-display text-[22px] font-semibold tracking-tight text-heading">{title}</h2>
          {meta && <p className="text-sm text-muted-foreground">{meta}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {status}
          {actions}
        </div>
      </header>

      {note && (
        <div className="flex flex-col gap-0.5 border-t border-rule-faint bg-surface-selected px-5 py-3.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--lavender-600)]">
            {noteFrom ? `Note from ${noteFrom}` : "Note"}
          </span>
          <span className="whitespace-pre-wrap text-base text-heading">{note}</span>
        </div>
      )}

      {children}
    </article>
  );
}
