"""What happens next in an attack, and to whom. Nothing is remembered here."""

from collections.abc import Mapping, Sequence
from random import Random
from typing import NamedTuple

from engine.match.coach import Player
from engine.match.court import Place, draw_place
from engine.shared.plays import (
    AND_ONES,
    BALL_LOST,
    DEFENSIVE_FOULS,
    MADE_SHOTS,
    MISSED_SHOTS,
    OFFENSIVE_FOULS,
    SHOOTING_FOULS,
)
from engine.shared.settings import (
    BLOCKED_FROM,
    NEXT_STATES,
    PLAYS_BETWEEN,
    SHARES,
    SHOTS_ASSISTED,
)


class Involved(NamedTuple):
    player: Player
    other: Player | None = None
    place: Place | None = None


def next_step(state: str, chance: Random) -> tuple[str, str | None]:
    """The state that follows, and the kind of play that leads to it, if one does."""
    following = _one_of(NEXT_STATES[state], chance)
    plays = PLAYS_BETWEEN.get((state, following))
    return following, plays and _one_play(plays, chance)


def _one_play(plays: Mapping, chance: Random) -> str:
    weights = {name: of[0] if isinstance(of, tuple) else of for name, of in plays.items()}
    drawn = _one_of(weights, chance)
    return _one_play(plays[drawn][1], chance) if isinstance(plays[drawn], tuple) else drawn


def _one_of(weights: Mapping[str, float], chance: Random) -> str:
    return chance.choices(list(weights), list(weights.values()))[0]


def pick(players: Sequence[Player], action: str, chance: Random) -> Player:
    """Who does it: some positions more than others, and the best players more, except fouls."""
    shares = SHARES[action]
    weights = [
        shares[player.position] * (1 if action == "foul" else player.level) for player in players
    ]
    return chance.choices(players, weights)[0]


def involved(
    kind: str, attackers: Sequence[Player], defenders: Sequence[Player], chance: Random
) -> Involved:
    """The players of a play, and its place if it is a shot."""
    if kind in MADE_SHOTS or kind in MISSED_SHOTS or kind in AND_ONES or kind == "blocked_shot":
        return _shot(kind, attackers, defenders, chance)
    if kind in SHOOTING_FOULS:
        return Involved(
            pick(attackers, SHOOTING_FOULS[kind], chance), pick(defenders, "foul", chance)
        )
    if kind == "steal":
        return Involved(pick(defenders, "steal", chance), pick(attackers, "turnover", chance))
    if kind in BALL_LOST:
        return Involved(pick(attackers, "turnover", chance))
    if kind in OFFENSIVE_FOULS:
        return Involved(pick(attackers, "foul", chance), chance.choice(defenders))
    if kind in DEFENSIVE_FOULS:
        return Involved(pick(defenders, "foul", chance), chance.choice(attackers))
    return _without_opponent(kind, attackers, defenders, chance)


def _without_opponent(
    kind: str, attackers: Sequence[Player], defenders: Sequence[Player], chance: Random
) -> Involved:
    match kind:
        case "offensive_rebound":
            return Involved(pick(attackers, "rebound", chance))
        case "defensive_rebound":
            return Involved(pick(defenders, "rebound", chance))
        case "technical_foul":
            return Involved(chance.choice([*attackers, *defenders]))
        case "inbound":
            return Involved(chance.choice(attackers))
    raise ValueError(f"Nobody is known to make a play of the kind {kind!r}.")


def _shot(
    kind: str, attackers: Sequence[Player], defenders: Sequence[Player], chance: Random
) -> Involved:
    if kind == "blocked_shot":
        zone = _one_of(BLOCKED_FROM, chance)
        shooter, other = pick(attackers, zone, chance), pick(defenders, "block", chance)
    else:
        zone = (MADE_SHOTS | AND_ONES | MISSED_SHOTS)[kind]
        shooter, other = pick(attackers, zone, chance), None
        if kind in AND_ONES:
            other = pick(defenders, "foul", chance)
        elif kind in MADE_SHOTS and chance.random() < SHOTS_ASSISTED:
            other = pick([player for player in attackers if player != shooter], "assist", chance)
    return Involved(shooter, other, draw_place(zone, chance))
