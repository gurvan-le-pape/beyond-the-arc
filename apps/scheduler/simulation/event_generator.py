import math
import random
from collections.abc import Callable

from event_rules import (
    AND_ONES,
    BALL_HANDLER_TURNOVERS,
    DEFENSIVE_FOULS,
    FIELD_GOALS_MADE,
    MADE_SHOTS,
    MISSED_SHOTS,
    OFFENSIVE_FOULS,
    SHOOTING_FOUL_CATEGORY,
)
from records import Event, ShotLocation
from simulation import player_picker
from simulation.tuning import (
    ASSIST_RATE,
    BLOCKED_SHOT_CATEGORY_WEIGHTS,
    THREE_POINT_DEPTH,
)

# FIBA half-court geometry, in metres: x across the court, y from the baseline.
COURT_WIDTH = 15.0
BASELINE_TO_RIM = 1.575
RIM_X = COURT_WIDTH / 2  # 7.5
PAINT_WIDTH = 4.9
PAINT_LEFT = (COURT_WIDTH - PAINT_WIDTH) / 2  # 5.05
PAINT_RIGHT = (COURT_WIDTH + PAINT_WIDTH) / 2  # 9.95
PAINT_HEIGHT = 5.8
THREE_PT_RADIUS = 6.75
THREE_PT_MAX_Y = BASELINE_TO_RIM + THREE_PT_RADIUS  # ~8.325
# Near the baseline the three-point line runs straight, this far in from each
# sideline, up to the height where it meets the arc.
CORNER_LINE_FROM_SIDELINE = 0.9
CORNER_LINE_TOP = BASELINE_TO_RIM + math.sqrt(
    THREE_PT_RADIUS**2 - (RIM_X - CORNER_LINE_FROM_SIDELINE) ** 2
)  # ~2.99

# Draws before a shot location gives up and raises.
SHOT_LOCATION_TRIES = 100


def shot_zone(location: ShotLocation) -> str:
    """
    The category of a shot from `location` ("three", "two_int" or "two_ext"),
    by FIBA's lines as the shot chart's hot-spot zones draw them: below the
    corner lines' top a three is outside the straight lines, above it outside
    the arc. A point on the paint's line is in the paint, and one on the arc
    is a three. Every stored shot is in its category's zone, so this reads a
    shot's category back from where it was taken.
    """
    if location.y < CORNER_LINE_TOP:
        beyond_the_line = (
            location.x < CORNER_LINE_FROM_SIDELINE
            or location.x > COURT_WIDTH - CORNER_LINE_FROM_SIDELINE
        )
    else:
        beyond_the_line = math.hypot(location.x - RIM_X, location.y - BASELINE_TO_RIM) >= THREE_PT_RADIUS
    if beyond_the_line:
        return "three"
    in_paint = PAINT_LEFT <= location.x <= PAINT_RIGHT and location.y <= PAINT_HEIGHT
    return "two_int" if in_paint else "two_ext"


def _in_zone(location: ShotLocation, category: str) -> bool:
    return shot_zone(location) == category

# Builds one event from its type and the two fives on court.
Builder = Callable[[str, list[int], list[int]], Event]


