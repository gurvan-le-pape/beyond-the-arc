# The federation's data

The leagues, committees and clubs of Beyond The Arc are real: they come from the public site of the French basketball federation (FFBB). Everything else, seasons, teams, players and matches, is generated. This page says how the real part was fetched, cleaned and placed on the map, and how to do it again.

The programs that did it are not on this branch. The links below open them at one commit of the branch `v0`, the released site.

## What it holds

13 leagues, one per region of metropolitan France, 96 committees, one per department, and 3,804 clubs, each with its FFBB code, name, address and town. No phone number, no e-mail and nobody's name: those are the federation's to publish.

## How it was fetched

[`scrape.py`](https://github.com/gurvan-le-pape/beyond-the-arc/blob/79e3966b909aacabbd7240719d5c8e35442485ad/scripts/ffbb-import/scrape.py) read the page of every league, committee and club on `competitions.ffbb.com`, about 4,480 pages, at the one request per second their `robots.txt` asks for. The data sits in each page as JSON. Contact details are on those pages and were never collected.

## How it was cleaned

[`build_migration.py`](https://github.com/gurvan-le-pape/beyond-the-arc/blob/79e3966b909aacabbd7240719d5c8e35442485ad/scripts/ffbb-import/build_migration.py) turned it into SQL, 4,368 clubs at first.

- **A club's department** comes from its own postcode, not from its committee's.
- **A committee covers one department.** The few real ones that cover two, such as Aube and Haute-Marne, are stored as two, with the same address.

## What was excluded

The federation lists more than clubs under "clubs". [`excluded_clubs.csv`](https://github.com/gurvan-le-pape/beyond-the-arc/blob/79e3966b909aacabbd7240719d5c8e35442485ad/scripts/ffbb-import/excluded_clubs.csv) names the 564 entries left out, by FFBB code and with the reason: 405 joint teams, 108 entities of the committees themselves, 15 selections or training centres, 14 territories, 14 3x3 or street entries, 8 tournament bracket slots. The list was made by hand. A name is never enough to add to it: many real clubs are called *entente*.

## How clubs were placed

[`gym_positions.py`](https://github.com/gurvan-le-pape/beyond-the-arc/blob/79e3966b909aacabbd7240719d5c8e35442485ad/scripts/ffbb-import/gym_positions.py) looks the postal address of the club's gym up in the French government's address service (BAN). The answer is kept only if it is a street or a house number in the right postcode, scored 0.75 or more, in the club's own town or within 15 km of it. Two short lists in the file are kept by hand: gyms farther away that are known to be right, and Monaco, which the service does not cover.

3,093 clubs sit on their gym's street and 677 at the centre of their town. The other 34 have no address in what the federation publishes, so they have no position and are not on the map. The club's own address is never used: it can be a volunteer's home.

## The SQL it became

| Migration | What it does |
|---|---|
| [`1_seed_static_data`](https://github.com/gurvan-le-pape/beyond-the-arc/blob/79e3966b909aacabbd7240719d5c8e35442485ad/apps/backend/prisma/migrations/1_seed_static_data/migration.sql) | Inserts the leagues, the committees and the 4,368 entries, each at the centre of its town |
| [`20261125120000_club_positions_from_gyms`](https://github.com/gurvan-le-pape/beyond-the-arc/blob/79e3966b909aacabbd7240719d5c8e35442485ad/apps/backend/prisma/migrations/20261125120000_club_positions_from_gyms/migration.sql) | Moves clubs to their gym |
| [`20261125130000_club_positions_by_hand`](https://github.com/gurvan-le-pape/beyond-the-arc/blob/79e3966b909aacabbd7240719d5c8e35442485ad/apps/backend/prisma/migrations/20261125130000_club_positions_by_hand/migration.sql) | Corrects positions checked by hand |
| [`20261125140000_remove_fake_clubs`](https://github.com/gurvan-le-pape/beyond-the-arc/blob/79e3966b909aacabbd7240719d5c8e35442485ad/apps/backend/prisma/migrations/20261125140000_remove_fake_clubs/migration.sql) | Removes the 564 excluded entries |
| [`20261125150000_renumber_clubs`](https://github.com/gurvan-le-pape/beyond-the-arc/blob/79e3966b909aacabbd7240719d5c8e35442485ad/apps/backend/prisma/migrations/20261125150000_renumber_clubs/migration.sql) | Numbers the clubs left from 1 |

The first file alone is not the final data: later migrations moved, removed and renumbered clubs. They were written for the released site's tables. The fourth also empties every generated table, so none of them is ever run by hand on a database that holds something. A club's number can differ between two databases. Its FFBB code does not.

## How to do it again

From a checkout of `v0`, on the maintainer's machine:

```bash
git worktree add ../bta-v0 v0
cd ../bta-v0 && make refresh-static-data    # about 1 h 20: the crawl, then the SQL
git diff                                    # the review
```

It needs `make` and Python 3; [its packages](https://github.com/gurvan-le-pape/beyond-the-arc/blob/79e3966b909aacabbd7240719d5c8e35442485ad/scripts/ffbb-import/requirements.txt) are pinned. An interrupted crawl resumes where it stopped, and a finished one starts again from nothing. The result is the first migration of the table above, written again. A database that has applied it ignores the new version, so a refresh of existing data needs a migration of its own.

## What was never tracked

The pages as they were read, and the address service's answers, are not in the repository: [the folder is ignored](https://github.com/gurvan-le-pape/beyond-the-arc/blob/79e3966b909aacabbd7240719d5c8e35442485ad/scripts/ffbb-import/.gitignore). The SQL is what remains of the crawl, which was run in July 2026. Run again, it reads the federation's site as it is that day, and the result differs by whatever changed there since. Overseas leagues were never read.
