import { ImagePlus } from "lucide-react";

/** Entity photo thumbnail (--thumb, 4rem). Empty: a muted tile with a placeholder glyph. */
export function Thumb({ src, alt = "" }: { src: string | null | undefined; alt?: string }) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={alt} className="size-16 shrink-0 rounded-lg border border-border object-cover" />
    );
  }
  return (
    <div
      aria-hidden
      className="flex size-16 shrink-0 items-center justify-center rounded-lg border border-border bg-muted"
    >
      <ImagePlus className="size-5 text-muted-foreground" />
    </div>
  );
}
