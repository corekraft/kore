---
status: proposed
scope: platform
summary: Undercurrent shows one card per registered service with idea progress in five glance stages, feature activation per environment and uptime, never ticket counts; a publisher sends redacted snapshots to one narrow BFF route, and stale or missing data shows grey.
date: 2026-12-16
last-verified: 2026-12-16
---

# ADR 0281: Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots

Amended by: [A cockpit subject has one opaque key that the BFF mints once, and its records are append-only](0282-a-cockpit-subject-has-one-opaque-key-that-the-bff-mints-once-and-its-records-are-append-only.md). It replaces the change kind list and settles the points on keys, aliases, records and schema versions that this decision left open. The rest of this decision stays in force.

Refined by: [The harness cockpit check is stricter than the ingest check, and one title or link does not stop a post](0401-the-harness-cockpit-check-is-stricter-than-the-ingest-check-and-one-title-or-link-does-not-stop-a-post.md), [Undercurrent adds a card for each platform service at the deployed commit, and one repository variable names that commit](0449-undercurrent-adds-a-card-for-each-platform-service-at-the-deployed-commit-and-one-repository-variable-names-that-commit.md), [The cockpit publisher takes the state of each plan ticket from GitHub, not from a box that a person ticks](../domains/undercurrent/decisions/0486-the-cockpit-publisher-takes-the-state-of-each-plan-ticket-from-github-not-from-a-box-that-a-person-ticks.md)

## Context

