// apps/frontend/shared/components/blocks/Stat.tsx
import { Text } from "@/shared/components/typography/Text";

interface StatProps {
  readonly value: string;
  readonly label: string;
  /**
   * The label written out, when `label` is an abbreviation: it becomes the
   * abbreviation's title, so the short form stays explained on hover and to
   * assistive technology.
   */
  readonly fullLabel?: string;
}

/**
 * A single number with its label beneath, for stat bands.
 *
 * `value` is a string, not a number: formatting — decimals, separators, units —
 * belongs to the caller, so this never rounds or reformats what it is given.
 */
export function Stat({ value, label, fullLabel }: StatProps) {
  const labelText = fullLabel ? (
    <abbr title={fullLabel} className="no-underline">
      {label}
    </abbr>
  ) : (
    label
  );

  return (
    <div className="flex flex-col items-center justify-center py-5 px-3 text-center">
      <span className="text-2xl font-extrabold leading-none text-text-heading tabular-nums">
        {value}
      </span>
      <Text variant="overline" className="mt-1">
        {labelText}
      </Text>
    </div>
  );
}
