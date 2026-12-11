"use client";

import { Button } from "@/components/ui/button";

export type FilterOption = { value: string; label: React.ReactNode; disabled?: boolean };

/**
 * A row of toggle buttons. `value` is a single string for pick-one filters, or a list for
 * filters where several can be on at once (the caller decides what a click does).
 */
export function FilterBar({
  options,
  value,
  onChange,
}: {
  options: FilterOption[];
  value: string | string[];
  onChange: (value: string) => void;
}) {
  const isOn = (v: string) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <Button
          key={o.value}
          type="button"
          size="sm"
          variant={isOn(o.value) ? "default" : "outline"}
          aria-pressed={isOn(o.value)}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </Button>
      ))}
    </div>
  );
}
