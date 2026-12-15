// apps/frontend/shared/utils/formatRecord.ts

/**
 * A team's or a club's season record, the one way the app writes it: wins,
 * losses and forfeits, joined by en dashes ("12–4–1").
 *
 * @param record - the games won, lost and forfeited
 * @returns the record
 */
export function formatRecord({
  gamesWon,
  gamesLost,
  gamesForfeited,
}: {
  readonly gamesWon: number;
  readonly gamesLost: number;
  readonly gamesForfeited: number;
}): string {
  return `${gamesWon}–${gamesLost}–${gamesForfeited}`;
}
