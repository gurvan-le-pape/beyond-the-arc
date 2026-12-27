# The order V1 is built in

From the bottom up: each step stands on something that already runs, and ends with something to look at on staging. A step starts only when the gate of the one before is passed. A pull request holds one coherent subject that can be checked on its own; closely related changes may share one, never across a gate. They are merged one after the other.

| Step | What | Ends with, on staging | Gate before the next step |
|---|---|---|---|
| 0 | The frame: the old site on its branch `v0`, three empty apps that start, the rule pages, CI | A waiting page that answers, CI green | None |
| 1 | The fourteen tables, and the real leagues, committees and clubs | The schema migrated, every refusal tested | None |
| 2 | The engine's `season` command | A first season: teams, players, championships, calendar | The figures checked against the season rules, shown to the owner |
| 3 | The engine's `match` command, then a match it played read back through HTTP by the smallest piece of the API | Matches played live over a real weekend | The weekend measured: log size and restore time within their marks |
| 4 | The API's match addresses and the live stream | A live match readable, and streamed through Cloudflare | The stream passes its trial, or the page asks every 2 seconds. Then the seventeen designs are reviewed together with the owner, before anything is copied from them |
| 5 | The site's frame and the match page, the model for every other page | The match page complete: before, during and after | The owner looks at it beside its approved picture |
| 6 | The other sixteen pages, one at a time, each with the addresses it needs | Each page beside its approved picture | All seventeen pages pass their journeys, accessibility and weight checks |
| 7 | Launch readiness | Every line of [`launch.md`](./launch.md) ticked with its proof | The owner says go |

Until the switch, production follows the branch `v0`. Nothing merged on `main` reaches it, except, in step 7, V1's own programs, from commits staging has run and that were promoted, which only the owner can open. After the switch production follows the branch `production`, which only the promotion writes.

In step 7, once every planned change is in, `main` is frozen: the same commit and the same images are tested, rehearsed, opened to the public and tagged. Work goes on in branches until launch.

## Documents and skills that come later

The rule pages already name these. Each arrives with the code it describes, and its line then leaves this table.

| What | Arrives in |
|---|---|
| `docs/operations.md` | Started in step 0, completed in step 7 |
| `docs/engine.md` | Step 2, completed in step 3 |
| Skill `add-endpoint` | Step 4, written from the first address |
| `docs/addresses.md` | Step 5, one line per page from then on |
| Skill `add-page` | Step 5, written from the match page |
| `docs/load-tests/` | Step 7 |
