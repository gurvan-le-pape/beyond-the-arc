// src/frontend/shared/components/primitives/ComboBox.tsx
"use client";

import { X } from "lucide-react";
import { useState } from "react";
import {
  Button,
  ComboBox as AriaComboBox,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Text as AriaText,
} from "react-aria-components";

import { cn } from "@/shared/utils/cn";

import {
  DROPDOWN_EMPTY,
  DROPDOWN_LIST,
  DROPDOWN_OPTION,
  DROPDOWN_POPUP,
  DROPDOWN_TRIGGER_BASE,
} from "./dropdownStyles";
import { FIELD_LABEL } from "./fieldStyles";
import { IconButton } from "./IconButton";
import { SelectChevron } from "./SelectChevron";

/** A picker's value: an id, a code, or an enum member. */
export type OptionValue = string | number;

/**
 * One choice in a picker. `value: undefined` is the "all"/"none" choice, which
 * is selected while the picker's own value is `undefined`.
 */
export interface ComboBoxOption<V extends OptionValue = OptionValue> {
  value: V | undefined;
  label: string;
  /** A quieter second line under the label, in a ComboBox's list. */
  description?: string;
}

export interface ComboBoxProps<V extends OptionValue = OptionValue> {
  readonly label: string;
  /**
   * Keep the label for screen readers but hide it visually, for a field whose
   * purpose is plain from its surroundings. Default: false.
   */
  readonly hideLabel?: boolean;
  /**
   * Offer the chevron, which opens the results of the empty search. False for
   * a search with nothing to show before something is typed. Default: true.
   */
  readonly browsable?: boolean;
  /** Shown in the empty field. */
  readonly placeholder?: string;
  /** The results of the latest search. */
  readonly options: ComboBoxOption<NoInfer<V>>[];
  readonly value: V | undefined;
  /**
   * The field's text while `value` is set and nobody is typing. The results of
   * a search seldom include the chosen option, so it cannot be read from them.
   */
  readonly selectedLabel: string | undefined;
  /** Called with the picked option's value, or `undefined` when cleared. */
  readonly onChange: (value: V | undefined) => void;
  /** Called with what is typed, and with "" when the typing is abandoned. */
  readonly onSearchChange: (search: string) => void;
  /** The latest search is in flight. */
  readonly isLoading?: boolean;
  /**
   * Why the latest search failed. The list says so instead of reporting no
   * results; offering a retry is the caller's.
   */
  readonly error?: string;
  /**
   * Copy the field cannot know: the clear button's name and what the list
   * says while loading, when nothing matches, and — for a field that is not
   * `browsable` — before anything is typed.
   */
  readonly labels: {
    readonly clear: string;
    readonly loading: string;
    readonly empty: string;
    readonly typeToSearch?: string;
  };
}

/**
 * An autocomplete over a server-side search, on React Aria's ComboBox: the
 * field is the search, and its results open below it as you type, or from the
 * chevron when `browsable`.
 *
 * Picking an option reports it and shows `selectedLabel` in the field. Leaving
 * the field without picking puts `selectedLabel` back, and the search with it;
 * leaving it emptied, or pressing ✕, clears the value. React Aria owns the
 * keyboard (↓/↑ through the results, Enter picks, Escape closes then reverts),
 * the virtual focus on the options, and the announcements.
 *
 * The field's value and text are both controlled, so React Aria leaves the
 * text to this component and reports through its own callbacks:
 * `onInputChange` for typing, `onChange` for a pick and again on blur and
 * Escape to have the chosen name put back, and `onBlur` only when the field
 * is really left, not when its virtual focus moves into the list. Escape on
 * an emptied field is the one case React Aria cannot see, so the input
 * handles it.
 *
 * @example
 * <ComboBox
 *   label="Clubs"
 *   placeholder="All clubs"
 *   options={results}
 *   value={clubId}
 *   selectedLabel={clubName}
 *   onChange={setClubId}
 *   onSearchChange={setSearch}
 *   isLoading={isLoading}
 * />
 */
