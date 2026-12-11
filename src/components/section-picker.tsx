"use client";

import { ChevronDown } from "lucide-react";

export type SectionOption = { value: string; label: string };

/**
 * The public menu's section picker. It reads as a heading — the current choice in the display
 * face on a soft tint, chevron at the right edge — but underneath it is a native select laid
 * invisibly over the label: phones open their own picker, and its 16px text keeps iOS from
 * zooming in on tap. Hover and focus are drawn on the label (peer-*).
 */
export function SectionPicker({
  value,
  options,
  onChange,
  label = "Menu section",
}: {
  value: string;
  options: SectionOption[];
  onChange: (value: string) => void;
  label?: string;
}) {
  const current = options.find((o) => o.value === value)?.label ?? "";
  return (
    <div className="relative mx-auto flex w-fit max-w-full">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="peer absolute inset-0 z-10 h-full w-full cursor-pointer appearance-none text-base opacity-0"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <span
        aria-hidden
        // Label centred; the chevron sits on the right edge, with equal padding both sides.
        className="relative inline-flex min-h-11 min-w-48 max-w-full items-center justify-center rounded-lg bg-surface-selected px-8 py-1.5 font-display text-base font-semibold tracking-snug text-heading transition-colors peer-hover:bg-[var(--lavender-100)] peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50"
      >
        <span className="truncate">{current}</span>
        <ChevronDown className="absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
      </span>
    </div>
  );
}