class EventGenerator:
    """Builds one match's events, picking players by their positions (player_id -> position)."""

    def __init__(self, positions: dict[int, str] | None = None) -> None:
        self.positions = positions or {}
        self._builders = self._detail_builders()

    def pick(self, players: list[int], action: str) -> int:
        """The player among `players` who performs `action` — see player_picker."""
        return player_picker.pick(players, action, self.positions)

    def generate_event(
        self,
        event: dict,
        active_home_players: list[int],
        active_away_players: list[int],
        current_possession: str,
    ) -> Event:
        """
        Build the event the state machine drew (`event` is its entry in
        TRANSITION_EVENTS: a `type`, with its `weight`), naming its players, with
        the side in possession attacking. Both fives must be on court; a type
        with no builder raises KeyError.
        """
        event_type = event["type"]
        offensive = active_home_players if current_possession == "home" else active_away_players
        defensive = active_away_players if current_possession == "home" else active_home_players
        return self._builders[event_type](event_type, offensive, defensive)

    def generate_shot_location(self, category: str) -> ShotLocation:
        """
        Generate a (x, y) shot location in meters on a FIBA half-court (15m x 14m),
        inside the zone of a shot category from event_rules ("two_int", "two_ext", "three").

        The location is stored to the centimetre, and rounding can carry a point
        drawn just inside a line onto it or over it, so a point is kept only if
        it is still in its zone once rounded; otherwise another is drawn.
        """
        for _ in range(SHOT_LOCATION_TRIES):
            x, y = self._draw_shot_point(category)
            location = ShotLocation(round(x, 2), round(y, 2))
            if _in_zone(location, category):
                return location
        raise RuntimeError(f"no {category} shot location in {SHOT_LOCATION_TRIES} draws")

    def _draw_shot_point(self, category: str) -> tuple[float, float]:
        """One candidate point for a shot of `category`; two_ext's may fall outside its zone."""
        if category == "two_int":
            return random.uniform(PAINT_LEFT, PAINT_RIGHT), random.uniform(BASELINE_TO_RIM, PAINT_HEIGHT)

        if category == "two_ext":
            # Midrange: a point in the bounding box of the three-point arc,
            # kept by generate_shot_location only if outside the paint and inside the arc.
            return random.uniform(0, COURT_WIDTH), random.uniform(BASELINE_TO_RIM, THREE_PT_MAX_Y)

        if category == "three":
            # Sample angle from 0 to π (left to right, facing the basket from above)
            angle = random.uniform(0, math.pi)
            r = random.uniform(THREE_PT_RADIUS, THREE_PT_RADIUS + THREE_POINT_DEPTH)
            # angle=0 → right sideline, angle=π/2 → top of arc, angle=π → left sideline
            x = RIM_X + r * math.cos(math.pi - angle)
            y = BASELINE_TO_RIM + r * math.sin(angle)
            return max(0.0, min(COURT_WIDTH, x)), max(0.0, y)

        raise ValueError(f"unknown shot category: {category!r}")

    def _detail_builders(self) -> dict[str, Builder]:
        """Event type -> the method that builds its details. The groups are disjoint."""
        groups = [
            (AND_ONES, self._and_one),
            (SHOOTING_FOUL_CATEGORY, self._shooting_foul),
            (["steal"], self._steal),
            (["blocked_shot"], self._blocked_shot),
            (OFFENSIVE_FOULS, self._offensive_foul),
            (DEFENSIVE_FOULS, self._defensive_foul),
            (["technical_foul"], self._technical_foul),
            (["inbound"], self._inbound),
            (["offensive_rebound", "defensive_rebound"], self._rebound),
            (["free_throw_made", "free_throw_missed"], self._free_throw),
            (BALL_HANDLER_TURNOVERS, self._ball_handler_turnover),
            (FIELD_GOALS_MADE, self._made_shot),
            (MISSED_SHOTS, self._missed_shot),
        ]
        return {event_type: build for event_types, build in groups for event_type in event_types}

    def _shot(self, event_type: str, player_roles: dict[str, int], category: str) -> Event:
        """A field-goal attempt: located inside its category's zone, and tagged with it."""
        return Event(
            event_type,
            player_roles,
            shot_location=self.generate_shot_location(category),
            shot_category=category,
        )

    def _and_one(
        self, event_type: str, offensive: list[int], defensive: list[int]
    ) -> Event:
        shooter = self.pick(offensive, MADE_SHOTS[event_type][0])
        fouler = self.pick(defensive, "foul")
        return self._shot(event_type, {"shooter": shooter, "fouler": fouler}, MADE_SHOTS[event_type][0])

    def _shooting_foul(
        self, event_type: str, offensive: list[int], defensive: list[int]
    ) -> Event:
        shooter = self.pick(offensive, SHOOTING_FOUL_CATEGORY[event_type])
        fouler = self.pick(defensive, "foul")
        return Event(event_type, {"shooter": shooter, "fouler": fouler})

    def _steal(
        self, event_type: str, offensive: list[int], defensive: list[int]
    ) -> Event:
        stealer = self.pick(defensive, "steal")
        victim = self.pick(offensive, "turnover")
        return Event(event_type, {"stealer": stealer, "victim": victim})

    def _blocked_shot(
        self, event_type: str, offensive: list[int], defensive: list[int]
    ) -> Event:
        category = random.choices(
            list(BLOCKED_SHOT_CATEGORY_WEIGHTS),
            weights=list(BLOCKED_SHOT_CATEGORY_WEIGHTS.values()),
        )[0]
        shooter = self.pick(offensive, category)
        blocker = self.pick(defensive, "block")
        # The event type alone does not say which category was blocked.
        return self._shot(event_type, {"blocked": shooter, "blocker": blocker}, category)

    def _offensive_foul(
        self, event_type: str, offensive: list[int], defensive: list[int]
    ) -> Event:
        fouler = self.pick(offensive, "foul")
        victim = random.choice(defensive)
        return Event(event_type, {"fouler": fouler, "victim": victim})

    def _defensive_foul(
        self, event_type: str, offensive: list[int], defensive: list[int]
    ) -> Event:
        fouler = self.pick(defensive, "foul")
        victim = random.choice(offensive)
        return Event(event_type, {"fouler": fouler, "victim": victim})

    def _technical_foul(
        self, event_type: str, offensive: list[int], defensive: list[int]
    ) -> Event:
        player = random.choice(offensive + defensive)
        return Event(event_type, {"fouler": player})

    def _inbound(
        self, event_type: str, offensive: list[int], _defensive: list[int]
    ) -> Event:
        player = random.choice(offensive)
        return Event(event_type, {"shooter": player})

    def _rebound(
        self, event_type: str, offensive: list[int], defensive: list[int]
    ) -> Event:
        pool = offensive if event_type == "offensive_rebound" else defensive
        rebounder = self.pick(pool, "rebound")
        return Event(event_type, {"rebounder": rebounder})

    def _free_throw(
        self, event_type: str, offensive: list[int], _defensive: list[int]
    ) -> Event:
        shooter = random.choice(offensive)
        return Event(event_type, {"shooter": shooter})

    def _ball_handler_turnover(
        self, event_type: str, offensive: list[int], _defensive: list[int]
    ) -> Event:
        player = self.pick(offensive, "turnover")
        return Event(event_type, {"shooter": player})

    def _made_shot(
        self, event_type: str, offensive: list[int], _defensive: list[int]
    ) -> Event:
        shooter = self.pick(offensive, MADE_SHOTS[event_type][0])
        roles: dict[str, int] = {"shooter": shooter}

        if random.random() < ASSIST_RATE:
            candidates = [p for p in offensive if p != shooter]
            if candidates:
                assister = self.pick(candidates, "assist")
                roles["assister"] = assister

        return self._shot(event_type, roles, MADE_SHOTS[event_type][0])

    def _missed_shot(
        self, event_type: str, offensive: list[int], _defensive: list[int]
    ) -> Event:
        player = self.pick(offensive, MISSED_SHOTS[event_type])
        return self._shot(event_type, {"shooter": player}, MISSED_SHOTS[event_type])
