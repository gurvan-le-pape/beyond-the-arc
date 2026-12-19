// apps/frontend/features/matches/components/list/match-day/ChampionshipSection.tsx
import { useTranslations } from "next-intl";

import { buildChampionshipHeading } from "@/features/competitions/championships/utils/buildChampionshipHeading";
import { LiveBadge } from "@/features/matches/components/LiveBadge";
import type { ChampionshipMatches } from "@/features/matches/types/ChampionshipMatches";
import { TextLink } from "@/shared/components/primitives/TextLink";
import { Text } from "@/shared/components/typography/Text";
import { MatchStatus } from "@/shared/constants/matchStatuses";

import { MatchesSection } from "../matches-section";

interface ChampionshipSectionProps {
  readonly group: ChampionshipMatches;
  readonly expandedMatchIds: number[];
  readonly onToggleExpand: (matchId: number) => void;
}

/**
 * One championship's matches of the day: its name, linking to the
 * championship, a Live label while any of them is being played, and the
 * matches by tip-off.
 */
export function ChampionshipSection({
  group,
  expandedMatchIds,
  onToggleExpand,
}: ChampionshipSectionProps) {
  const tCommon = useTranslations("common");
  const tCompetitions = useTranslations("competitions");
  const { championship, matches } = group;
  const headingId = `championship-${championship.id}`;
  // The organiser's place names the championship, as on its own page; a
  // national championship has none.
  const name =
    championship.departmentName ??
    championship.regionName ??
    tCommon(`competition.levels.${championship.level}`);
  const details = buildChampionshipHeading(championship, {
    gender: tCommon(`gender.${championship.gender}`),
    division: tCompetitions("divisionWithValue", {
      value: championship.division,
    }),
  });
  const isLive = matches.some((match) => match.status === MatchStatus.LIVE);

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden rounded-lg border border-divide"
    >
      <header className="flex items-start justify-between gap-3 px-4 py-3">
        <div>
          <Text variant="h3" as="h3" id={headingId}>
            <TextLink href={`/championships/${championship.id}`}>
              {name}
            </TextLink>
          </Text>
          <Text variant="caption">{details}</Text>
        </div>
        {isLive && <LiveBadge />}
      </header>
      <MatchesSection
        currentMatches={matches}
        expandedMatchIds={expandedMatchIds}
        onToggleExpand={onToggleExpand}
        timeHeading="h4"
      />
    </section>
  );
}
