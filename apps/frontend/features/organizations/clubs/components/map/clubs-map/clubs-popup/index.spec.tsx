// apps/frontend/features/organizations/clubs/components/map/clubs-map/clubs-popup/index.spec.tsx
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ClubBasic } from "../../../../types/ClubBasic";
import { ClubsPopup } from "./index";

describe("ClubsPopup", () => {
  it("renders nothing for a club with no coordinates", () => {
    const club = { id: 1, name: "Club", longitude: null, latitude: null };
    const { container } = render(
      <ClubsPopup
        clubs={[club as ClubBasic]}
        departments={[]}
        onClose={vi.fn()}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
