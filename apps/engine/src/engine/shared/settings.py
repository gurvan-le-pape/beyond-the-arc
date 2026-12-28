"""The numbers of the simulation that can be changed, each with where it comes from."""

# The share of players who stop each summer, the same at every age. In 2024-25, 24% of the
# 9,379 players of Morbihan held a first licence. No report read says how many stop: the
# same share is taken, since the number of players stays level.
# https://morbihanbasketball.org/public/3753/upload/files/rapports-d-activites/cd56-rapport-activites-2024-2025-vf.pdf
STOPPING_SHARE = 0.24

# The players of a team. Chosen here, read in no document: a club of 19 then makes two teams,
# where filling the first to 12 would leave seven without one.
SMALLEST_TEAM = 8
LARGEST_TEAM = 12

# The numbers on a club's set of shirts, one for each player of a full team. Chosen here: the
# database takes 0 to 99.
SHIRTS = range(4, 16)

# The teams entered in 2024-25 by the 267 clubs of three committees, Loire-Atlantique, Vendée
# and Morbihan, whose reports print them. For U21, 35 teams of men and none of women, not used:
# the players of 18 to 20 are counted below, and make about half as many teams.
# https://loireatlantiquebasketball.org/public/6182/upload/files/bloc-lien/192/rapport-moral-2024-2025.pdf
# https://basket85.fr/public/4019/upload/files/faq/328/rapport-d-activites-2024-2025.pdf
# https://morbihanbasketball.org/public/3753/upload/files/rapports-d-activites/cd56-rapport-activites-2024-2025-vf.pdf
CLUBS_COUNTED = 267
TEAMS_ENTERED = {
    "male": {"U11": 387, "U13": 323, "U15": 322, "U18": 309, "Seniors": 306},
    "female": {"U11": 323, "U13": 266, "U15": 226, "U18": 228, "Seniors": 235},
}
# The players of 18 to 20 of a club: 206 men and 156 women in the 69 clubs of Morbihan.
AGED_18_TO_20 = {"male": 206 / 69, "female": 156 / 69}
# The part of them who play with the seniors, whose teams above hold them already: every
# woman, and the men whose club has too few for a U21 team. The men's part is chosen here,
# and close to what the first season's clubs then give (about three in four).
WITH_SENIORS = {"male": 0.8, "female": 1}
# The players behind each team entered. Chosen here, near the top of what a team holds.
PLAYERS_PER_TEAM = 11.3


def _players_per_club(gender: str) -> dict[str, float]:
    teams = TEAMS_ENTERED[gender]
    players = {group: entered / CLUBS_COUNTED * PLAYERS_PER_TEAM for group, entered in teams.items()}
    young = AGED_18_TO_20[gender]
    seniors = players.pop("Seniors") - WITH_SENIORS[gender] * young
    return players | {"U21": young, "Seniors": seniors}


# The players of an average club by age group, where "U21" is everybody of 18 to 20.
PLAYERS_PER_CLUB = {gender: _players_per_club(gender) for gender in TEAMS_ENTERED}

# How unequal clubs are: the spread of the logarithm of their size. Chosen here: one
# club in ten is then over 1.75 times the average, and one in ten under 0.4 times.
CLUB_SIZE_SPREAD = 0.57

# The seniors of the first season. Chosen here: 15% fewer at each year of age, 38 at most.
SENIORS_KEPT_BY_YEAR_OF_AGE = 0.85
OLDEST_AT_FIRST = 38

# The usual heights of a category, and where each position stands between them, from 0, the
# shortest, to 1. Chosen here for players of every level, not for professionals: men are 183
# on average, women 173. Nobody grows after 18, so U21 and Seniors are the same.
HEIGHTS_CM = {
    "male": {
        "U11": (130, 150), "U13": (145, 165), "U15": (155, 180), "U18": (165, 195),
        "U21": (165, 200), "Seniors": (165, 200),
    },
    "female": {
        "U11": (125, 145), "U13": (140, 160), "U15": (150, 172), "U18": (158, 182),
        "Seniors": (160, 185),
    },
}
BUILDS = {"PG": 0.2, "SG": 0.35, "SF": 0.5, "PF": 0.68, "C": 0.85}
# Enough for a tall guard or a short centre now and then.
BUILD_SPREAD = 0.12

# The chance that a match is a forfeit, by the level of its championship; either team is as
# likely to be the one missing. Chosen here, measured on no real season.
FORFEIT_ODDS = {"departmental": 0.015, "regional": 0.005, "national": 0.001}
