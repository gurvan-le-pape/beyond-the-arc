// apps/frontend/shared/components/primitives/Switch.spec.tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Switch } from "./Switch";

describe("Switch", () => {
  it("toggles from a click on its label", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Switch isSelected={false} label="Latest first" onChange={onChange} />,
    );

    await user.click(screen.getByText("Latest first"));

    expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
  });
});
