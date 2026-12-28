"""Names for the players: the first name fits the year of birth, as France's own do.

names.json holds what INSEE publishes. For each five birth years from 1985, the 150 first
names most given in France, with how many children received each:
https://www.insee.fr/fr/statistiques/8595130 (file of 2025). INSEE counts Jérémy and Jeremy
apart. They are one name here, with its accents if a tenth of those who have it write them,
and a few corrected by hand. And the 3,000 most common last names of those born from 1971 to
2000, recent enough to hold those of families who came to France in the twentieth century:
https://www.insee.fr/fr/statistiques/3536630. INSEE prints these without accents, put back by
hand on those that usually have one. Left out: six that read as an insult, and two that would
give a player the whole name of a murdered child.
"""

import json
import random
from pathlib import Path

_NAMES = json.loads(Path(__file__).with_name("names.json").read_text(encoding="utf-8"))
_FIRST_NAMES = {
    gender: {int(first_year): names for first_year, names in periods.items()}
    for gender, periods in _NAMES["first_names"].items()
}
_LAST_NAMES = _NAMES["last_names"]


def draw_name(chance: random.Random, gender: str, birth_year: int) -> str:
    """The more a first name was given, the more often it is drawn. Last names are all alike:
    as many Martins as in France would fill the pages of a search."""
    periods = _FIRST_NAMES[gender]
    # A year outside the file takes the nearest period.
    period = max((first for first in periods if first <= birth_year), default=min(periods))
    first_names = periods[period]
    first_name = chance.choices(list(first_names), list(first_names.values()))[0]
    return f"{first_name} {chance.choice(_LAST_NAMES)}"
