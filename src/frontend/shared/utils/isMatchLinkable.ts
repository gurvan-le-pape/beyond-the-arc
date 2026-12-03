// src/frontend/shared/utils/isMatchLinkable.ts
import { MatchStatus } from "@/shared/constants/match-statuses";

/**
 * The one rule for whether a match links to its page: every status but
 * `failed`. A scheduled or generating match's page shows when it starts, a
 * completed one's its result; a failed match has neither, and no page to show.
 *
 * @param status - the match's status
 * @returns whether to link to `/matches/:id`
 */
export function isMatchLinkable(status: MatchStatus): boolean {
  return status !== MatchStatus.FAILED;
}
