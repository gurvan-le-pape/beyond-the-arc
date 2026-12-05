// src/frontend/shared/components/primitives/ComboBox.spec.tsx
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { ComboBox, type ComboBoxProps } from "./ComboBox";

const CLUBS = [
  { value: 1, label: "Brest Basket" },
  { value: 2, label: "Quimper UJAP" },
  { value: 3, label: "Rennes Basket" },
];

const LABELS = {
  clear: "Clear club",
  loading: "Searching…",
  empty: "No club found",
  typeToSearch: "Type a club name",
};

const field = () => screen.getByRole("combobox", { name: "Club" });

type HarnessProps = Partial<ComboBoxProps<number>> & {
  readonly initial?: number;
  readonly onChange?: (value: number | undefined) => void;
  readonly onSearchChange?: (search: string) => void;
};

/**
 * A caller as the app writes one: the search runs "server-side" over
 * `CLUBS`, and the chosen club's name is kept beside its id.
 */
function Harness({
  initial,
  onChange,
  onSearchChange,
  ...props
}: HarnessProps) {
  const [value, setValue] = useState<number | undefined>(initial);
  const [search, setSearch] = useState("");
  const options = CLUBS.filter((club) =>
    club.label.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <>
      <ComboBox<number>
        label="Club"
        placeholder="All clubs"
        options={options}
        value={value}
        selectedLabel={CLUBS.find((club) => club.value === value)?.label}
        onChange={(next) => {
          setValue(next);
          onChange?.(next);
        }}
        onSearchChange={(next) => {
          setSearch(next);
          onSearchChange?.(next);
        }}
        labels={LABELS}
        {...props}
      />
      {/* Somewhere to click away to. While the list is open React Aria hides
          everything outside it from the accessibility tree, so a test finds
          this by its text rather than its role. */}
      <button type="button">elsewhere</button>
    </>
  );
}

describe("ComboBox", () => {
  it("searches as you type and picks a result", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await user.type(field(), "basket");
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["Brest Basket", "Rennes Basket"]);

    await user.click(screen.getByRole("option", { name: "Rennes Basket" }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith(3);
    expect(field()).toHaveValue("Rennes Basket");
  });

  it("is driven by the keyboard", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await user.type(field(), "quim");
    await user.keyboard("{ArrowDown}{Enter}");

    expect(onChange).toHaveBeenCalledExactlyOnceWith(2);
    expect(field()).toHaveValue("Quimper UJAP");
  });

  it("puts the chosen club back when the field is left mid-search", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onSearchChange = vi.fn();
    render(
      <Harness
        initial={1}
        onChange={onChange}
        onSearchChange={onSearchChange}
      />,
    );

    await user.clear(field());
    await user.type(field(), "ren");
    await user.click(screen.getByText("elsewhere"));

    expect(field()).toHaveValue("Brest Basket");
    expect(onSearchChange).toHaveBeenLastCalledWith("");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("clears the value when the field is left empty", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={1} onChange={onChange} />);

    await user.clear(field());
    await user.click(screen.getByText("elsewhere"));

    expect(onChange).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(field()).toHaveValue("");
  });

  it("clears the value from the ✕ button, which only shows while one is set", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={2} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "Clear club" }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(field()).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Clear club" })).toBeNull();
  });

  it("says why the list is empty: loading, failed, or no match", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness isLoading />);

    await user.type(field(), "zzz");
    expect(screen.getByRole("listbox")).toHaveTextContent("Searching…");

    rerender(<Harness error="Search failed" />);
    expect(screen.getByRole("listbox")).toHaveTextContent("Search failed");

    rerender(<Harness />);
    expect(screen.getByRole("listbox")).toHaveTextContent("No club found");
  });

  it("asks for typing before a search when it is not browsable", async () => {
    const user = userEvent.setup();
    render(<Harness browsable={false} options={[]} />);

    await user.type(field(), " ");

    expect(screen.getByRole("listbox")).toHaveTextContent("Type a club name");
  });

  it("puts the chosen club back when the field is tabbed out of mid-search", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onSearchChange = vi.fn();
    render(
      <Harness
        initial={1}
        onChange={onChange}
        onSearchChange={onSearchChange}
      />,
    );

    await user.clear(field());
    await user.type(field(), "ren");
    await user.tab();

    expect(field()).not.toHaveFocus();
    expect(field()).toHaveValue("Brest Basket");
    expect(onSearchChange).toHaveBeenLastCalledWith("");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("puts the chosen club back on Escape mid-search", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onSearchChange = vi.fn();
    render(
      <Harness
        initial={1}
        onChange={onChange}
        onSearchChange={onSearchChange}
      />,
    );

    await user.clear(field());
    await user.type(field(), "ren");
    await user.keyboard("{Escape}");

    expect(field()).toHaveValue("Brest Basket");
    expect(onSearchChange).toHaveBeenLastCalledWith("");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("opens every result from the chevron, before anything is typed", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: /Club/ }));

    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("says nothing matched, not to type, once a search is typed", async () => {
    const user = userEvent.setup();
    render(<Harness browsable={false} />);

    await user.type(field(), "zzz");

    expect(screen.getByRole("listbox")).toHaveTextContent("No club found");
  });

  it("shows an option's description under its name", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        options={[
          { value: 1, label: "Brest Basket", description: "Finistère" },
        ]}
      />,
    );

    await user.type(field(), "b");

    expect(
      screen.getByRole("option", { name: /Brest Basket/ }),
    ).toHaveTextContent("Finistère");
  });

  it("keeps the search when React Aria moves its virtual focus onto an option", async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    render(<Harness initial={1} onSearchChange={onSearchChange} />);

    await user.click(field());
    await user.keyboard("{End}{Backspace}");
    // In a browser, opening the list onto the chosen club sends the field a
    // blur and a focusout naming that option while the field keeps the focus:
    // React Aria's virtual focus (dispatchVirtualBlur in react-aria's
    // focus/virtualFocus). jsdom orders the update differently and never
    // sends them, so the test does, as React Aria does.
    const option = screen.getAllByRole("option")[0];
    act(() => {
      field().dispatchEvent(new FocusEvent("blur", { relatedTarget: option }));
      field().dispatchEvent(
        new FocusEvent("focusout", { bubbles: true, relatedTarget: option }),
      );
    });

    expect(field()).toHaveFocus();
    expect(field()).toHaveValue("Brest Baske");
    expect(onSearchChange).toHaveBeenLastCalledWith("Brest Baske");
  });

  it("keeps the chosen club when a search picks it again, and ends the search", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onSearchChange = vi.fn();
    render(
      <Harness
        initial={1}
        onChange={onChange}
        onSearchChange={onSearchChange}
      />,
    );

    await user.clear(field());
    await user.type(field(), "bre");
    await user.click(screen.getByRole("option", { name: "Brest Basket" }));

    expect(field()).toHaveValue("Brest Basket");
    expect(onSearchChange).toHaveBeenLastCalledWith("");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("puts the chosen club back on Escape from an emptied field, when the list does not hold it", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onSearchChange = vi.fn();
    // A server-side search's first page seldom holds the chosen club.
    render(
      <Harness
        initial={1}
        options={CLUBS.filter((club) => club.value !== 1)}
        onChange={onChange}
        onSearchChange={onSearchChange}
      />,
    );

    await user.clear(field());
    await user.keyboard("{Escape}");

    expect(field()).toHaveValue("Brest Basket");
    expect(onSearchChange).toHaveBeenLastCalledWith("");
    expect(onChange).not.toHaveBeenCalled();
  });
});
