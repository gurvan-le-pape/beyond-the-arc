// apps/frontend/shared/components/primitives/MultiSelect.tsx
"use client";

import { Check, X } from "lucide-react";
import {
  Button,
  Header,
  Label,
  ListBox,
  ListBoxItem,
  ListBoxSection,
  Popover,
  Select as AriaSelect,
  SelectValue,
} from "react-aria-components";

import { cn } from "@/shared/utils/cn";

import {
  DROPDOWN_LIST,
  DROPDOWN_OPTION,
  DROPDOWN_POPUP,
  DROPDOWN_TRIGGER_BASE,
} from "./dropdownStyles";
import { FIELD_LABEL } from "./fieldStyles";
import { IconButton } from "./IconButton";
import { SelectChevron } from "./SelectChevron";

/** One group of options under a heading, such as one team's players. */
export interface MultiSelectSection<K extends string | number> {
  readonly title: string;
  readonly options: readonly { readonly value: K; readonly label: string }[];
}

export interface MultiSelectProps<K extends string | number> {
  readonly label: string;
  /**
   * Keep the label for screen readers but hide it visually, for a picker whose
   * purpose is plain from its surroundings. Default: false.
   */
  readonly hideLabel?: boolean;
  readonly sections: readonly MultiSelectSection<K>[];
  readonly value: ReadonlySet<K>;
  readonly onChange: (value: Set<K>) => void;
  /** Shown on the trigger while nothing is picked. */
  readonly placeholder: string;
  readonly className?: string;
  /**
   * Copy the picker cannot know: the clear button's name, and what the
   * trigger shows for several picks. A single pick shows its own label.
   */
  readonly labels: {
    readonly clear: string;
    readonly picked: (count: number) => string;
  };
}

/**
 * A picker of any number of options, grouped under headings, on React Aria's
 * Select in multiple-selection mode.
 *
 * The trigger shows the placeholder, the one picked option, or how many are
 * picked; ✕ beside it clears them. React Aria owns the rest: the list stays
 * open while options are toggled, the keyboard (arrows, typeahead,
 * Enter/Space to toggle, Escape), focus into the list and back to the
 * trigger, and the labelling.
 *
 * @example
 * <MultiSelect
 *   label="Players"
 *   hideLabel
 *   placeholder="All players"
 *   sections={[home, away]}
 *   value={playerIds}
 *   onChange={setPlayerIds}
 *   labels={{ clear: "Clear", picked: (n) => `${n} players` }}
 * />
 */
export function MultiSelect<K extends string | number>({
  label,
  hideLabel = false,
  sections,
  value,
  onChange,
  placeholder,
  className,
  labels,
}: MultiSelectProps<K>) {
  return (
    <div className={cn("relative", className)}>
      <AriaSelect
        selectionMode="multiple"
        value={[...value]}
        onChange={(keys) => onChange(new Set(keys as K[]))}
        placeholder={placeholder}
      >
        {({ isOpen }) => (
          <>
            <Label className={cn(FIELD_LABEL, hideLabel && "sr-only")}>
              {label}
            </Label>

            <Button
              className={cn(
                DROPDOWN_TRIGGER_BASE,
                "relative flex items-center text-left",
                value.size > 0 && "pr-16",
              )}
            >
              <SelectValue className="block truncate data-[placeholder]:text-text-secondary">
                {({ isPlaceholder, selectedText }) => {
                  if (isPlaceholder) return placeholder;
                  return value.size === 1
                    ? selectedText
                    : labels.picked(value.size);
                }}
              </SelectValue>
              <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                <SelectChevron open={isOpen} />
              </span>
            </Button>

            <Popover
              placement="bottom start"
              offset={4}
              containerPadding={16}
              className={cn(DROPDOWN_POPUP, "min-w-64")}
            >
              <ListBox className={cn(DROPDOWN_LIST, "max-h-80 pt-0")}>
                {sections.map((section) => (
                  <ListBoxSection key={section.title} id={section.title}>
                    {/* Sticky: the list scrolls, and its headings are in it. */}
                    <Header className="sticky top-0 z-10 surface-raised border-b border-divide px-4 pb-1 pt-2 text-xs font-semibold text-text-secondary">
                      {section.title}
                    </Header>
                    {section.options.map((option) => (
                      <ListBoxItem
                        key={option.value}
                        id={option.value}
                        textValue={option.label}
                        className={cn(
                          DROPDOWN_OPTION,
                          "flex items-center justify-between gap-3",
                        )}
                      >
                        {({ isSelected }) => (
                          <>
                            <span className="truncate">{option.label}</span>
                            {/* Several rows are picked at once, and the
                                highlighted row is tinted too: the tick tells
                                them apart. */}
                            {isSelected && (
                              <Check
                                aria-hidden="true"
                                className="h-4 w-4 shrink-0"
                              />
                            )}
                          </>
                        )}
                      </ListBoxItem>
                    ))}
                  </ListBoxSection>
                ))}
              </ListBox>
            </Popover>
          </>
        )}
      </AriaSelect>

      {/* Outside the Select: a Button inside it becomes another trigger, and
          pressing ✕ would open the list. */}
      {value.size > 0 && (
        <span className="absolute bottom-0 right-8 flex h-9 items-center">
          <IconButton
            size="xs"
            label={labels.clear}
            onPress={() => onChange(new Set())}
          >
            <X aria-hidden="true" />
          </IconButton>
        </span>
      )}
    </div>
  );
}
