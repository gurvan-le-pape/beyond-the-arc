# The plays of a match

While a match is played, `live_plays` holds one row for each play. At the final whistle the engine writes them all in one row of `match_plays`, beside the players' statistics, and removes the live ones. One row for each play would cost about seven times the space, and no page looks for a single play: it reads all those of a match, or a player's shots.

## How to read the row

One list for each field. The first play is the first value of every list, the second play the second, and so on: the lists all have the same length, and their order is the order of the match.

A list never holds a NULL, which Prisma cannot read. What a play does not have is written one way only:

| List                             | Live play            | Finished match           |
| -------------------------------- | -------------------- | ------------------------ |
| `sides`                          | `home`, `away`, NULL | 1, 2, 0                  |
| `player_ids`, `other_player_ids` | the player, or NULL  | the player, or 0         |
| `xs_cm`, `ys_cm`                 | the place, or NULL   | the place, or -1 in both |

A `substitution` names who leaves, then who comes on: nobody, when a player is sent off and the bench is empty.

No player is numbered 0, and a place starts at 0. The other lists always have a value. A live play's two times, when it happened and when it was written, are not kept: the period and the clock are what a page shows.

A finished match has at least one play. A forfeit has no row at all, here or in `player_match_statistics`.

The database refuses an empty list, a missing value, lists of different lengths, half a place, a player without a side and a second player without a first (`apps/api/test/database/finished.spec.ts`). It cannot see the rest, which the engine checks before it writes, by [counting the match again](engine.md#the-final-whistle): the match is over, the plays are in order, and each player named was on court for the right team.