The owner wants Undercurrent to be mission control. It turns the hard information about the progress of a service into a view that a person understands at a glance. The owner's words of 2026-12-15 are newer than [feat(undercurrent): show every lane's goal, blockers and open asks in the app as an owner monitor](https://github.com/corekraft/kore/issues/5181). They win on a conflict: no ticket counts and no walls of text. The target in [Undercurrent shows idea progress, feature activation state and uptime through continuous updates](https://github.com/corekraft/kore/issues/5700) names three views: idea progress, feature activation and uptime.

Five domain experts and one advisor answered the six questions of the grilling from the repository. Their reports are read-only, and no one touched a live system.

Three owner decisions of 2026-12-15 shaped this record.

First, Undercurrent dogfoods itself. It is the way to make sense of a big plan through its build, so its own plan is its first target. Second, the cockpit is persistent. When an idea changes, the change shows as part of Undercurrent. Third, a record in the database of Undercurrent can be proof. This replaces the earlier line that only git and GitHub are the source of truth.

## Decision

- **Top answer.** A summary bar sits above all cards. It has one verdict word: All well, Needs you, Needs attention or No data. It lists three things at most to look at first. Each is a link to its card.
- **The rank.** A test holds the rank. The order is: prod down now, not proven on prod, a money ask, a blocked idea or plan step, and stale or missing data. The cards sort by worst state. A fresh bad state always outranks missing data.
- **The verdict.** A fresh bad state wins over missing data. The verdict is No data only when nothing fresh is wrong and a source is stale or missing. A test holds this: prod down plus a stale idea source gives Needs attention, with the outage first. All well needs every measured field fresh and good. A count of services not measured shows beside the verdict.
- **One screen.** The cockpit has one card for each registered service. A card has three parts: ideas in flight, features by environment, uptime. One click deeper shows the evidence of one mark: proof source, since-date, issue or pull request link, 14 daily uptime bars and exclusion windows. The screen never shows a ticket count, a block of prose, inbox text, a path, a retired flag or an old finished idea.
- **The unit is the service.** It registers by its record in `infra/services/`. The cockpit reads the list through one adapter, so the move to the Kore API changes nothing on the screen. A feature is a service-prefixed app flag. A function is not a unit until a record for it exists.
- **Plan view.** A card starts with the plan of the service. It shows the purpose in one line and the steps in order. Each step has one state word: Done, Now, Blocked, Next or Later.
- **Plan detail.** A line reads Now: the step. Next: the step. No step shows a count of tickets. One click on a step shows its ticket or pull request and its proof.
- **The plan source.** The plan is a file in `infra/plans/` that the harness already reads. The service record gets one optional field, `plan`, that names the file. Undercurrent registers like any other service, and the reader has no test for its name. The next service needs no new code.
- **Step state.** Done means the lane ticked every item of the step. Now is the step that holds the Next line of the plan. Blocked is a step whose open items all wait on an open blocker. Next is the first open step after Now. Later is every other step.
- **Idea progress has five glance stages:** Refine, Approved, Building, Merged, Outcome. The idea reader gives these five stages from the issue labels and the pull requests. The state words: Queued, Building, Merged and not yet proven, Worked, Did not work, Unclear.
- **Blocked plan steps.** A plan step that reads Blocked counts like a blocked idea. It shows in the verdict and in the look-first list, with its cause.
- **Blocked ideas.** A stalled idea reads Blocked, with one cause and its age, in red. The owner decides only money. So the chip Needs your money OK shows only for a recorded money ask or an active `hold all`, with one reason line. Any other wait on the owner shows as Blocked. That wait is a process fault, not an owner decision.
- **Progress rules.** A merge never reads as done. Only a recorded outcome does. The sources are the idea files, the issue labels, the recorded outcome and the records of Undercurrent.
- **Activation cells:** blank, off, ready, active, not proven. Ready means permission exists and the flag is still off, and its tooltip says so.
- **Not proven.** Not proven shows red when the flag is on in prod, and amber elsewhere. The reason line reads test failed or test unclear for an ended window. The glossary maps each screen word to its delivery term.
- **Active cells.** An active cell shows its since-date and, when the flag soaks, its age. No soak threshold shows, because the owner has not decided the soak length. Local does not show by default. The since-date comes from the commit date in git, or from a proof record.
- **Uptime states:** up, down, unknown, not measured. The chip shows the state now, from the newest record.
- **Uptime history.** History shows only in the 14-day strip, with a caption such as worst day: 3 down minutes on Dec 7. A past down minute never makes the chip read down. After a recovery within one hour, the chip reads up, recovered 09:12. There is no degraded state, because the prober has no latency threshold.
- **Not measured today.** The prober flag is off in every overlay, so every service starts as not measured. The proof line "deploys against down minutes" is its own slice of the plan. It joins deploy times to down minutes within two minutes. Until the join exists the line reads n/a, and a deploy with no record around it counts as not measured, never as clean. One prober watches one service, so the other services show not measured.
- **Lanes.** The full lane view is not in the first slices. Its issue is [feat(undercurrent): show every lane's goal, blockers and open asks in the app as an owner monitor](https://github.com/corekraft/kore/issues/5181). Each card has a collapsed line, Agents now, filled from the snapshot: a pulse on Building and any money mark, with no number. The factory files a ticket for the full Lanes view now, and its first step is a lane record that carries an idea link. The mapping: only a money ask to owner-relay shows on the idea, and a live run shows as a pulse on Building.
- **Dropped tiles.** This decision drops the tiles for the frontier, the blockers and the open and closed counts.
- **Freshness.** Each field carries an as-of stamp. The promised age is 15 minutes for idea progress and activation, and 3 minutes for uptime. A field older than twice its promise loses its colour and reads "stale, last HH:MM".
- **Missing data.** A missing field, a missing snapshot and a snapshot that fails the schema read "no data". The whole page turns grey when the snapshot is old, so a dead publisher is visible.
- **No false colour.** No green or red ever shows from absent or stale data. A test holds this rule. Uptime keeps the last known state as text next to the grey.
- **One activation interface.** The owner decided on 2026-12-15 that the agents have full autonomy over this design. The owner also decided that a feature flagging system comes later, and the factory files no ticket to build it. The publisher reads activation state from what exists today: the flag manifest, the environment overlays and the idea records. It reads them behind one interface. The later system replaces that source and changes nothing on the screen.
- **Delivery.** A publisher sends a redacted snapshot to one BFF ingest route. The BFF checks it against a schema that refuses unknown fields. It caps the size and rate limits the route. It then appends records for each subject that changed. A browser reads the latest view of the records.
- **One credential.** One credential comes from platform-secrets. The app and its image hold no GitHub token and no private path. Redaction runs in the publisher and again in the BFF, and a test rejects a token, a key and a path.
- **Where a publisher runs.** Plan, idea progress and activation: a command that the lane runs by hand first, and later a GitHub Action in the Kore repository. Uptime: a publisher that runs in the cluster beside the log reader, delivered by Argo CD. The agent host gets no kubeconfig. Lane records, later: a job on the agent host that reads local lane files.
- **First data.** The first real snapshot is the own plan of Undercurrent, while the lane builds it. It comes before uptime and before the deploy proof. A fixture serves tests and the first render only. Until the ingest route is live, the screen renders a real snapshot file and the card says file in place of live. A file that is older than twice its promised age turns grey.
- **Use it.** When the first real snapshot shows, the lane reports its progress with the cockpit. Anything the owner cannot understand from the screen is a fault of Undercurrent. The lane files it as a ticket with the title prefix `fix(undercurrent): cockpit unclear:`, the labels `product-ship-an-app` and `shape:impl`, and the spec as parent.
- **Identity.** An idea, a plan and a step each get an opaque key. The BFF mints the key once, at first sight, and stores it in a record. Joining by the name of a flag alone is not allowed.
- **Aliases.** Every other handle is an alias of the key. The aliases are the idea file number, the plan file name, the flag name, the ticket number and the title. An observation joins a subject when any alias matches.
- **Rename, split and drop.** A rename, a reorder or a new flag keeps the key. A split keeps the old key, and the new subjects link to it. A drop is a record, and a key is never reused.
- **Records.** The database holds append-only records. A record has a subject key, a kind and a versioned body. It also has the time observed, a link to the source and the version or commit it speaks of.
- **Corrections.** A correction is a new record that names the record it replaces. No code edits or removes a record. The application role has no update or delete right, and a trigger refuses both.
- **Latest view.** The latest view is a view over the records, not a stored overwrite. A snapshot appends a record only for a subject whose content changed.
- **Change records.** The BFF compares each observation with the newest record of its subject and writes a change record. The kinds are step added, removed, moved, split, merged and renamed, goal changed, and idea created, dropped and replaced.
- **Change marks.** The screen shows a short mark, for example changed 2 hours ago, for seven days. One click shows what changed, when, the source text and a link to the source. Nobody writes a separate update.
- **Dropped ideas.** A dropped or replaced idea stays findable and names its successor. The successor comes from a normal record, such as a duplicate or superseded line. With no such record, the mark reads dropped, no successor recorded.
- **Proof records.** A record in the database is proof that an idea changed, a step finished, a flag became active or an app stayed up. It needs no second copy in git or in a comment. One click on a mark shows the record behind it.
- **Uptime records.** Uptime minutes stay as records, and each day also has a roll-up record. This is how the cockpit keeps its uptime records.
- **Backup before sole proof.** These records hold data that git cannot rebuild: the history, the keys, the uptime and the moments of activation. The database claim of Undercurrent keeps its data when the app goes, and it has `backup: false`.
- **Tested restore.** A record is the only proof of something only while the backup rule of the data domain holds. That rule needs a fresh backup and a tested restore into a scratch database. The restore must give equal row counts and an equal chain digest. Until then each proof shows unbacked.
- **Backup steps.** The first step is the non-money part: set `backup: true` and prove the mechanics on the interim target. The off-host bucket is Cloudflare R2.
- **R2 free allowance.** The owner approved R2 only inside the Cloudflare free allowance. The allowance is 10 GB-month of Standard storage, 1 million Class A operations and 10 million Class B operations each month. Infrequent Access is never used. The whole Cloudflare account probably shares the allowance, so the estimate counts every other R2 use. The owner approved no paid amount.
- **R2 estimate.** Before the first upload, the ticket records the expected size and operations, with the retention and the growth. The expiry stays well inside the limit. A continuous WAL archive needs a size check first.
- **R2 alert.** An alert fires near 70 percent of the storage or the operations. The cluster encrypts each backup before it leaves the cluster. The restore test passes before a record is the only proof.
- **R2 limit.** If use would pass the free allowance, the work stops and an inbox line that starts with MONEY: states the cost. The work does not wait for the answer. The first estimate shows no breach at the size of this database.
- **Scope of the records.** The records are Undercurrent's own. This decision changes no evidence that the judge or the harness accepts for a pull request.
- **Limit.** When Undercurrent is down, it cannot show that it is down. A daily check from a hosted runner probes the public address and writes one line. So the uptime proof of the cockpit stays readable outside the app.
- **Prod uptime.** `platform-argocd-delivery` is on in the nonprod and prod overlays. The release `kore-canary-prober` is not yet an Argo CD owned release, so today `kore platform up` installs it. A ticket hands it to Argo CD. After a live run, the flag turns on in prod with no `platform up`. If the handover fails, a fallback ticket needs `platform up`, which the hold blocks.

Refined 2026-12-24 ([feat(undercurrent): set backup on the Undercurrent database record and show the proof as unbacked](https://github.com/corekraft/kore/issues/5798)): the database claim of Undercurrent now declares `backup: true`. This replaces only the "backup: false" part of the bullet "Backup before sole proof" above. The reason of that bullet still holds: the database holds records that git cannot rebuild. Each proof still shows unbacked until a restore drill passes.

## Consequences

- The first machine write path enters the app. It is narrow: one route, one credential, a fixed schema.
- The database holds the first retained data that git cannot rebuild. It needs a backup and a tested restore before a record is the only proof of something. The backup job and its flag are not built, so every proof shows unbacked until then.
- Plans have no step id today. A step takes the ticket number as its alias. A later option is a step id comment in the plan file, which keeps identity in git. The lane monitor issue said the app has no write path, and this decision replaces that sentence. A leaked credential could post a false all-green. So the as-of stamp, the credential rotation and the schema are part of the first ticket, not later work.
- Dropping the function loses a grouping the owner may want. A function can become a grouping field later without a rewrite.
- Until the join of deploys to down minutes exists, the cockpit cannot show the proof that frequent deployment never stopped the app. It shows n/a and claims nothing.
- A degraded uptime state needs a latency threshold the owner has not chosen. The snapshot carries the outcome of each call, and the records hold no call duration, so a latency threshold needs a new measure first.
- Every number here, the promised ages and the stage words, is configuration or wording and is a two-way door. The ingest route and its credential are a security surface and need the care of a one-way door.

## Open questions

- Does the app repository have a machine write route and a table for snapshots? What is the state of its backup? Is OpenBao live on nonprod and prod? If it is not, the first version runs on local with the sops credential, and the card says local.
- The soak length of a flag ([A feature flag retires after it soaks on in every environment it applies to](../domains/evidence-activation/decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md) proposes 14 days).
- Whether the owner wants a function grouping.
