// apps/frontend/shared/components/domain/matches/MatchScore.spec.tsx
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MatchStatus } from "@/shared/constants/matchStatuses";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { MatchScore } from "./MatchScore";

/**
 * A score is shown for a match that was played, and for one being played when
 * its running score is given. Before then — and while the scheduler is still
 * writing a match, when its scores can already be set — every layout says why
 * there is none instead of showing a number.
 */

const VARIANTS = ["list", "compact", "hero"] as const;

describe("MatchScore", () => {
  it.each(VARIANTS)(
    "shows a played match's score, home first (%s)",
    (variant) => {
      const { container } = renderWithIntl(
        <MatchScore
          homeScore={81}
          awayScore={74}
          status={MatchStatus.COMPLETED}
          variant={variant}
        />,
      );
      expect(container).toHaveTextContent(/^81–74$/);
    },
  );

  it.each(
    VARIANTS.flatMap((variant) => [
      [MatchStatus.SCHEDULED, variant, "Upcoming"],
      [MatchStatus.GENERATING, variant, "Upcoming"],
      [MatchStatus.FAILED, variant, "Result unavailable"],
    ]),
  )(
    "shows no score for a %s match, and says why (%s)",
    (status, variant, reason) => {
      const { container } = renderWithIntl(
        <MatchScore
          homeScore={0}
          awayScore={0}
          status={status as MatchStatus}
          variant={variant as (typeof VARIANTS)[number]}
        />,
      );
      expect(container).toHaveTextContent(new RegExp(`^${reason}$`));
      expect(screen.queryByText("0")).not.toBeInTheDocument();
    },
  );

  it.each(VARIANTS)(
    "shows a live match's running score with neither side as the winner (%s)",
    (variant) => {
      const { container } = renderWithIntl(
        <MatchScore
          homeScore={44}
          awayScore={29}
          status={MatchStatus.LIVE}
          variant={variant}
        />,
      );
      expect(container).toHaveTextContent(/^44–29$/);
      // The trailing side is drawn exactly like the leading one.
      expect(screen.getByText("29").className).toBe(
        screen.getByText("44").className,
      );
    },
  );

  it.each(VARIANTS)(
    "says a live match is live when it has no score to show (%s)",
    (variant) => {
      const { container } = renderWithIntl(
        <MatchScore
          homeScore={null}
          awayScore={null}
          status={MatchStatus.LIVE}
          variant={variant}
        />,
      );
      expect(container).toHaveTextContent(/^Live$/);
    },
  );
});
