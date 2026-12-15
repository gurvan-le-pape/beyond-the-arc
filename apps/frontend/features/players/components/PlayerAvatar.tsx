// apps/frontend/features/players/components/PlayerAvatar.tsx
function getInitials(name: string): string {
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

interface PlayerAvatarProps {
  readonly name: string;
  readonly number?: number;
}

/**
 * The player page's avatar: an initials circle with the jersey number badge.
 *
 * @example
 * <PlayerAvatar name="Marcus Bell" number={5} />
 */
export function PlayerAvatar({ name, number }: PlayerAvatarProps) {
  return (
    <div className="relative">
      <div className="w-20 h-20 rounded-full bg-tint-primary flex items-center justify-center">
        <span className="text-xl font-semibold text-ink-primary select-none">
          {getInitials(name)}
        </span>
      </div>
      {number !== undefined && (
        <span className="absolute -bottom-1 -right-1 bg-surface-raised border border-divide rounded-lg px-2 py-0.5 text-xs font-semibold text-text-secondary">
          #{number}
        </span>
      )}
    </div>
  );
}
