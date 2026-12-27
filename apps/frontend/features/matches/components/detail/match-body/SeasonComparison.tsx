// apps/frontend/features/matches/components/detail/match-body/SeasonComparison.tsx
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { FormGuide } from "@/features/competitions/standings/components/FormGuide";
import type { StandingRow } from "@/features/competitions/standings/types/StandingRow";
import type { MatchTeam } from "@/features/matches/types/MatchTeam";
import { Section } from "@/shared/components/blocks/Section";
import { Text } from "@/shared/components/typography/Text";

interface SeasonComparisonProps {
  readonly homeTeam: MatchTeam;
  readonly awayTeam: MatchTeam;
  /** The pool's official standings; `null` when they could not be loaded. */
  readonly standings: readonly StandingRow[] | null;
}

/**
 * The two teams of a match not yet played, side by side as in the header:
 * their place in the pool's official standings, their record and their last
 * results.
 *
 * It tells apart what it could not get from what does not exist yet: standings
 * that failed to load, or that miss a team, are said to be unavailable, and
 * two teams with no result yet are said to have none.
 */
export function SeasonComparison({
  homeTeam,
  awayTeam,
  standings,
}: SeasonComparisonProps) {
  const t = useTranslations("matches.seasonComparison");
  const tCommon = useTranslations("common");
  const tForm = useTranslations("competitions.form");
  const format = useFormatter();

  const home = standings?.find((row) => row.teamId === homeTeam.teamId);
  const away = standings?.find((row) => row.teamId === awayTeam.teamId);

  if (!home || !away) {
    return (
      <Section title={t("title")}>
        <Text variant="body">{t("unavailable")}</Text>
      </Section>
    );
  }

  if (home.gamesPlayed === 0 && away.gamesPlayed === 0) {
    return (
      <Section title={t("title")}>
        <Text variant="body">{t("noResults")}</Text>
      </Section>
    );
  }

  const row = (label: string, value: (team: StandingRow) => ReactNode) => (
    <tr className="border-t border-divide">
      <td className="py-3 text-left font-semibold tabular-nums text-text-heading">
        {value(home)}
      </td>
      <th scope="row" className="px-2 py-3 text-center font-normal">
        <Text variant="caption">{label}</Text>
      </th>
      <td className="py-3 text-right font-semibold tabular-nums text-text-heading">
        {value(away)}
      </td>
    </tr>
  );

  return (
    <Section title={t("title")}>
      <table className="mx-auto w-full max-w-3xl table-fixed">
        <colgroup>
          <col />
          <col className="w-20 sm:w-48" />
          <col />
        </colgroup>
        <thead>
          <tr className="align-bottom">
            <th scope="col" className="pb-3 text-left">
              <Text variant="label">{homeTeam.teamName}</Text>
            </th>
            <td />
            <th scope="col" className="pb-3 text-right">
              <Text variant="label">{awayTeam.teamName}</Text>
            </th>
          </tr>
        </thead>
        <tbody>
          {row(t("rank"), (team) => team.rank)}
          {row(tCommon("stats.points.full"), (team) => team.points)}
          {row(tCommon("table.gamesWon"), (team) => team.gamesWon)}
          {row(tCommon("table.gamesLost"), (team) => team.gamesLost)}
          {row(tCommon("table.pointDifference"), (team) =>
            format.number(team.pointDifference, { signDisplay: "exceptZero" }),
          )}
          {row(tForm("title"), (team) => (
            <FormGuide games={team.form} wrap />
          ))}
        </tbody>
      </table>
    </Section>
  );
}
