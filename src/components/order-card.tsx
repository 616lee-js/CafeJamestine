/**
 * One order: a header (title, meta line, status, actions), an optional visitor note, then
 * whatever the order needs to be made (`children` — the recipe carousel or the item's notes).
 * Sections are divided rather than boxed, so the order reads as one card.
 */
export function OrderCard({
  id,
  title,
  meta,
  status,
  actions,
  note,
  children,
}: {
  id?: string;
  title: React.ReactNode;
  meta?: React.ReactNode;
  status?: React.ReactNode;
  actions?: React.ReactNode;
  note?: string | null;
  children?: React.ReactNode;
}) {
  return (
    <article
      id={id}
      className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-display text-xl font-semibold tracking-tight text-heading">{title}</h2>
          {meta && <p className="text-sm text-muted-foreground">{meta}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {status}
          {actions}
        </div>
      </header>

      {note && (
        <div className="flex flex-col gap-0.5 px-4 py-3">
          <span className="eyebrow">Note</span>
          <span className="whitespace-pre-wrap text-sm text-heading">{note}</span>
        </div>
      )}

      {children}
    </article>
  );
}
