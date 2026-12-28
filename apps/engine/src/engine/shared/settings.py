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

# The chance that a match is a forfeit, by the level of its championship; either team is as
# likely to be the one missing. Chosen here, measured on no real season.
FORFEIT_ODDS = {"departmental": 0.015, "regional": 0.005, "national": 0.001}
