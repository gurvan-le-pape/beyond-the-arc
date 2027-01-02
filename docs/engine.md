# The engine

`apps/engine` is the only program that writes, in two commands that share only `src/engine/shared`: `season` prepares a season once a year, run by hand, and `match` plays the matches all the time. This page says why it works the way it does. `match` plays the matches to their result; no stack or cluster gives it a database yet.

## Writing

**One transaction, or nothing.** Both commands write through `shared/database.py`. A block of writes is committed whole at its end, or undone whole. A block opened inside another is refused, and so is one that caught an error of PostgreSQL on its way: its end would commit nothing, and the program would believe it had.

**One engine plays at a time.** Two engines on the same match would play it twice. `match` first takes a lock in the database, which PostgreSQL ties to one connection and frees when that connection ends. It then writes on that connection and no other, so an engine that has lost the lock can no longer write. That is also why it has no pool of connections, where a write could leave by one that holds nothing. `match/lock.py` checks the lock again at the start of each transaction, and the import rules (`.importlinter`) refuse that any other module of `match` imports what opens a connection.

**A lost connection costs a pause, never a double.** `match` drops what it was writing, asks for the lock again every five seconds, and starts from what the database holds. It never repeats a write from memory: when the connection dies during a commit, only the database knows whether that commit passed. Each side of the connection checks that the other is there, so after a network that goes silent the lock is free within 30 s, where PostgreSQL alone would hold it for two hours. Sentry hears of it once an hour at most while the program runs. After 30 s without a connection `/health` answers 503, and the cluster starts the program again. Any other fault ends the program, which the cluster starts again, unless it is [that of one match](#a-match-that-cannot-go-on).

## Starting the matches

Every five seconds `match` reads the database's time and starts what is due (`match/starts.py`), with the first plays and the live row of each in the same transaction.

- **A match starts from one second after its time.** Plays are dated in whole seconds after the start, and none may be dated ahead of its writing.
- **A forfeit is drawn before the start,** with odds that depend on the level of the championship. It is 20-0 against the team that did not come, without a play or a statistic.
- **Up to a minute late, a match is played from its time.** Later than that, from now: nobody has seen those minutes.
- **A match three hours late or more does not start.** It can no longer be played live: it is [of the past](#the-matches-of-the-past).

Without `DATABASE_URL`, `match` says so and starts nothing.

## Writing a match being played

Every five seconds each live match moves forward to the database's time, and one transaction writes all of them (`match/turns.py`):

- **its new plays,** in `live_plays`, numbered from 1, each dated when it happened. The database refuses a play dated ahead of its writing, and a number written twice;
- **its row,** in `live_matches`: the points of each period, the clock, who is on court, and fifteen figures for each player who has come on, counted from the plays (`match/box_score.py`), in the order of [`live-statistics.json`](live-statistics.json);
- **the engine's notes,** in the same row: what nobody is shown and without which the match could not go on the same. Who has the ball, the shot clock, the free throws left to take, the team fouls, the timeouts left, the bench, when the coach looks at it next.

The transaction also sends `matches_written` to whoever listens (`NOTIFY`), which PostgreSQL delivers once it is committed, and never if it is undone. It carries nothing: the API reads the matches somebody watches.

**An engine that stops loses only what it had not written yet,** five seconds of play when its turns keep pace. The next one reads each live match and goes on from the second that was saved, the free throw in hand included. Only what chance had not drawn is drawn anew. The time without an engine is a stoppage: the clock waits, nothing is dated in it, and the match ends later.

**The notes have a version,** apart from the site's (`match/notes.py`). A release reads those of the one before it, so it can go out during matches. `tests/notes` holds matches saved by each version, which are never changed: they must still be played to their end. Changing what the notes hold without a new version fails a test.

**What is saved must be able to be a match.** A value that cannot be, a player who is not of the two teams or who left without the fouls for it, a score its players did not make: the match [cannot go on](#a-match-that-cannot-go-on), and what is saved of it is left as it is. Before notes of an unknown version, the engine stops.

## The final whistle

In the turn that ends a match, `match/result.py` counts it again from its plays, those the database holds, whichever engine wrote them, then those of the turn. The score of each period and the fifteen figures of each player must be those added up during the match. The plays themselves must be those of a match: as many as were written, the clock never going back, each score following from the one before, everyone named on court and for the right side, the last period over and not level. This is also where a player of neither team is refused: in the one row of a finished match, the database does not know who the players are.

If all of it agrees, the same transaction writes the result, [every play in one row](match-plays.md) and a line for each player who came on, and removes the live row and its plays. A reader sees the match live or finished, never both and never neither. If anything disagrees, the match gets no result: one that is not sure is not published. It [is set aside](#a-match-that-cannot-go-on), and its last saved point stays.

## The matches of the past

A match whose time went by three hours ago or more, with no engine to play it, is played whole by the same play, with the same chance of a forfeit. It goes from `scheduled` to over in one transaction, without ever being live, and keeps its date. This is how the matches of a long stop, or those of a season written after it began, get their results.

**The live matches come first.** A turn writes and commits them. Then, while more than a second is left of its five, it plays the past in batches of 20, the oldest first, each in a transaction of its own. An engine cut in the middle of a batch leaves none of it, and the next one reads what is left to play: there is no list to keep. On this project's computer, with 200 matches live, a batch takes 0.2 s and 2,000 late matches less than half a minute, and the live write is as quick as without them. In one transaction with 200 late matches it would take almost two seconds more, and a fault in the past would undo the present. On a full weekend there may be no time left for hours: the past waits.

## A match that cannot go on

One damaged match must not stop the others. `match` sets it aside: its state becomes `no_result`, and its live row and plays stay as last saved, for the day it is played again. Nothing of them is public. The others are written in the same turn. Sentry hears of it, with the number of the match, and again each time a replay fails.

**Only if the fault is shown to be that match's** (`match/faults.py`). A fault of the program or of the database, taken for that of each match, would set aside a whole weekend. So three things are asked:

- **it was met with that match alone in hand:** taking it up, playing it, counting it again. Or else the database refuses what is written of it and accepts the others: when it refuses a turn, `match` finds which by writing halves of it, each undone;
- **another match passes.** One still to come goes through every step, started, saved, taken up again, over, in a transaction that is undone. It is no match of the same teams, whose damage it may share. If it fails too, or if none is left to try, nothing shows whose the fault is;
- **five matches at most are without a result,** in all.

Notes that this release cannot read are never a match's fault: another release saved them.

Otherwise the program ends with nothing of the turn written, Sentry is told, and the cluster starts it again from what was committed. So it does for a forfeit that the database refuses: only the matches played are searched.

**It is never played again on its own,** given a score or called a forfeit. Until somebody has it played again, the next season cannot be made. Once the fault is corrected:

```bash
python -m engine replay 4217
```

The command writes nothing: it asks the engine that is playing, which alone may, and waits for what becomes of the match. The match goes on from its saved point, or from its start if nothing was saved, and then nobody draws again whether a team is missing. Its state changes only with its first new turn: if it fails again, it stays set aside as it was, and the others play on. It is refused for a match that is not set aside, and once a later season exists. Without an engine to hear it, it says so after 30 s. [`operations.md`](./operations.md#playing-a-match-again) says how to run it on a cluster.

## Watching it

`/metrics`, on port 9100, says how the matches stood at the last turn (`match/watch.py`). On a cluster with Prometheus, it is read every 15 s.

| Figure | What it says | What to make of it |
|---|---|---|
| `engine_playing` | 1 while this engine holds the lock | 0: another engine plays, the database cannot be reached, or the engine was given none. The figures below, but for the last, are then absent: a zero would say that all is well |
| `engine_behind_seconds` | the time since the last turn written began, or since the lock was taken before the first | from 0 to a little over 5 when all is well. It is worked out when it is read, so it grows while a turn hangs. Absent with `engine_playing` at 0: watch both |
| `engine_live_matches` | the matches being played | |
| `engine_late_matches`, `engine_oldest_late_match_seconds` | the matches whose time had come at that turn and that it did not start, and how late the oldest is | those [of the past](#the-matches-of-the-past) wait for a turn with time left. How fast their number falls says when they will be over |
| `engine_matches_without_result` | the matches [set aside](#a-match-that-cannot-go-on) | any waits for somebody: five at most, the sixth stops the engine |
| `engine_turn_seconds` | how long each turn took, as a histogram | the longest are seen however rarely it is read. Past five seconds, the next turn is late |

A fault of the program, a match set aside and a database that cannot be reached go to Sentry, if `SENTRY_DSN` names it. Without it the engine plays all the same, and says at its start that no fault is reported.

## The play

`match/game.py` plays one match forward, up to the time it is asked for, and returns the new plays. It knows nothing of the database, and nothing is decided before its moment comes: neither a basket nor a substitution.

- **Two clocks run.** The game's stops at each whistle, for free throws, timeouts and breaks, and after a basket in the last two minutes of the fourth period or an overtime. Everybody's goes on. A match of four periods lasts about an hour and a half.
- **An attack is a few draws:** the ball is brought up, then a shot or a whistle; the shot goes in, misses, is blocked or is fouled; a miss is rebounded. The odds are in `shared/settings.py`, and who does what depends on positions and [levels](#the-first-seasons-players).
- **The better side on court shoots better.** The difference between the average levels of the two fives moves the chance that a shot goes in, by 8 points in a hundred at most, and changes with each substitution. The shots taken stay the same, and so do blocks, fouls and free throws. Between equal sides, levels change nothing. On made-up pools the better team wins 61 matches in 100, and the best of twelve finishes first a little more than one time in three: enough for a season to mean something, and for a surprise every weekend. A test plays 40 such pools, and fails if the better side wins too seldom or too often.
- **Fouls have their consequences.** Every foul of a player counts for the player and for the team. The fifth sends the player off for the rest of the match, and so does a second technical or unsportsmanlike foul, or one of each. A player comes on from the bench at once, before the free throws. From the team's fifth of a period, a foul by the defence away from a shot gives two free throws; the overtimes go on with the fourth period's count. A foul by the attack gives none.
- **Technical and unsportsmanlike fouls** are told apart as the French regional and departmental championships do, at every level. They give one free throw, taken by the best player of the other side on court, and two, taken by the player fouled. The side that had the ball then keeps it, with 14 seconds after an unsportsmanlike foul. Each comes about once in ten matches for a team, a rate chosen here. What sends a player off directly, fouls by the bench and fouls by both sides are left out.
- **Two players always remain.** With an empty bench, the place of a player sent off stays empty, and a team goes on with four, three or two. When only two are left, a foul that would send one off goes to the other; if it would send off either, another play happens instead. The real game ends there, lost by default: no match here is.
- **The shot clock gives 24 seconds,** and 14 to a side that takes back a shot that touched the rim. A blocked shot never touches it here, which is simpler than the real game: whoever takes it back has what was left. With six seconds or less, that side shoots at once, and the shot goes in less often, by 15 points in a hundred. After a whistle it restarts from what stopped the play: 24 for a new attack; what was left, and 14 at least, when the defence fouled; what was left after a technical foul by the side that has the ball.
- **Each match has chance of its own,** handed to it: how many others are played, and in which order, changes nothing in it.
- **The coach** starts the best player at each position, then every two to four minutes sends on whoever is furthest behind the minutes meant for them. A change that is due waits for the game to allow it, and the next one is counted from when it was due.
- **The coach changes players when the ball is dead:** before a period starts, during a timeout, and before an inbound. Never between a shot and its rebound, nor with a free throw still to take. The real game also allows it before the first free throw of a foul and, in the last two minutes, to the side that has just conceded a basket: left out here.
- **Timeouts:** two in the first half, three in the second, of which two at most from 2:00 in the fourth period, and one in each overtime. A team calls one after conceding a basket, when the other has scored five points or more without an answer.

One match says nothing about such numbers, so `tests/season_sample.txt` holds the averages of 300, always the same ones, and a test compares them. A change to the play writes the file again, and its pull request says why each average moved. `tests/engine_acceptance.py`, run by hand, compares 2,000 matches with as many of the play as it was last accepted, kept in `tests/engine_baseline.json`.

## Making a season

```bash
python -m engine season 2026 --dry-run
```

The command reads the clubs, or the season before if there is one, works out the whole new season in memory, writes it in one transaction, reads the rows back, then commits. If anything stops it before, nothing was written.

**It names its year,** the one the season starts in, never "the next one". For a year that is already written it changes nothing and says so. So after an answer that was lost, on a connection cut at the wrong moment, the thing to do is always the same: run it again. Stopped halfway, it writes nothing, and a second run started beside the first is refused.

**Before the commit** it checks what the database cannot refuse by itself (`season/checks.py`): the players of a team, the teams of a pool, every match of a pool there, one match a round and a weekend for each team, the shared places, a second team below the first, the ties of the season before. They are read from the rows, not from memory, so a fault in the writing is seen too.

**Once a first season is written,** `make check-season` reads it back from its database: its teams, players, pools and matches are those the command works out from the same clubs, and the rules the tests check on a made-up first season hold on them. It does not read the results. How to run both on a cluster: [`operations.md`](./operations.md#writing-a-season).

**It follows a closed season only.** Once there is a season, the command makes the year after it and no other, and only if every match of that season is there once, finished or forfeit, with a score that can be. Otherwise it writes nothing and names the matches: missing, one too many, live, late, still to come, or without a result. Its clubs and its levels are those of the season before, so the last two options below are for a first season.

| Option | Effect |
| ------ | ------ |
| `--dry-run` | does all of it, checks included, then undoes it |
| `--committees 22,29` | only the clubs of these departments, by code |
| `--without-national` | no national championships, for committees with fewer than thirty first teams of senior men or of women |

**Then Cloudflare is emptied** for the site's address and nothing else, or visitors would go on reading pages of the season before. It takes `SITE_HOST`, `CLOUDFLARE_ZONE_ID` and `CLOUDFLARE_PURGE_TOKEN`, a token that can do only that. With none of the three set, as on a developer's machine, there is nothing to empty, and the command says so. With only some of them, or if Cloudflare refuses or does not answer, the season stays written, and the command says so and ends in failure. Run it again: it writes nothing, and empties Cloudflare.

On the 3,753 clubs, 466,250 players and 393,834 matches take 12 s to work out and 17 s to write and check, on two processors, within 310 MB of memory. A season made from the one before takes about as long, and 660 MB, also after seven others. The local stack and the journeys start from a season of Brittany's four departments, made by this same command.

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

A man of 18 to 20 whose club has no U21 team plays, and is registered, with the seniors. That depends on the club, so it is decided when [the teams](#the-teams) are made.

Only the youngest age of each category is written, so two can neither overlap nor leave a gap: a player who grows older leaves a category once, for exactly one other.

## The first season's players

Later seasons [continue the one before](#the-summer). The first has nothing to continue, so `season/players.py` gives every club its players.

**As many as real clubs have.** The teams that three committees entered in 2024-25, Loire-Atlantique, Vendée and Morbihan, give the average club, at 11.3 players a team, a figure chosen here: 70 boys and men, 54 girls and women, most of them under 18. The three are larger than most, and stand for the whole country. A club's own size is then drawn around that average, since real clubs are very unequal.

**A position for life.** Within an age group, each new player takes the position the club has fewest of, so that its teams can have all five. It never changes, and is kept with the player.

**A level for life.** From 0.7 to 1.3, worked out from the player's number (`shared/players.py`) and kept nowhere. It follows the player from club to club, and nobody gets better or worse with age.

**A height for the season,** the one of 1 September of its first year. It comes from the category and the position, guards at the short end and centres at the tall one.

**Always the same ones.** The same clubs and season give the same players, so a trial run shows exactly what the real one will write.

**Names of their time.** A first name is drawn among those most given in France around the year of birth, so a girl of ten is rather Jade than Aurélie. First and last names are INSEE's, kept in `season/names.json`: 150 first names for each five birth years, and the 3,000 most common last names of people born from 1971 to 2000, without a few that would hurt. Nobody has the same name as someone else in the club.

## The summer

From the second season, `season/next_season.py` starts from the rows of the season before (`season/last_season.py`) and nothing else. In this order, `season/newcomers.py` for the first three:

1. **Players stop.** Each has a chance of 24%, the same at every age.
2. **The others are a year older,** and some change category. A player keeps the same place among the usual heights of the new one: in the middle at U11, in the middle at U13. Nobody shrinks, and nobody grows from 18.
3. **Others start,** as many as stopped, by department, women and men apart, in the age groups that lost the most players. They go first where one player is enough for a club to keep a team of last season, then where two are, and so on. Those left go by chance, more often to the larger clubs. Each takes the position the club has fewest of.
4. **The clubs make their teams,** [as every season](#the-teams): only somebody without a team at home changes club.
5. **Teams go up and down,** [below](#who-goes-up-and-down), then the matches are drawn up.

A season that is over is only read. The database gives the engine no right to change a season, a team or a registration once written.

## The teams

`season/teams.py` shares the players of each club, by category, women and men apart. Every season goes through the same steps.

1. **Who plays with whom.** The men of 18 to 20 make U21 teams if they are eight or more in the club. Fewer, they play with the seniors.
2. **How many teams.** Teams have 8 to 12 players, and everybody is in one as long as such teams can hold them: 19 players make 11 and 8. Seven or fewer make no team, and 13 to 15 leave one to three out.
3. **Who is in which.** The first team takes the best of each position, two of each or one if it has fewer than ten players, then the best of the others. It keeps a player of each position for the teams after it, unless it would lack the position itself. The next team does the same with those left.
4. **Who changes club.** Those left out look, the best first, for a club of their department whose teams have room, and join the one that is shortest of their position. No club makes a new team for them. A man of 18 to 20 looks for a U21 team first, then for seniors in a club without a U21 team. Nobody joins a club where someone has the same name.
5. **Shirts.** From 4 to 15, drawn at random.

Those who find no club stay registered at their own, without a team or a shirt. In a first season of the 3,753 clubs, that is about 2 players in 100, most of them girls and women, whose clubs have fewer players. One player in eight changes club before that season starts, and the smallest clubs, about 6 in 100, are left without a team.

## The championships

Women and men, and each category, have a ladder of their own: divisions of the region, then of each department, and for the seniors two national ones above. `season/pools.py` cuts teams into divisions and pools, `season/first_draw.py` says who starts the first season where, and `season/championships.py` how many go up and down.

**Pools of 8 to 12 teams.** From 13 to 15, a division that would have to be cut under eight keeps one pool.

**A pyramid.** The first division has one pool, the second two, the others four at most. National 1 is one pool of ten and National 2 two. Fewer than eight clubs cannot fill a division with one team each: all their teams then make a single one, with as many pools as they need.

**A second team stays below the first.** A club has one team in each division, except in the last one of a department, which takes all that are left. Its teams are then in different pools, and meet in one only when the club has more teams than the division has pools. No second team is national.

**A department with fewer than eight teams plays in its region.** Its second teams come too, so the last division of a region can also hold two teams of such a club, under the same rule: all of Corsica's senior women, 14 teams, make one pool.

**Where the first season starts them.** The thirty strongest first teams of senior men, and of women, are national, the ten best of them in National 1: a team is as strong as its players are on average. With fewer than thirty, the command stops, unless it is told to leave that level aside, for a few committees. The others start by a draw, always the same for the same teams. In each department, one team in five of them, rounded up and first teams only, starts in the region, as long as eight stay at home. A region that would have fewer than eight is not made, unless a small department has nowhere else to play: first teams of the other departments then join it, or the whole of the smallest one, with its second teams. The first teams are placed first in the divisions, then the second ones.

**How many go up and down.**

| Between | Places |
| ------- | ------ |
| Two divisions of a region or a department | the larger number of pools of the two, two at most for each pool above |
| The last division of a region and its departments | every departmental champion, three at most for each regional pool |
| National 2 and the regions | four, for the best regional champions |
| National 1 and National 2 | two, one for each pool of National 2 |

The places are shared out equally between the pools. Those that remain go to the best of the teams next in line, one for each pool, compared between pools: these are the shared places of `championships`, and the number of pools they are for.

On the real clubs, 39,804 teams of a first season play in 3,704 pools of 2,334 championships. Two teams of a club share 870 of the pools, 19 of them regional. One team has no championship: Corsica's only U21 team.

Before anything is written, a club in a championship of another league or committee stops the command.

## Who goes up and down

`season/tables.py` reads the final tables, `season/movement.py` places the teams, from the highest division down. A place belongs to the club's team, first or second, not to its players.

**First what the tables say.** In each division, the places down that its championship announces, then as many up from below, from the same stored numbers a visitor reads. A team that cannot go up leaves its place to the next of its pool: a club's team never plays as high as the one before it, except [in a last division](#the-championships), and only a first team can be national. Between pools, the shared places go by the place in the pool, then the share of matches won, then the point difference for each match, and only then by the club's number.

**Then what a division needs to hold.**

| When | What happens |
| ---- | ------------ |
| the club's team before it comes down into the division | the second team goes one lower |
| more than 12 teams for each pool | the last of those that stayed go down |
| fewer than 8 for each pool, or than ten for a national one | the best of those due down stay, then the best of those below go up |
| too few teams below that are allowed up | the division has fewer pools |
| fewer than 8 teams left in a department | all of them play in the last division of the region, which is made if there was none |
| fewer than 8 in the only division of a region | the best of the departments join it, or else the smallest department, whole |
| fewer than 8 in the last division | it is joined with the one above, and the two are cut again. In a region, a second team that would then meet the first goes back to its department |
| more than its pools can hold in the last division | it is cut in two by [the pyramid](#the-championships) |

When divisions are cut again, those who won their place up come first, then those who came down, then the others by their results, and the new teams last. So a champion always goes up. If one did not, with no team of its club in the way, the command would stop.

**Why a team is not where its place said.** Its row says it, in one of eight words:

| `reason` | |
| -------- | --- |
| `not_among_best` | it had one of the shared places to win, and others did better |
| `club_already_above` | the club's team before it is not higher than the division it would enter, or stay in |
| `place_free` | it goes up without having won it, since a place was free |
| `relegation_cancelled` | it was due down, and stays, since a place was free |
| `made_room` | it goes down, since the division had too many teams |
| `first_team_came_down` | it goes down, since the club's team before it came down that far |
| `league_took_over` | its department has too few teams, and plays in the region |
| `own_league_opened` | its department has enough teams again, and leaves the region |

A team that no longer has eight players has no row in the new season, so no word either. Nor has one that no championship can take, when its region cannot find eight: the command counts them.

**The ties are kept with the season they made,** in `seasons.tie_decisions`: the pool, its level teams in the order decided, what separated each from the next, and the teams of each draw. Those kept are the ones where the places say different things, and those lower in a table that decided who took a free place. From the stored matches and `rules_version`, anyone can make the order again, also for a team that is no more.

## The calendar

`season/calendar.py` gives every pool its matches. In each pool every team meets every other twice, once at home and once away.

**Rounds.** A team plays once in each round. The second leg is the first one again, in the same order, at the other's. Home and away alternate as far as such a calendar allows: three in a row at most, two in a pool with an odd number of teams, where one team rests each round.

**Weekends.** The season has 32 weekends from the ISO week 39, whose Saturday is between 25 September and 2 October, and ends 31 weeks later, between 30 April and 8 May. The two whose Saturday is between 24 December and 6 January are off. A pool's rounds are spread over the 30 others, two weeks apart at most, so a pool of 8 ends in April, the larger ones with the season, and one of 15 plays every weekend. A team waits six weeks at most between two matches, winter break and round of rest included. When the rounds do not fall on whole weeks, one championship in two takes the week before and the other the week after.

**Hours.** Each category has its own, in Paris time: U11 on Saturday at 13:30, U13 at 15:30, U15 at 17:30; seniors at 20:30 or on Sunday at 15:30, half the pools each; U18 on Sunday at 10:30 and U21 at 13:30. They are two hours apart at least, so the matches of one category are over when the next ones start.

The first season of the real clubs has 393,834 matches, and a trial of seven seasons went up to 460,782. Up to 4,821 start at once in the first, on the weekends when every U11 pool plays, and 4,953 later: slightly more than the 4,600 the released site's engine was tested with, so the new one must be tested with that many.

## Ranking

A pool's table and the order of its level teams are worked out in one place, `shared/ranking.py`, and only for a pool whose every match is over: a match that is missing, doubled or without a valid result is refused.

**The table shows shared ranks.** A win is 2 points, a loss 1, a forfeit 0. Teams with the same points and the same difference share a rank.

**A tie is ended only when a place decides who goes up or down.** Then, in this order:

1. the wins in the matches between the level teams;
2. the point difference in those matches, where a forfeit counts 20-0, as in the table;
3. the points scored in all the pool's matches;
4. a draw.

The first two are worked out once, over every team of the shared rank. If they separate one team and leave two equal, those two are not compared again as two: the points scored decide. One rule then gives one order, read from the top for who goes up and from the bottom for who goes down.

A team's number decides nothing. It would favour the same clubs every year.

**The draw can be made again by anyone.** Each team gets the SHA-256 of this text, and the lowest comes first:

```text
rules version|season|pool|teams in the draw|team
```

The season is the one just closed, the rules version that of the season being made, and the teams are in order of number, with commas. For version 1, season 2027 and pool 412, the team 9880 has `1|2027|412|9871,9874,9880|9880` and comes first, before 9874 and 9871. If two teams ever had the same result, the command would stop rather than choose.

`fixtures/ranking` holds examples worked out by hand (the draws with `sha256sum`), at least one for each rule above. They are the reference: the engine's tests read them, and so will the API's.

## Settings

The numbers of the simulation that can be changed are in `src/engine/shared/settings.py`, each with where it comes from, or the fact that it was chosen here: the share of players who stop each summer, the size of a team and of a pool, the pyramid, the weekends and hours of play, the shirts, the players of an average club, heights, the chance of a forfeit.
