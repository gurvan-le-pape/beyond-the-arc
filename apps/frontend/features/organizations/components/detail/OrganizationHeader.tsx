// apps/frontend/features/organizations/components/detail/OrganizationHeader.tsx
import type { ReactNode } from "react";

import { StatGroup } from "@/shared/components/blocks/StatGroup";
import { Card } from "@/shared/components/primitives/Card";
import { TextLink } from "@/shared/components/primitives/TextLink";
import { Text } from "@/shared/components/typography/Text";

interface OrganizationHeaderStat {
  readonly value: string;
  readonly label: string;
}

interface OrganizationHeaderProps {
  /** The heading. */
  readonly name: string;
  /**
   * What stands beside the name: an `OrganizationLogo` for a league or a
   * committee, a `ClubMark` for a club, which has no artwork.
   */
  readonly mark: ReactNode;
  /**
   * Secondary line under the heading — what the organisation is, where it
   * is — as parts, joined here with a dot. Empty parts are skipped.
   */
  readonly subtitle?: readonly (string | null)[];
  /**
   * The organisation one level up, ending the subtitle as a link to its page:
   * a club's committee, a committee's league.
   */
  readonly parent?: { readonly href: string; readonly name: string };
  /** A band of figures under the identity, such as its club count. */
  readonly stats?: readonly OrganizationHeaderStat[];
}

/**
 * Card heading for a league, committee or club detail page: its mark, name, an
 * optional subtitle line, and an optional band of figures laid out like the
 * team and player headers'.
 */
export function OrganizationHeader({
  name,
  mark,
  subtitle = [],
  parent,
  stats = [],
}: OrganizationHeaderProps) {
  const parentLink = parent && (
    // A place name breaks at its hyphens; it moves down whole.
    <span className="whitespace-nowrap">
      <TextLink href={parent.href}>{parent.name}</TextLink>
    </span>
  );
  const [firstPart, ...otherParts] = [...subtitle, parentLink].filter(Boolean);

  return (
    <Card variant="header" padding="none" className="overflow-hidden">
      <div className="flex items-center gap-4 p-4 sm:gap-6 sm:p-6">
        {mark}
        <div className="flex-1 min-w-0">
          <Text variant="pageTitle">{name}</Text>
          {firstPart && (
            <Text variant="body" className="mt-1 text-text-secondary">
              {otherParts.reduce(
                (line, part) => (
                  <>
                    {line}
                    {/* The dot is punctuation: hidden from screen readers, with
                    the spaces outside it so the parts are not read as one word. */}{" "}
                    <span aria-hidden="true">·</span> {part}
                  </>
                ),
                firstPart,
              )}
            </Text>
          )}
        </div>
      </div>

      {stats.length > 0 && (
        <div className="border-t border-divide">
          <StatGroup stats={stats} />
        </div>
      )}
    </Card>
  );
}
