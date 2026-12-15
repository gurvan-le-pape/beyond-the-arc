// apps/frontend/features/players/components/detail/player-comparison/formatPlayerLabel.ts
import type { Player } from "@/features/players/types/Player";

/**
 * A player as the comparison names them: jersey number, then name.
 *
 * @param player - the player to name
 * @returns `#<number> <name>`, e.g. `#7 Léa Moreau`
 */
export function formatPlayerLabel(player: Player): string {
  return `#${player.number} ${player.name}`;
}
