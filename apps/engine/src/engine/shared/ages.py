"""The category a player belongs to: by birth year and gender, for a whole season."""

# The youngest age of each category, which ends where the next one starts: no age from 9
# up is in two or in none. The age is the one reached in the year the season starts.
# U13, U15 and U18 are read in a league's rules for 2025-26, U11 follows from the federation's
# minutes, where a child born in 2016 is U10 that season. U21 and Seniors follow from U18.
# https://aurabasketball.com/wp-content/uploads/2025/09/ARA-U13-U15-U18F-2025-2026_VF.pdf
# https://aurabasketball.com/wp-content/uploads/2025/09/ARA-U18M-2025-2026_VF.pdf
# https://api.ffbb.com/assets/dad5c53c-2d59-4f1c-a719-1cfbe8f9e1e6
YOUNGEST = {"U11": 9, "U13": 11, "U15": 13, "U18": 15, "U21": 18, "Seniors": 21}


def category_of(birth_year: int, gender: str, season: int) -> str:
    """The category in the season that starts in the year `season`.

    U21 is for men only: a woman plays with the seniors from 18. So does a man whose club has
    no U21 team, which this function cannot know: that is for the code that makes the teams.
    """
    age = season - birth_year
    if age < YOUNGEST["U11"]:
        raise ValueError(f"No category at {age}: born in {birth_year}, season {season}.")
    category = [name for name, youngest in YOUNGEST.items() if youngest <= age][-1]
    return "Seniors" if category == "U21" and gender == "female" else category
