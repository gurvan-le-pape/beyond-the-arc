# Launch list

V1 opens only when every line below is ticked, each with a link to its proof, and the owner then says go. An agent cannot tick lines 10 and 11.

| # | Condition | What proves it | By | Proof |
|---|---|---|---|---|
| 1 | Every page is built and matches its approved picture | The comparison's last run on every page, and the owner's looks | Agent, the owner looks | |
| 2 | All checks are green on `main`: journeys, accessibility, figures, page weight | The CI run of the launch commit | Machine | |
| 3 | The live stream works through Cloudflare on a real phone, or the page asks every 2 seconds instead, whichever was chosen | The staging trial's report | Agent | |
| 4 | A real weekend was played on staging, log size and restore time within their marks, for its two leagues | The measurement report, measured and scaled figures apart | Agent | |
| 5 | The load test passed on the release candidate, and a national match slot was run once away from production | The reports in `docs/load-tests/` | Agent | |
| 6 | Both backups of the filled production database were restored within their marks | The restore report | Agent | |
| 7 | The switch and the way back were rehearsed and timed, with the access they need: the branch move on the lab, the Cloudflare part on staging. On the way back, the old site was healthy before the route moved | The rehearsal report | Agent | |
| 8 | A person went through the site with a screen reader, on a phone and on a computer | Notes of the pass | A person | |
| 9 | No known high advisory in production dependencies | The `contracts` job's run | Machine | |
| 10 | Alerts reach the owner's phone, one test of each level | The two messages received | Owner | |
| 11 | Recovery codes for Hetzner, Cloudflare and GitHub are saved, and the alerts mailbox is recovered | The owner says so | Owner | |
| 12 | Every token and certificate is dated more than 30 days ahead | The dated list in `docs/operations.md` | Agent | |
| 13 | Every sentence of the About page is true, and its figures and those of How it is built are redone | Each sentence checked against V1's data | Agent, the owner reads | |
| 14 | The documents and V1's decision records are written | The documents' link check green | Agent | |
| 15 | The robots' policy is set | Cloudflare's rules in Terraform | Agent | |
| 16 | The release note for `v1.0.0` is written, and the images already say 1.0.0 | The text, `/api/docs` of the candidate, and the job that compares a tag with `VERSION` refusing a wrong one | Agent, the owner reads | |
| 17 | The logo, tab icon, link preview card and app name are in the site | The site, on staging | Agent, the owner approves the look | |

## The release candidate

Every proof above is given for one commit. If a critical fix replaces it, the checks it can have affected are done again.

| Commit | Web | API | Migration image | Engine | Last migration | Settings that differ from staging | Commit on `production` | Commit on `v0` |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

## Risks accepted

| Risk | What limits it |
|---|---|
| One server: if it fails, the site is down until it is rebuilt | Backups, rebuilding by Terraform and Ansible, the outside heartbeat |
| The 1,000 visitors of the load test are a guess | The measured margin, Cloudflare's cache, robots watched for two weeks |
| CI runs on the owner's computer: when it is off, nothing can be deployed | What runs keeps running, and is restarted by the cluster |
| Nothing reaches V1 while staging is down, not even an urgent fix | Staging can be rebuilt from its document; the release promoted just before can come back |
| One owner and one agent | The documents and the rule pages |
| Staging is smaller than production, with two leagues | The rehearsals and the measured margins |
| The site depends on Cloudflare's free plan | No feature relies on a paid rule |

## Going back

The owner decides, at any time in the two weeks the old site is kept. During the first 24 hours the site is watched closely: a *now* alert that lasts more than 15 minutes, or a journey that fails on production, reaches the owner at once with a recommendation. Nothing goes back by itself, and the public is sent to the old site only once its database, API, pages and engine are healthy and no match is overdue, even if V1 is completely down. The procedure, and how to follow it without an agent, is in `docs/operations.md`.
