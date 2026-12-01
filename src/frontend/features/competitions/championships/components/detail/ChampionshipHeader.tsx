// src/frontend/features/competitions/championships/components/detail/ChampionshipHeader.tsx
import { ArrowDown, ArrowUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { Fragment, type ReactNode } from "react";

import { useChampionshipNavigation } from "@/features/competitions/championships/hooks/useChampionshipNavigation";
import type { Championship } from "@/features/competitions/championships/types/Championship";
import { buildChampionshipHeading } from "@/features/competitions/championships/utils/buildChampionshipHeading";
import { Card } from "@/shared/components/primitives/Card";
import { LinkMenu } from "@/shared/components/primitives/LinkMenu";
import { TextLink } from "@/shared/components/primitives/TextLink";
import { Text } from "@/shared/components/typography/Text";
import { CompetitionLevel } from "@/shared/constants/competition-levels";

interface ChampionshipHeaderProps {
  readonly championship: Championship;
  /** Its organiser's championships at the same level, for the facet menus. */
  readonly siblings: Championship[];
  /**
   * The same category and gender at the league's other level, for the link up
   * or the menu of departments down. Empty for a national championship.
   */
  readonly otherLevel: Championship[];
  /**
   * The pool picker, beside the heading: the pool scopes the whole page, both
   * the standings and the matches. Left out when there is one pool.
   */
  readonly poolSelect?: ReactNode;
}

/**
 * The identity block on a championship detail page: the category, gender and
 * division as the page's heading, and under it the organiser, linked to its
 * page, the season and the way to the other level of the league: a link up
 * to the regional championship from a departmental one, a menu of
 * departments down from a regional one.
 *
 * Each facet of the heading is also the way to its siblings: one with
 * somewhere else to go opens a {@link LinkMenu} of them, one without stays
 * plain text, so a championship that is its organiser's only division shows
 * no division control at all.
 *
 * Beside it, the pool picker, when the championship has more than one pool.
 *
 * The organiser is the committee at departmental level and the league
 * otherwise, named after its department or region. It is left out when neither
 * is set — national championships have no organisation above them.
 */
export function ChampionshipHeader({
  championship,
  siblings,
  otherLevel,
  poolSelect,
}: ChampionshipHeaderProps) {
  const tCommon = useTranslations("common");
  const tCompetitions = useTranslations("competitions");
  const tOrganizations = useTranslations("organizations");
  const {
    categoryLinks,
    genderLinks,
    divisionLinks,
    levelAboveHref,
    levelBelowLinks,
  } = useChampionshipNavigation(championship, siblings, otherLevel);

  const genderLabel = tCommon(`gender.${championship.gender}`);
  const divisionLabel = tCompetitions("divisionWithValue", {
    value: championship.division,
  });

  const facets = [
    {
      label: championship.category,
      ariaLabel: tCompetitions("categoryAriaLabel"),
      links: categoryLinks,
    },
    {
      label: genderLabel,
      ariaLabel: tCompetitions("genderAriaLabel"),
      links: genderLinks,
    },
    {
      label: divisionLabel,
      ariaLabel: tCompetitions("divisionAriaLabel"),
      links: divisionLinks,
    },
  ];

  const isDepartmental = championship.level === CompetitionLevel.DEPARTMENTAL;
  const organizer = isDepartmental
    ? {
        kind: tOrganizations("header.committeeKind"),
        place: championship.departmentName,
        id: championship.committeeId,
        path: "/organizations/committees",
      }
    : {
        kind: tOrganizations("header.leagueKind"),
        place: championship.regionName,
        id: championship.leagueId,
        path: "/organizations/leagues",
      };

  return (
    <Card variant="header" padding="none">
      <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-6">
        <div className="min-w-0">
          {/* Named outright: computed from its content, the name would take in
            each menu's own label too ("Seniors Category · Men Gender …"). */}
          <Text
            variant="h1"
            className="text-xl md:text-2xl"
            aria-label={buildChampionshipHeading(championship, {
              gender: genderLabel,
              division: divisionLabel,
            })}
          >
            {facets.map((facet, index) => (
              <Fragment key={facet.ariaLabel}>
                {index > 0 && " · "}
                {facet.links.length > 1 ? (
                  <LinkMenu
                    label={facet.label}
                    ariaLabel={facet.ariaLabel}
                    items={facet.links}
                  />
                ) : (
                  facet.label
                )}
              </Fragment>
            ))}
          </Text>
          <Text variant="body" className="mt-1 text-text-secondary">
            {organizer.place && organizer.id !== null && (
              <>
                {organizer.kind}
                {" · "}
                <TextLink
                  href={`${organizer.path}/${organizer.id}`}
                  variant="plain"
                >
                  {organizer.place}
                </TextLink>
                {" · "}
              </>
            )}
            {championship.seasonYear}
            {levelAboveHref && (
              <>
                {" · "}
                {/* The arrow and its words stay together on a narrow line. */}
                <span className="whitespace-nowrap">
                  <TextLink href={levelAboveHref}>
                    <ArrowUp
                      aria-hidden
                      className="mr-1 inline size-[1em] align-[-0.125em]"
                    />
                    {tCompetitions("regionalLevel")}
                  </TextLink>
                </span>
              </>
            )}
            {levelBelowLinks.length > 0 && (
              <>
                {" · "}
                {/* Coloured as the link up is: both leave for the other level. */}
                <span className="text-ink-primary">
                  <LinkMenu
                    label={tCompetitions("departmentalLevel")}
                    icon={<ArrowDown aria-hidden className="size-[1em]" />}
                    ariaLabel={tCompetitions("departmentsAriaLabel")}
                    items={levelBelowLinks}
                  />
                </span>
              </>
            )}
          </Text>
        </div>
        {poolSelect && <div className="shrink-0 sm:w-40">{poolSelect}</div>}
      </div>
    </Card>
  );
}
