/** A titled run of menu items laid out as a responsive card grid (min column --menu-col). */
export function MenuSection({ title, children }: { title?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      {title && <h2 className="font-display text-lg">{title}</h2>}
      <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(var(--menu-col),100%),1fr))]">
        {children}
      </div>
    </section>
  );
}
