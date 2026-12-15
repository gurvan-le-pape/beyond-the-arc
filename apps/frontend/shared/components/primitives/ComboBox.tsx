// apps/frontend/shared/components/primitives/ComboBox.tsx
"use client";

import { X } from "lucide-react";
import { useId, useState } from "react";
import {
  Autocomplete,
  Button,
  Dialog,
  DialogTrigger,
  ListBox,
  ListBoxItem,
  Popover,
  Text as AriaText,
} from "react-aria-components";

import { SearchField } from "@/shared/components/forms/SearchField";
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
   * Whether the empty search lists results. False for a search with nothing
   * to show before something is typed. Default: true.
   */
  readonly browsable?: boolean;
  /** Shown on the button while nothing is chosen. */
  readonly placeholder?: string;
  /** The results of the latest search. */
  readonly options: ComboBoxOption<NoInfer<V>>[];
  readonly value: V | undefined;
  /**
   * The chosen option's name, shown on the button. The results of a search
   * seldom include the chosen option, so it cannot be read from them.
   */
  readonly selectedLabel: string | undefined;
  /** Called with the picked option's value, or `undefined` when cleared. */
  readonly onChange: (value: V | undefined) => void;
  /** Called with what is typed, and with "" when the panel closes. */
  readonly onSearchChange: (search: string) => void;
  /** The latest search is in flight. */
  readonly isLoading?: boolean;
  /**
   * Why the latest search failed. The list says so instead of reporting no
   * results; offering a retry is the caller's.
   */
  readonly error?: string;
  /**
   * Copy the field cannot know: the names of the clear-choice and
   * clear-search buttons, and what the list says while loading, when nothing
   * matches, and — for a field that is not `browsable` — before anything is
   * typed.
   */
  readonly labels: {
    readonly clear: string;
    readonly clearSearch: string;
    readonly loading: string;
    readonly empty: string;
    readonly typeToSearch?: string;
  };
}

/**
 * A picker over a server-side search: a button showing the chosen option,
 * which opens a panel with a search field over its results.
 *
 * The chosen value and the typed search live in different elements, so
 * neither has to be reconciled with the other: the button shows
 * `selectedLabel`, the field holds only the search, and the search starts
 * empty each time the panel opens. React Aria owns the rest — focus into the
 * field and back to the button, ↓/↑ through the results while typing, Enter
 * to pick the highlighted one (the first, until an arrow moves), Escape to
 * clear the search and then to close, a click outside to close.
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
 *   labels={labels}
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
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const labelId = useId();
  const valueId = useId();

  const typeSearch = (text: string) => {
    setSearch(text);
    onSearchChange(text);
  };

  const openChange = (open: boolean) => {
    setIsOpen(open);
    if (!open) typeSearch("");
  };

  const emptyStateText = () => {
    if (isLoading) return labels.loading;
    if (error) return error;
    if (!browsable && search.trim() === "" && labels.typeToSearch)
      return labels.typeToSearch;
    return labels.empty;
  };

  const chosen = value === undefined ? undefined : selectedLabel;

  return (
    <div className="relative w-full">
      <span
        id={labelId}
        className={cn(FIELD_LABEL, "block", hideLabel && "sr-only")}
      >
        {label}
      </span>

      <div className="relative">
        <DialogTrigger isOpen={isOpen} onOpenChange={openChange}>
          <Button
            aria-labelledby={`${labelId} ${valueId}`}
            className={cn(
              DROPDOWN_TRIGGER_BASE,
              "flex items-center text-left",
              chosen !== undefined && "pr-16",
            )}
          >
            <span
              id={valueId}
              className={cn(
                "block truncate",
                chosen === undefined && "text-text-secondary",
              )}
            >
              {chosen ?? placeholder}
            </span>
          </Button>

          <Popover
            placement="bottom start"
            offset={4}
            containerPadding={16}
            className={cn(DROPDOWN_POPUP, "min-w-72")}
          >
            <Dialog aria-label={label} className="focus-visible:outline-none">
              <Autocomplete inputValue={search} onInputChange={typeSearch}>
                <div className="border-b border-divide p-2">
                  <SearchField
                    aria-label={label}
                    // The panel opens to type into this field.
                    // eslint-disable-next-line jsx-a11y/no-autofocus
                    autoFocus
                    labels={{ clear: labels.clearSearch }}
                  />
                </div>
                <ListBox
                  aria-label={label}
                  items={options.map((option) => ({
                    ...option,
                    id: option.value,
                  }))}
                  selectionMode="single"
                  selectedKeys={value === undefined ? [] : [value]}
                  onSelectionChange={(keys) => {
                    // Pressing the chosen option again deselects it in React
                    // Aria's terms; here it only closes the panel.
                    const [picked] = keys === "all" ? [] : [...keys];
                    // The set is empty when the chosen option is pressed again.
                    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
                    if (picked !== undefined) onChange(picked as V);
                    openChange(false);
                  }}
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
              </Autocomplete>
            </Dialog>
          </Popover>
        </DialogTrigger>
        {/* Outside the DialogTrigger: a Button inside it becomes another
          trigger, and pressing ✕ would open the panel. */}
        <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center gap-1 pr-3">
          {chosen !== undefined && (
            <span className="pointer-events-auto">
              <IconButton
                size="xs"
                label={labels.clear}
                onPress={() => onChange(undefined)}
              >
                <X aria-hidden="true" />
              </IconButton>
            </span>
          )}
          <SelectChevron open={isOpen} />
        </span>
      </div>
    </div>
  );
}
