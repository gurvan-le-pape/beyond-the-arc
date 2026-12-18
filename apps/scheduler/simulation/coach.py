"""
The coach of one team: who starts, and who comes on and off as the match goes.

The coach starts the best player at each position (by player level) and gives
the rest of the roster target minutes in order of level. Every two to four
minutes they take off whoever is furthest ahead of their target and send on
whoever is furthest behind, keeping five on court.

Every decision is taken when its moment comes, from the minutes played so far:
nothing about a player's minutes is decided before the match reaches it
(ADR 0008). The only thing planned ahead is when the coach will next look at
the bench, as a coach would; the changes are made at the first moment the
match offers after that, so a look due in the last seconds of a quarter is
made in the break.
"""

import random

from records import Player
from simulation.player_picker import player_level

ON_COURT = 5
# Regulation, in seconds. The rotation stops at the final buzzer: the fives on
# court then play every overtime period. Kept beside the simulator's own
# GAME_DURATION by test_coach.
REGULATION_SECONDS = 2400

# Target minutes by rank, for a 12-player roster: the five starters, then the
# bench from best to worst. They add up to 200, five players for 40 minutes;
# another roster size takes the first ranks and is rescaled to that total.
TARGET_MINUTES = (29, 29, 29, 29, 29, 16, 12, 10, 7, 5, 3, 2)

# Seconds between two rounds of substitutions.
ROTATION_INTERVAL = (120, 240)


def _rotation_order(players: list[Player]) -> list[int]:
    """Starters first (the best player at each position), then the bench by level."""
    by_level = sorted((p.id for p in players), key=player_level, reverse=True)
    position = {p.id: p.position for p in players}

    starters: list[int] = []
    covered: set[str] = set()
    for player_id in by_level:
        player_position = position.get(player_id)
        if player_position is not None and player_position not in covered:
            starters.append(player_id)
            covered.add(player_position)
        if len(starters) == ON_COURT:
            break
    # A roster missing a position fills the gap with its best remaining players.
    for player_id in by_level:
        if len(starters) == ON_COURT:
            break
        if player_id not in starters:
            starters.append(player_id)

    return starters + [p for p in by_level if p not in starters]


def _target_seconds(order: list[int]) -> dict[int, float]:
    minutes = [TARGET_MINUTES[min(rank, len(TARGET_MINUTES) - 1)] for rank in range(len(order))]
    scale = ON_COURT * REGULATION_SECONDS / (sum(minutes) * 60)
    return {player_id: m * 60 * scale for player_id, m in zip(order, minutes, strict=True)}


class Coach:
    """One team's rotation, decided as the match clock reaches each change."""

    def __init__(self, players: list[Player]) -> None:
        order = _rotation_order(players)
        self.roster = frozenset(order)
        self._target = _target_seconds(order) if order else {}
        # The five on court; substitutions replace a player in place.
        self.on_court: list[int] = order[:ON_COURT]
        self._bench = order[ON_COURT:]
        self._stints: dict[int, list[tuple[int, int]]] = {pid: [] for pid in order}
        self._stint_start = dict.fromkeys(self.on_court, 0)
        self._played = dict.fromkeys(order, 0.0)
        self._next_look = random.randint(*ROTATION_INTERVAL) if self._bench else REGULATION_SECONDS

    def substitutions_at(self, second: int) -> list[dict]:
        """
        If the coach's next look at the bench is due by `second`, make the
        changes it calls for now, at `second`, and return them as
        `{time, exiting_player, entering_player}`. Nothing is decided for any
        later moment, and nothing after regulation.
        """
        if not self._next_look <= second < REGULATION_SECONDS:
            return []
        made: list[dict] = []
        for _ in range(random.randint(1, 2)):
            change = self._change_at(second)
            if change is None:
                break
            made.append(change)
        self._next_look = second + random.randint(*ROTATION_INTERVAL)
        return made

    def swap(self, exiting: int, entering: int, now: int) -> None:
        """Take `exiting` off and put `entering` on at game second `now`: a change made, or one replayed from the log."""
        started = self._stint_start.pop(exiting)
        self._played[exiting] += now - started
        self._stints[exiting].append((started, now))
        self._stint_start[entering] = now
        self.on_court[self.on_court.index(exiting)] = entering
        self._bench[self._bench.index(entering)] = exiting

    def look_again_after(self, now: int) -> None:
        """Plan the next look at the bench from game second `now`, as after a round of changes."""
        self._next_look = now + random.randint(*ROTATION_INTERVAL) if self._bench else REGULATION_SECONDS

    def _change_at(self, now: int) -> dict | None:
        """Swap the player furthest ahead of their pace for the one furthest behind, if that helps."""
        ahead = self._pace(now)
        exiting = max(self.on_court, key=ahead.__getitem__)
        entering = min(self._bench, key=ahead.__getitem__)
        if ahead[entering] >= 0 or ahead[exiting] <= ahead[entering]:
            return None
        self.swap(exiting, entering, now)
        return {"time": now, "exiting_player": exiting, "entering_player": entering}

    def _pace(self, now: int) -> dict[int, float]:
        """Seconds each player has played beyond their target pace at `now` (negative: behind)."""
        return {
            pid: self._played[pid]
            + (now - self._stint_start[pid] if pid in self._stint_start else 0)
            - self._target[pid] * now / REGULATION_SECONDS
            for pid in self._played
        }

    def playtimes(self, final_buzzer: int) -> dict[int, list[tuple[int, int]]]:
        """Every player's stints, the ones still on court closed at `final_buzzer`."""
        stints = {pid: list(intervals) for pid, intervals in self._stints.items()}
        for pid in self.on_court:
            stints[pid].append((self._stint_start[pid], final_buzzer))
        return stints
