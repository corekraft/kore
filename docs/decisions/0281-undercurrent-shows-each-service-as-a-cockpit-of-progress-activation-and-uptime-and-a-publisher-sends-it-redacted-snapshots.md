---
status: proposed
scope: platform
summary: Undercurrent shows one card per registered service with idea progress in five glance stages, feature activation per environment and uptime, never ticket counts; a publisher sends redacted snapshots to one narrow BFF route, and stale or missing data shows grey.
date: 2026-12-16
last-verified: 2026-12-16
---

# ADR 0281: Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots

## Context

The owner wants Undercurrent to be mission control. It turns the hard information about the progress of a service into a view that a person understands at a glance. The owner's words of 2026-12-15 are newer than [feat(undercurrent): show every lane's goal, blockers and open asks in the app as an owner monitor](https://github.com/corekraft/kore/issues/5181). They win on a conflict: no ticket counts and no walls of text. The target in [Undercurrent shows idea progress, feature activation state and uptime through continuous updates](https://github.com/corekraft/kore/issues/5700) names three views: idea progress, feature activation and uptime.

Five domain experts and one advisor answered the six questions of the grilling from the repository. Their reports are read-only, and no one touched a live system.

## Decision

- **Top answer.** A summary bar sits above all cards. It has one verdict word: All well, Needs you, Needs attention or No data. It lists three things at most to look at first. Each is a link to its card.
- **The rank.** A test holds the rank. First comes prod down now, then not proven on prod, then a money ask, then a blocked idea, then stale or missing data. The cards sort by worst state. A fresh bad state always outranks missing data.
- **The verdict.** A fresh bad state wins over missing data. The verdict is No data only when nothing fresh is wrong and a source is stale or missing. A test holds this: prod down plus a stale idea source gives Needs attention, with the outage first. All well needs every measured field fresh and good. A count of services not measured shows beside the verdict.
- **One screen.** The cockpit has one card for each registered service. A card has three parts: ideas in flight, features by environment, uptime. One click deeper shows the evidence of one mark: proof source, since-date, issue or pull request link, 14 daily uptime bars and exclusion windows. The screen never shows a ticket count, a block of prose, inbox text, a path, a retired flag or an old finished idea.
- **The unit is the service.** It registers by its record in `infra/services/`. The cockpit reads the list through one adapter, so the move to the Kore API changes nothing on the screen. A feature is a service-prefixed app flag. An idea joins by the name of its flag, and an idea with no flag shows as "no flag yet". A function is not a unit until a record for it exists.
- **Idea progress has five glance stages:** Refine, Approved, Building, Merged, Outcome. The snapshot keeps all nine stages of the delivery loop, so the collapse is a choice of the view. The state words: Queued, Building, Merged and not yet proven, Worked, Did not work, Unclear.
- **Blocked ideas.** A stalled idea reads Blocked, with one cause and its age, in red. The owner decides only money. So the chip Needs your money OK shows only for a recorded money ask or an active `hold all`, with one reason line. Any other wait on the owner shows as Blocked. That wait is a process fault, not an owner decision.
- **Progress rules.** A merge never reads as done. Only a recorded outcome does. The sources are the idea files, the issue labels and the recorded outcome.
- **Activation cells:** blank, off, ready, active, not proven. Ready means permission exists and the flag is still off, and its tooltip says so.
- **Not proven.** Not proven shows red when the flag is on in prod, and amber elsewhere. The reason line reads test failed or test unclear for an ended window. The glossary maps each screen word to its delivery term.
- **Active cells.** An active cell shows its since-date and, when the flag soaks, its age. No soak threshold shows, because the owner has not decided the soak length. Local does not show by default. The since-date comes from the commit date in git for the first version.
- **Uptime states:** up, down, unknown, not measured. The chip shows the state now, from the newest record.
- **Uptime history.** History shows only in the 14-day strip, with a caption such as worst day: 3 down minutes on Dec 7. A past down minute never makes the chip read down. After a recovery within one hour, the chip reads up, recovered 09:12. There is no degraded state, because the prober has no latency threshold.
- **Not measured today.** The prober flag is off in every overlay, so every service starts as not measured. The proof line "deploys against down minutes" is its own slice of the plan. It joins deploy times to down minutes within two minutes. Until the join exists the line reads n/a, and a deploy with no record around it counts as not measured, never as clean. One prober watches one service, so the other services show not measured.
- **Lanes.** The lane view of 5181 is not in the first slices. Each card has a collapsed line, Agents now, filled from the snapshot: a pulse on Building and any money mark, with no number. The factory files a ticket for the full Lanes view now. Its first step is a lane record that carries an idea link. The mapping: only a money ask to owner-relay shows on the idea, and a live run shows as a pulse on Building.
- **Dropped tiles.** This decision drops the tiles for the frontier, the blockers and the open and closed counts.
- **Freshness.** Each field carries an as-of stamp. The promised age is 15 minutes for idea progress and activation, and 3 minutes for uptime. A field older than twice its promise loses its colour and reads "stale, last HH:MM".
- **Missing data.** A missing field, a missing snapshot and a snapshot that fails the schema read "no data". The whole page turns grey when the snapshot is old, so a dead publisher is visible.
- **No false colour.** No green or red ever shows from absent or stale data. A test holds this rule. Uptime keeps the last known state as text next to the grey.
- **One activation interface.** The owner decided on 2026-12-15 that the agents have full autonomy over this design. The owner also decided that a feature flagging system comes later, and the factory files no ticket to build it. The publisher reads activation state from what exists today: the flag manifest, the environment overlays and the idea records. It reads them behind one interface. The later system replaces that source and changes nothing on the screen.
- **Delivery.** A publisher sends a redacted snapshot to one BFF ingest route. The BFF checks it against a schema that refuses unknown fields. It caps the size, rate limits the route and stores the latest snapshot in its own database. A browser only reads it.
- **One credential.** One credential comes from platform-secrets. The app and its image hold no GitHub token and no private path. Redaction runs in the publisher and again in the BFF, and a test rejects a token, a key and a path.
- **Where a publisher runs.** Idea progress and activation: a GitHub Action in the Kore repository. Uptime: a publisher that runs in the cluster beside the log reader, delivered by Argo CD. The agent host gets no kubeconfig. Lane records, later: a job on the agent host that reads local lane files.
- **Prod uptime.** `platform-argocd-delivery` is on in the nonprod and prod overlays. The release `kore-canary-prober` is not yet an Argo CD owned release, so today `kore platform up` installs it. A ticket hands it to Argo CD. After a live run, the flag turns on in prod with no `platform up`. If the handover fails, a fallback ticket needs `platform up`, which the hold blocks.

## Consequences

- The first machine write path enters the app. It is narrow: one route, one credential, a fixed schema. 5181 said the app has no write path, and this decision replaces that sentence. A leaked credential could post a false all-green. So the as-of stamp, the credential rotation and the schema are part of the first ticket, not later work.
- Dropping the function loses a grouping the owner may want. A function can become a grouping field later without a rewrite.
- Until the join of deploys to down minutes exists, the cockpit cannot show the proof that frequent deployment never stopped the app. It shows n/a and claims nothing.
- A degraded uptime state needs a latency threshold the owner has not chosen. The snapshot carries call timings so that adding it is a view change.
- Every number here, the promised ages and the stage words, is configuration or wording and is a two-way door. The ingest route and its credential are a security surface and need the care of a one-way door.

## Open questions

- Whether the app repository has a machine write route and a table for snapshots, and whether OpenBao is live on nonprod and prod. If it is not, the first version runs on local with the sops credential and the card says local.
- The soak length of a flag (ADR 0149 proposes 14 days).
- Whether the owner wants a function grouping.
