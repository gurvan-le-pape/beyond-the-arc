// src/frontend/shared/components/primitives/Switch.spec.tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Switch } from "./Switch";

describe("Switch", () => {
  it("is a switch named by its label, reflecting `isSelected`", () => {
    render(<Switch isSelected label="Latest first" onChange={vi.fn()} />);

    expect(screen.getByRole("switch", { name: "Latest first" })).toBeChecked();
  });

  it("toggles from a click on its label", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Switch
        isSelected={false}
        label="Latest first"
        onChange={onChange}
      />,
    );

    await user.click(screen.getByText("Latest first"));

    expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("toggles from the space bar", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Switch isSelected label="Latest first" onChange={onChange} />,
    );

    await user.tab();
    await user.keyboard(" ");

    expect(onChange).toHaveBeenCalledExactlyOnceWith(false);
  });
});
