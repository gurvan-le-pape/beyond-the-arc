# The federation's data

The leagues, committees and clubs of Beyond The Arc are real: they come from the public site of the French basketball federation (FFBB). Everything else, seasons, teams, players and matches, is generated. This page says how the real part was fetched, cleaned and placed on the map, and how to do it again.

The programs that fetched and placed them are not on this branch. The links below open them at one commit of the branch `v0`, the released site.

## What it holds

13 leagues, one per region of metropolitan France, 96 committees, one per department, and 3,753 clubs, each with its FFBB code, name, address, town and position. One migration of this branch loads them, `apps/api/prisma/migrations/20261228133535_real_leagues_committees_clubs`. A later one removes two entries that are not to be shown as clubs: their numbers, 3346 and 3498, stay unused. No phone number and no e-mail: those are the federation's to publish. The address is the one the federation prints for the club's post. For nine clubs it names a person: only the postcode and the town are kept. For nine others it gives a flat's number, left out, and for one only a floor, left out too.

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

3,093 clubs sit on their gym's street and 677 at the centre of their town. The other 34 have no address in what the federation publishes, so they have no position and are not on the map. The club's own address never places it: it can be a volunteer's home. So a club can sit far from the town of its address, 61 km for the Pays de Bitche.

## What this branch keeps, and how it writes it

The released site holds 3,804 clubs. Here a club has an address, a town and a position, all required: the 34 without a position and 8 more without an address are left out, as are 7 entries that are no clubs: three All Star Games (`IDF0075023`, `IDF0075029`, `IDF0093043`), "EQUIPE" (`NAQ0033148`), "VALENCIENNOIS" (`HDF0059505`), "CVL" (`CVL0036062`) and "NAQ NORD" (`CVL0036065`). Every committee still has clubs. The rest are numbered from 1 in the order they had. Those numbers are in the site's addresses, so they never change and never pass to another club.

The federation writes most names in capitals, without accents. Each club gets three spellings, made once and stored:

- **Its town**, as the government's address service spells the commune of that postcode, when it is the same name, which it is for most clubs. The others were read by hand where an accent, an article or a "Saint" was lost or the town named wrongly, or keep the federation's town in normal case.
- **Its name**, in normal case, initials in capitals, without what the federation adds in brackets unless it is part of the name. Accents come from the towns and from a list of common words, so a rare name can still lack one.
- **Its short name**, for lists and scores: the name without "basket", "club" and the initials that many clubs share. Two clubs of one department that would end up with the same one keep their initials, as in "Beuvrages USM" and "Beuvrages ASM". Two pairs stay alike, in Nantes and in Montbard, because the federation gives both clubs the same name.

The federation gives no address for the committee of Maine-et-Loire: the one stored is on [the committee's own site](https://maineetloirebasketball.org/contact-1). The south's league has the federation's code, `SUD`, where the released site says `PCA`.

A name to correct is a new migration.

## The SQL of the released site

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
