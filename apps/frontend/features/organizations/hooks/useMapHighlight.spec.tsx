// apps/frontend/features/organizations/hooks/useMapHighlight.spec.tsx
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useMapHighlight } from "./useMapHighlight";

describe("useMapHighlight", () => {
  it("lights a row's shape on hover and focus, and clears it on leave and blur", () => {
    const { result } = renderHook(() => useMapHighlight());
    const row = () => result.current.rowProps("2A");

    act(() => row().onMouseEnter());
    expect(result.current.highlighted).toBe("2A");
    act(() => row().onMouseLeave());
    expect(result.current.highlighted).toBeNull();
    act(() => row().onFocus());
    expect(result.current.highlighted).toBe("2A");
    act(() => row().onBlur());
    expect(result.current.highlighted).toBeNull();
  });

  it("lights nothing for a row with no shape", () => {
    const { result } = renderHook(() => useMapHighlight());
    act(() => result.current.setHighlighted("75"));
    act(() => result.current.rowProps(undefined).onMouseEnter());
    expect(result.current.highlighted).toBeNull();
  });
});