export function ComboBox<V extends OptionValue>({
  label,
  hideLabel = false,
  browsable = true,
  placeholder,
  options,
  value,
  selectedLabel,
  onChange,
  onSearchChange,
  isLoading = false,
  error,
  labels,
}: ComboBoxProps<V>) {
  // What is typed, or null while the field shows the chosen option.
  const [draft, setDraft] = useState<string | null>(null);
  const shownText = draft ?? (value === undefined ? "" : (selectedLabel ?? ""));

  const settle = () => {
    setDraft(null);
    onSearchChange("");
  };

  const pick = (picked: V | undefined) => {
    settle();
    onChange(picked);
  };

  const emptyStateText = () => {
    if (isLoading) return labels.loading;
    if (error) return error;
    if (!browsable && shownText.trim() === "" && labels.typeToSearch)
      return labels.typeToSearch;
    return labels.empty;
  };

  return (
    <AriaComboBox
      className="relative w-full"
      items={options.map((option) => ({ ...option, id: option.value }))}
      // React Aria keys cannot be undefined; options standing for "all" are
      // not offered in a search.
      value={value ?? null}
      onChange={(key) => {
        // React Aria commits the selection again when the field loses focus;
        // the same value is no change, and the search's results may no
        // longer hold its label.
        if (key === null || key === value) settle();
        else pick(key as V);
      }}
      inputValue={shownText}
      onInputChange={(text) => {
        // React Aria writes the chosen option's name back when that option is
        // clicked again: showing the chosen name is not a search.
        if (value !== undefined && text === selectedLabel) settle();
        else {
          setDraft(text);
          onSearchChange(text);
        }
      }}
      // With the text controlled, React Aria leaves clearing an emptied field
      // to this component.
      onBlur={() => {
        if (draft === "" && value !== undefined) pick(undefined);
      }}
      allowsEmptyCollection
    >
      {({ isOpen }) => (
        <>
          <Label className={cn(FIELD_LABEL, hideLabel && "sr-only")}>
            {label}
          </Label>

          <div className="relative">
            <Input
              placeholder={placeholder}
              className={cn(
                DROPDOWN_TRIGGER_BASE,
                browsable && value !== undefined && "pr-16",
                "truncate",
              )}
              // React Aria's Escape puts the name back only when the text
              // differs from the chosen option's name in the current results.
              // A search's results seldom hold the chosen club, so an emptied
              // field looks unchanged to it.
              onKeyDown={(event) => {
                if (event.key === "Escape") settle();
              }}
            />

            <span className="absolute inset-y-0 right-0 flex items-center gap-1 pr-2">
              {value !== undefined && (
                // slot={null}: outside the ComboBox's ButtonContext, which
                // would make this a second trigger that opens the list.
                <IconButton
                  slot={null}
                  size="xs"
                  label={labels.clear}
                  onPress={() => pick(undefined)}
                >
                  <X aria-hidden="true" />
                </IconButton>
              )}
              {browsable && (
                <Button className="rounded p-1 focus-ring">
                  <SelectChevron open={isOpen} />
                </Button>
              )}
            </span>
          </div>

          <Popover
            placement="bottom start"
            offset={4}
            containerPadding={16}
            className={DROPDOWN_POPUP}
          >
            <ListBox
              className={DROPDOWN_LIST}
              renderEmptyState={() => (
                <p className={DROPDOWN_EMPTY}>{emptyStateText()}</p>
              )}
            >
              {(option: ComboBoxOption<V>) => (
                <ListBoxItem
                  id={option.value}
                  textValue={option.label}
                  className={DROPDOWN_OPTION}
                >
                  <AriaText slot="label" className="block">
                    {option.label}
                  </AriaText>
                  {option.description && (
                    <AriaText
                      slot="description"
                      className="block text-xs font-normal text-text-secondary"
                    >
                      {option.description}
                    </AriaText>
                  )}
                </ListBoxItem>
              )}
            </ListBox>
          </Popover>
        </>
      )}
    </AriaComboBox>
  );
}
