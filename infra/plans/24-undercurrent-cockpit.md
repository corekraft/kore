---
status: active
summary: Drafted 2026-12-16 from the cockpit grilling. Six slices build the Undercurrent cockpit: the snapshot contract and verdict, the ingest route, the idea and activation publisher, the uptime publisher, the deploy proof and the lanes view. The activation source sits behind one interface, and no slice builds a feature flagging system.
last-verified: 2026-12-16
---

# Undercurrent Cockpit Plan

## Purpose

Undercurrent becomes mission control for each registered service. The owner sees, at a glance, the progress of its ideas, the activation of its features and its uptime. The screen shows no ticket count and no text block. The decision is [Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](../../docs/decisions/0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md).

The terms are in [Cockpit](../../docs/domains/cockpit.md). Two issues set the target. The first is [Undercurrent shows idea progress, feature activation state and uptime through continuous updates](https://github.com/corekraft/kore/issues/5700). The second, for the lanes slice, is [feat(undercurrent): show every lane's goal, blockers and open asks in the app as an owner monitor](https://github.com/corekraft/kore/issues/5181).

The owner decided on 2026-12-15 that the agents have full autonomy over the design, the plan, the tickets and the build. The advisor settles each open choice. The owner keeps only money and the holds: release 0.71.0, platform up on kore-prod and kore-vps. A feature flagging system comes later, and this plan files no ticket for it.

The owner named a function beside a service and a feature. A function has no record today, so it is not a unit yet. The snapshot carries a nullable group field for each feature, and the screen does not show it. A function can become that group later without a rewrite. The advisor made this choice, and the owner did not ask for it.

## Rules For Every Slice

- No GitHub token and no private path reach the browser or the app image.
- A field with no data or old data shows grey. It never shows green or red.
- Activation state comes from one interface. Its first source reads the flag manifest, the environment overlays and the idea records. The later flag system replaces that source, and the screen does not change.
- Each slice ships behind a flag in the existing flag manifest, with no new flag code. The flag stays off until a live run proves the slice.
- A field in the snapshot holds at most 80 characters. No field holds a list of sentences.

## Steps

### Step 1: Snapshot Contract And Verdict

- [ ] A JSON schema for the snapshot refuses unknown fields and caps the size. It holds, for each service, ideas with nine stages, activation cells, uptime states, call timings and an as-of stamp for each field.
- [ ] A redaction test rejects a token, a key and a private path.
- [ ] A pure function turns a snapshot into the verdict and at most three look-first items. Its tests cover each rank, stale data and missing data. A past down minute never makes the chip read down.
- [ ] The activation interface has one reader for the manifest, the overlays and the idea records, and a fake for tests.

Done when: the tests pass in the app repository and no live run is necessary.

### Step 2: Ingest Route

- [ ] The BFF takes one POST route with one service credential from platform-secrets. It checks the snapshot against the schema, rate limits the route and stores the latest snapshot in its database.
- [ ] A browser route returns the snapshot and holds no credential.
- [ ] Before the build, a researcher reads the app repository. The researcher reports three facts. Does a machine write route exist? Does a snapshot table exist? Does sign-in work on nonprod and prod?
- [ ] The researcher decides the credential source. If OpenBao is not live, the first run uses local with the sops credential and the card says local. No owner step is necessary. If OpenBao is not live, the first run uses local with the sops credential and the card says local.

Done when: a live run on kore-nonprod shows a posted snapshot on the screen, and a post without the credential fails.

### Step 3: Idea And Activation Publisher

- [ ] A GitHub Action in the Kore repository reads the idea files, the issue labels, the outcomes and the activation interface. It redacts and posts a snapshot every 15 minutes and on each push to main.
- [ ] The since-date of an active cell comes from the commit date in git.
- [ ] The screen shows the five glance stages, the state words, the activation cells with their plain words, and the summary bar.

Done when: a live run on kore-nonprod shows real ideas and flags of the Undercurrent service. A stopped publisher turns the page grey within 30 minutes.

### Step 4: Uptime Publisher

- [ ] A pull job on the agent host runs `harness canary report`, builds the uptime field and posts it every minute.
- [ ] The chip shows the state now. The strip shows 14 bars with a caption of the worst day. A service with no prober shows not measured.
- [ ] The `canary-prober` flag turns on in kore-nonprod only. Prod stays off while the owner holds platform up on kore-prod, and prod cards read not measured.

Done when: a live run shows up for a measured service, and a stopped prober shows unknown with its last record time.

### Step 5: Deploy Proof

- [ ] A pure join lists deploy times and matches each to the down minutes within two minutes. A deploy with no record around it counts as not measured.
- [ ] The third chip shows the result in the form: N deploys in 14 days, M down minutes near a deploy.

Done when: the chip shows a real count from a live run, and it reads n/a while the prober is off.

The target of [Undercurrent on corekraft.ca Plan](23-undercurrent-on-corekraft.md) is no down minute across 10 platform activations and 10 app releases. It is a target for the later live record. It is not a done-when of this step, because the owner holds releases.

### Step 6: Lanes View

- [ ] A lane record carries a lane name, its goal and its idea links, in redacted structured form. The agent host publishes it.
- [ ] Each card shows the collapsed line Agents now: a pulse on Building and a money mark, with no number. One click opens the lane goal, what the lane works on, what blocks it and the money asks.

Done when: the collapsed line and the opened view show the lanes of a live run with no path and no inbox text.

## How The Owner Notes Settled

| Note                                     | Settled                                                                                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| No top-level answer                      | A summary bar with one verdict and three look-first items sits above the cards. The cards sort by worst state. Step 1 builds it.                 |
| Lanes are not on the screen              | Each card has the line Agents now. Step 6 builds the full view, and the factory files its ticket.                                                |
| Down 3 minutes reads as down now         | The chip shows the state now. A separate strip shows history. Steps 1 and 4 build it.                                                            |
| Deploys against down minutes shows n/a   | Step 5 is its own slice with a first ticket.                                                                                                     |
| Plain words                              | Ready, not proven, test failed, Worked, Did not work, Unclear. The glossary maps each to its delivery term.                                      |
| Waiting for owner appears only for money | The chip Needs your money OK shows only for a money ask or an active `hold all`. Any other wait shows as Blocked, because it is a process fault. |
