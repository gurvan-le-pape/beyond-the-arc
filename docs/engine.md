# The engine

`apps/engine` is the only program that writes, in two commands that share only `src/engine/shared`: `season` prepares a season once a year, run by hand, and `match` plays the matches all the time. This page says why it works the way it does. It grows with them: neither writes anything yet.

## Writing

**One transaction, or nothing.** Both commands write through `shared/database.py`. A block of writes is committed whole at its end, or undone whole. A block opened inside another is refused, and so is one that caught an error of PostgreSQL on its way: its end would commit nothing, and the program would believe it had.

**One engine plays at a time.** Two engines on the same match would play it twice. `match` first takes a lock in the database, which PostgreSQL ties to one connection and frees when that connection ends. It then writes on that connection and no other, so an engine that has lost the lock can no longer write. That is also why it has no pool of connections, where a write could leave by one that holds nothing. `match/lock.py` checks the lock again at the start of each transaction, and the import rules (`.importlinter`) refuse that any other module of `match` imports what opens a connection.

## Settings

The numbers of the simulation that can be changed are in `src/engine/shared/settings.py`, each with where it comes from, or the fact that it was chosen here: the share of players who stop each summer, the size of a team, the chance of a forfeit.
