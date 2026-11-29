// src/frontend/shared/components/forms/TextField.spec.tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TextField } from "./TextField";

describe("TextField", () => {
  it("ties the label to the input and reports each change", () => {
    const onChange = vi.fn();
    render(<TextField label="Date" value="" onChange={onChange} />);

    fireEvent.change(screen.getByLabelText("Date"), {
      target: { value: "2026-11-29" },
    });

    expect(onChange).toHaveBeenCalledWith("2026-11-29");
  });

  it("leaves room for an icon before the text", () => {
    render(
      <TextField
        label="Date"
        value=""
        onChange={() => {}}
        icon={<svg data-testid="icon" />}
      />,
    );

    expect(screen.getByTestId("icon")).toBeInTheDocument();
    expect(screen.getByLabelText("Date")).toHaveClass("pl-10");
  });

  it("has no icon padding without an icon", () => {
    render(<TextField label="Date" value="" onChange={() => {}} />);

    expect(screen.getByLabelText("Date")).not.toHaveClass("pl-10");
  });
});
