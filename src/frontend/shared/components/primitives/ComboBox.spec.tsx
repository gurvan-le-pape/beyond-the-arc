// src/frontend/shared/components/primitives/ComboBox.spec.tsx
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { ComboBox, type ComboBoxProps } from "./ComboBox";

const CLUBS = [
  { value: 1, label: "Brest Basket" },
  { value: 2, label: "Quimper UJAP" },
  { value: 3, label: "Rennes Basket" },
];

const LABELS = {
  clear: "Clear club",
  clearSearch: "Clear search",
  loading: "Searching…",
  empty: "No club found",
  typeToSearch: "Type a club name",
};

/** The button that shows the chosen club and opens the search panel. */
const trigger = () => screen.getByRole("button", { name: /^Club / });
/** The search box inside the open panel. */
const search = () => screen.getByRole("searchbox", { name: "Club" });

const open = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(trigger());
};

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
  );
}

describe("ComboBox", () => {
  beforeAll(() => {
    // React Aria scrolls the highlighted result into view as the search
    // changes; jsdom lays nothing out and has no scrollTo.
    Element.prototype.scrollTo = () => {};
  });

  it("names the button with the label and the chosen club", () => {
    render(<Harness initial={2} />);

    expect(trigger()).toHaveAccessibleName("Club Quimper UJAP");
  });

  it("shows the placeholder while nothing is chosen", () => {
    render(<Harness />);

    expect(trigger()).toHaveAccessibleName("Club All clubs");
  });

  it("opens onto the search box, searches as you type and picks a result", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await open(user);
    expect(search()).toHaveFocus();
    await user.keyboard("basket");
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["Brest Basket", "Rennes Basket"]);

    await user.click(screen.getByRole("option", { name: "Rennes Basket" }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith(3);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger()).toHaveAccessibleName("Club Rennes Basket");
  });

  it("is driven by the keyboard, and gives focus back to the button", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    trigger().focus();
    await user.keyboard("{Enter}");
    await user.keyboard("quim{ArrowDown}{Enter}");

    expect(onChange).toHaveBeenCalledExactlyOnceWith(2);
    await waitFor(() => expect(trigger()).toHaveFocus());
  });

  it("clears the search on a first Escape and closes on the next, keeping the choice", async () => {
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

    await open(user);
    await user.keyboard("ren{Escape}");
    expect(search()).toHaveValue("");
    expect(screen.getAllByRole("option")).toHaveLength(3);

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger()).toHaveAccessibleName("Club Brest Basket");
    expect(onSearchChange).toHaveBeenLastCalledWith("");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("starts each opening with an empty search", async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    render(<Harness initial={1} onSearchChange={onSearchChange} />);

    await open(user);
    await user.keyboard("ren");
    await user.click(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onSearchChange).toHaveBeenLastCalledWith("");

    await open(user);

    expect(search()).toHaveValue("");
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("keeps the chosen club when it is picked again, and closes", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={1} onChange={onChange} />);

    await open(user);
    await user.click(screen.getByRole("option", { name: "Brest Basket" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger()).toHaveAccessibleName("Club Brest Basket");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("clears the choice from the ✕ button without opening the panel", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={2} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "Clear club" }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger()).toHaveAccessibleName("Club All clubs");
    expect(screen.queryByRole("button", { name: "Clear club" })).toBeNull();
  });

  it("says why the list is empty: loading, failed, or no match", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness isLoading />);

    await open(user);
    await user.keyboard("zzz");
    expect(screen.getByRole("listbox")).toHaveTextContent("Searching…");

    rerender(<Harness error="Search failed" />);
    expect(screen.getByRole("listbox")).toHaveTextContent("Search failed");

    rerender(<Harness />);
    expect(screen.getByRole("listbox")).toHaveTextContent("No club found");
  });

  it("asks for typing before a search when it is not browsable", async () => {
    const user = userEvent.setup();
    render(<Harness browsable={false} options={[]} />);

    await open(user);

    expect(screen.getByRole("listbox")).toHaveTextContent("Type a club name");
  });

  it("says nothing matched, not to type, once a search is typed", async () => {
    const user = userEvent.setup();
    render(<Harness browsable={false} />);

    await open(user);
    await user.keyboard("zzz");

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

    await open(user);

    expect(
      screen.getByRole("option", { name: /Brest Basket/ }),
    ).toHaveTextContent("Finistère");
  });
});
