// src/frontend/features/organizations/committees/components/list/committees-overview/CommitteeGroup.tsx
import { useFormatter, useTranslations } from "next-intl";

import type { Committee } from "@/features/organizations/committees/types/Committee";
import { CountBar } from "@/features/organizations/components/CountBar";
import type { MapHighlightRowProps } from "@/features/organizations/hooks/useMapHighlight";
import { distinctOfficialName } from "@/features/organizations/utils/distinctOfficialName";
import { departmentCode } from "@/features/organizations/utils/organiser";
import { Link } from "@/navigation";
import { cn } from "@/shared/utils/cn";
import { formatCommitteeName } from "@/shared/utils/formatOrganizationName";

interface CommitteeGroupProps {
  readonly leagueId: number;
  readonly regionName: string;
  /** The group's committees, already filtered and in department order. */
  readonly committees: Committee[];
  /** The largest club count across every group, so bars compare between them. */
  readonly maxClubs: number;
  readonly highlighted: string | null;
  /** The hover and focus handlers that light up a shape, from `useMapHighlight`. */
  readonly rowProps: (code: string) => MapHighlightRowProps;
}

/**
 * One league's committees: the league as a heading that links to it, then a
 * row per committee with its department number, name and club count.
 *
 * The federation's own capitalised name is shown under the department only
 * where it says something the department name does not ("RHONE ET METROPOLE
 * DE LYON").
 */
export function CommitteeGroup({
  leagueId,
  regionName,
  committees,
  maxClubs,
  highlighted,
  rowProps,
}: CommitteeGroupProps) {
  const t = useTranslations("organizations");
  const format = useFormatter();
  const clubs = committees.reduce((sum, c) => sum + c.clubCount, 0);

  return (
    <section className="break-inside-avoid mb-6 border border-divide rounded-xl overflow-hidden">
      <header className="flex items-baseline justify-between gap-3 px-4 py-2.5 border-b border-divide">
        <h2 className="font-semibold text-text-heading">
          <Link
            href={`/organizations/leagues/${leagueId}`}
            className="hover:text-ink-regional hover:underline"
          >
            {regionName}
          </Link>
        </h2>
        <span className="text-xs text-text-secondary whitespace-nowrap tabular-nums">
          {format.number(clubs)} {t("header.clubs", { count: clubs })}
        </span>
      </header>

      <ul className="divide-y divide-divide">
        {committees.map((committee) => {
          const code = departmentCode(committee);
          const officialName = distinctOfficialName(
            formatCommitteeName(committee.name),
            committee.department.name,
          );
          return (
            <li key={committee.id}>
              <Link
                href={`/organizations/committees/${committee.id}`}
                {...rowProps(code)}
                className={cn(
                  "grid grid-cols-[2rem_minmax(0,1fr)_7rem] items-center gap-3 px-4 py-2 text-sm transition-colors focus-ring-inset",
                  highlighted === code && "bg-tint-departmental",
                )}
              >
                <span className="tabular-nums text-text-secondary">{code}</span>
                <span className="min-w-0">
                  <span className="block truncate font-medium text-text-heading">
                    {committee.department.name}
                  </span>
                  {officialName && (
                    <span className="block truncate text-xs text-text-secondary">
                      {officialName}
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-2">
                  <CountBar
                    value={committee.clubCount}
                    max={maxClubs}
                    tone="departmental"
                    className="flex-1"
                  />
                  <span className="w-8 text-right tabular-nums text-text-body">
                    {format.number(committee.clubCount)}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
