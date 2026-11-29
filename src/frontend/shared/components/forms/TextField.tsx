// src/frontend/shared/components/forms/TextField.tsx
"use client";

import type { ReactNode } from "react";
import {
  Input as AriaInput,
  Label,
  TextField as AriaTextField,
} from "react-aria-components";

import {
  FIELD_BOX,
  FIELD_ICON,
  FIELD_LABEL,
} from "@/shared/components/primitives";
import { cn } from "@/shared/utils";

export interface TextFieldProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** The native input type; a search box is a `SearchField`. */
  readonly type?: "text" | "date" | "email" | "number" | "tel" | "url";
  /** Before the text: a decorative icon, sized `w-5 h-5`. */
  readonly icon?: ReactNode;
}

/**
 * A labelled text field, on React Aria's TextField: the label is tied to the
 * input, and `onChange` receives the string.
 *
 * For searching, use `SearchField`, which adds the clear button and Escape.
 *
 * @example
 * <TextField type="date" label="Date" value={date} onChange={setDate} icon={<Calendar className="w-5 h-5" />} />
 */
export function TextField({
  label,
  value,
  onChange,
  type = "text",
  icon,
}: TextFieldProps) {
  return (
    <AriaTextField
      value={value}
      onChange={onChange}
      type={type}
      className="w-full"
    >
      <Label className={FIELD_LABEL}>{label}</Label>
      <div className="relative">
        {icon && <div className={FIELD_ICON}>{icon}</div>}
        <AriaInput className={cn(FIELD_BOX, icon && "pl-10")} />
      </div>
    </AriaTextField>
  );
}
