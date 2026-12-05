// src/frontend/shared/components/primitives/MultiSelect.spec.tsx
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { MultiSelect } from "./MultiSelect";

const SECTIONS = [
  {
    title: "Brest",
    options: [
      { value: 1, label: "#4 Le Gall" },
      { value: 2, label: "#7 Morvan" },
    ],
  },
  {
    title: "Quimper",
    options: [
      { value: 3, label: "#5 Tanguy" },
      { value: 4, label: "#9 Riou" },
    ],
  },
];

const trigger = () => screen.getByRole("button", { name: /Players/ });

interface HarnessProps {
  readonly initial?: number[];
  readonly onChange?: (value: Set<number>) => void;
}

/** The picked ids held as one Set, the way the match page holds them. */
function Harness({ initial = [], onChange }: HarnessProps) {
  const [picked, setPicked] = useState(new Set(initial));

  return (
    <MultiSelect<number>
      label="Players"
      hideLabel
      placeholder="All players"
      sections={SECTIONS}
      value={picked}
      onChange={(next) => {
        setPicked(next);
        onChange?.(next);
      }}
      labels={{ clear: "Clear", picked: (count) => `${count} players` }}
    />
  );
}

describe("MultiSelect", () => {
  it("shows the placeholder, the one pick, or how many are picked", () => {
    const { rerender } = render(<Harness />);
    expect(trigger()).toHaveTextContent("All players");

    rerender(<Harness key="one" initial={[3]} />);
    expect(trigger()).toHaveTextContent("#5 Tanguy");

    rerender(<Harness key="two" initial={[1, 4]} />);
    expect(trigger()).toHaveTextContent("2 players");
  });

  it("lists every option under its section's heading", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(trigger());

    const quimper = screen.getByRole("group", { name: "Quimper" });
    expect(
      within(quimper)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["#5 Tanguy", "#9 Riou"]);
  });

  it("stays open while options are toggled, and reports the whole set", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await user.click(trigger());
    await user.click(screen.getByRole("option", { name: "#7 Morvan" }));
    await user.click(screen.getByRole("option", { name: "#9 Riou" }));

    expect(screen.getByRole("listbox")).toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith(new Set([2, 4]));

    await user.click(screen.getByRole("option", { name: "#7 Morvan" }));
    expect(onChange).toHaveBeenLastCalledWith(new Set([4]));
  });

  it("is driven by the keyboard, and gives focus back to the trigger", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    trigger().focus();
    await user.keyboard("{Enter}{ArrowDown}{ArrowDown} {Escape}");

    expect(onChange).toHaveBeenLastCalledWith(new Set([3]));
    expect(screen.queryByRole("listbox")).toBeNull();
    await waitFor(() => expect(trigger()).toHaveFocus());
  });

  it("marks the picked options as selected", async () => {
    const user = userEvent.setup();
    render(<Harness initial={[1, 4]} />);

    await user.click(trigger());

    expect(
      screen
        .getAllByRole("option", { selected: true })
        .map((option) => option.textContent),
    ).toEqual(["#4 Le Gall", "#9 Riou"]);
  });

  it("clears every pick from ✕ without opening the list, and only offers it while one is set", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={[1, 4]} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "Clear" }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith(new Set());
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(trigger()).toHaveTextContent("All players");
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
  });
});
