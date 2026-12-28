# The engine

`apps/engine` is the only program that writes, in two commands that share only `src/engine/shared`: `season` prepares a season once a year, run by hand, and `match` plays the matches all the time. This page says why it works the way it does. It grows with them: neither writes anything yet.

## Writing

**One transaction, or nothing.** Both commands write through `shared/database.py`. A block of writes is committed whole at its end, or undone whole. A block opened inside another is refused, and so is one that caught an error of PostgreSQL on its way: its end would commit nothing, and the program would believe it had.

**One engine plays at a time.** Two engines on the same match would play it twice. `match` first takes a lock in the database, which PostgreSQL ties to one connection and frees when that connection ends. It then writes on that connection and no other, so an engine that has lost the lock can no longer write. That is also why it has no pool of connections, where a write could leave by one that holds nothing. `match/lock.py` checks the lock again at the start of each transaction, and the import rules (`.importlinter`) refuse that any other module of `match` imports what opens a connection.

## Ages

A player's category comes from the birth year and the gender, and holds for the whole season: `shared/ages.py`. The age counted is the one reached in the year the season starts.

| Category | Age | Born, for 2025-26 |
| -------- | --- | ----------------- |
| U11 | 9 and 10 | 2015 and 2016 |
| U13 | 11 and 12 | 2013 and 2014 |
| U15 | 13 and 14 | 2011 and 2012 |
| U18 | 15 to 17 | 2008 to 2010 |
| U21, men only | 18 to 20 | 2005 to 2007 |
| Seniors | from 21; women from 18 | 2004 and before, women 2007 and before |

U13, U15 and U18 are a league's own limits for 2025-26, U11 follows from the federation's, U21 and Seniors from U18. Women have no U21: Loire-Atlantique, Vendée and Morbihan, whose entries for 2024-25 were read, had no team of them.

A man of 18 to 20 whose club has no U21 team plays, and is registered, with the seniors. That depends on the club, so it is decided when the teams are made.

Only the youngest age of each category is written, so two can neither overlap nor leave a gap: a player who grows older leaves a category once, for exactly one other.

## Settings

The numbers of the simulation that can be changed are in `src/engine/shared/settings.py`, each with where it comes from, or the fact that it was chosen here: the share of players who stop each summer, the size of a team, the chance of a forfeit.
