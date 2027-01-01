"""What happens next in an attack, and to whom. Nothing is remembered here."""

from collections.abc import Mapping, Sequence
from random import Random
from statistics import fmean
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
    TECHNICAL,
    UNSPORTSMANLIKE,
)
from engine.shared.settings import (
    BLOCKED_FROM,
    LARGEST_LEVEL_EFFECT,
    LEVEL_EFFECT,
    NEXT_STATES,
    PLAYS_BETWEEN,
    SHARES,
    SHOTS_ASSISTED,
)


class Involved(NamedTuple):
    player: Player
    other: Player | None = None
    place: Place | None = None


def next_step(
    state: str,
    attackers: Sequence[Player],
    defenders: Sequence[Player],
    chance: Random,
    cost: float = 0,
) -> tuple[str, str | None]:
    """The state that follows, and the kind of play that leads to it, if one does. `cost` is
    taken off the chance that a shot goes in."""
    following = _one_of(NEXT_STATES[state], chance)
    plays = PLAYS_BETWEEN.get((state, following))
    kind = plays and _one_play(plays, chance)
    if kind in _OPPOSITE and _is_turned(kind, _advantage(attackers, defenders) - cost, chance):
        kind = _OPPOSITE[kind]
        following = "possession" if kind in MADE_SHOTS else "rebound"
    return following, kind


def _advantage(attackers: Sequence[Player], defenders: Sequence[Player]) -> float:
    """What the levels of those on court add to the chance that a shot goes in."""
    between = fmean(player.level for player in attackers) - fmean(
        player.level for player in defenders
    )
    return max(-LARGEST_LEVEL_EFFECT, min(LARGEST_LEVEL_EFFECT, LEVEL_EFFECT * between))


def _is_turned(kind: str, advantage: float, chance: Random) -> bool:
    """Whether the advantage makes a basket of this miss, or a miss of this basket.

    Shots of each kind stay as many, and only the part that goes in changes, by the advantage
    exactly. Between equal sides nothing is drawn.
    """
    made = _MADE[kind]
    if kind in MISSED_SHOTS:
        turned = advantage / (1 - made)
    else:
        turned = -advantage / made
    return turned > 0 and chance.random() < turned


def _one_play(plays: Mapping, chance: Random) -> str:
    weights = {name: of[0] if isinstance(of, tuple) else of for name, of in plays.items()}
    drawn = _one_of(weights, chance)
    return _one_play(plays[drawn][1], chance) if isinstance(plays[drawn], tuple) else drawn


def _one_of(weights: Mapping[str, float], chance: Random) -> str:
    return chance.choices(list(weights), list(weights.values()))[0]


def _odds(state: str) -> dict[str, float]:
    """How often each kind of play comes, whatever state follows."""
    weights = NEXT_STATES[state]
    of_all = sum(weights.values())
    return {
        kind: odds * weight / of_all
        for following, weight in weights.items()
        for kind, odds in _odds_among(PLAYS_BETWEEN[state, following]).items()
    }


def _odds_among(plays: Mapping) -> dict[str, float]:
    families = {name: of if isinstance(of, tuple) else (of, None) for name, of in plays.items()}
    of_all = sum(weight for weight, _ in families.values())
    return {
        kind: odds * weight / of_all
        for name, (weight, members) in families.items()
        for kind, odds in (_odds_among(members) if members else {name: 1}).items()
    }


# The same shot, missed or made, and how often it goes in between equal sides.
_OPPOSITE = {made: made.replace("made_", "missed_") for made in MADE_SHOTS}
_OPPOSITE |= {missed: made for made, missed in _OPPOSITE.items()}
_SHOTS = _odds("shot_attempt")
_MADE = {
    kind: _SHOTS[made] / (_SHOTS[made] + _SHOTS[_OPPOSITE[made]])
    for made in MADE_SHOTS
    for kind in (made, _OPPOSITE[made])
}


def pick(players: Sequence[Player], action: str, chance: Random) -> Player:
    """Who does it: some positions more than others, and the best players more, except fouls."""
    shares = SHARES[action]
    weights = [
        shares[player.position] * (1 if action == "foul" else player.level) for player in players
    ]
    return chance.choices(players, weights)[0]


def involved(
    kind: str,
    attackers: Sequence[Player],
    defenders: Sequence[Player],
    foulers: Sequence[Player],
    chance: Random,
) -> Involved:
    """The players of a play, and its place if it is a shot. `foulers` are those who may commit
    it, if it is a foul."""
    if kind in AND_ONES:
        return _shot(kind, attackers, foulers, chance)
    if kind in MADE_SHOTS or kind in MISSED_SHOTS or kind == "blocked_shot":
        return _shot(kind, attackers, defenders, chance)
    if kind in SHOOTING_FOULS:
        return Involved(
            pick(attackers, SHOOTING_FOULS[kind], chance), pick(foulers, "foul", chance)
        )
    if kind == "steal":
        return Involved(pick(defenders, "steal", chance), pick(attackers, "turnover", chance))
    if kind in BALL_LOST:
        return Involved(pick(attackers, "turnover", chance))
    if kind in OFFENSIVE_FOULS:
        return Involved(pick(foulers, "foul", chance), chance.choice(defenders))
    if kind in DEFENSIVE_FOULS or kind == UNSPORTSMANLIKE:
        return Involved(pick(foulers, "foul", chance), chance.choice(attackers))
    if kind == TECHNICAL:
        return Involved(chance.choice(foulers))
    return _without_opponent(kind, attackers, defenders, chance)


def _without_opponent(
    kind: str, attackers: Sequence[Player], defenders: Sequence[Player], chance: Random
) -> Involved:
    match kind:
        case "offensive_rebound":
            return Involved(pick(attackers, "rebound", chance))
        case "defensive_rebound":
            return Involved(pick(defenders, "rebound", chance))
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
