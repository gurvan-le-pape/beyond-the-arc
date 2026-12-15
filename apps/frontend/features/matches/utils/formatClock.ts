// apps/frontend/features/matches/utils/formatClock.ts

/**
 * Whole seconds as a scoreboard writes them: the game clock, or a player's
 * time on court.
 *
 * @param seconds - whole seconds, 0 or more
 * @returns `m:ss`, the minutes unpadded
 */
export function formatClock(seconds: number): string {
  const rest = (seconds % 60).toString().padStart(2, "0");
  return `${Math.floor(seconds / 60)}:${rest}`;
}
