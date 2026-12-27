---
status: active
summary: Drafted 2026-12-16 from the cockpit grilling and widened 2026-12-18. Twelve steps build the Undercurrent cockpit, and six more make Undercurrent a platform service that keeps the records of every subject Kore runs, agents included, with a factory band, agent statistics and spend. The activation source sits behind one interface, and no step builds a feature flagging system.
last-verified: 2026-12-18
---

# Undercurrent Cockpit Plan

## Purpose

Undercurrent becomes mission control for each registered service. The owner sees, at a glance, the progress of its ideas, the activation of its features and its uptime. The screen shows no ticket count and no text block. The decision is [Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](../../docs/decisions/0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md).

The terms are in [Cockpit](../../docs/domains/cockpit.md). Two issues set the target. The first is [Undercurrent shows idea progress, feature activation state and uptime through continuous updates](https://github.com/corekraft/kore/issues/5700). The second, for the lanes slice, is [feat(undercurrent): show every lane's goal, blockers and open asks in the app as an owner monitor](https://github.com/corekraft/kore/issues/5181).

The owner decided on 2026-12-15 that the agents have full autonomy over the design, the plan, the tickets and the build. The advisor settles each open choice. The owner keeps only money and the holds. The owner holds release 0.71.0, `platform up` on kore-prod and any run on kore-vps. The owner approved Cloudflare R2 only inside its free allowance. A feature flagging system comes later, and this plan files no ticket for it.

The cockpit is its own first target. The owner decided that it shows the plan of Undercurrent through its build, with the plan as the first thing on the card. The plan reader treats every service the same way, and Undercurrent has no special case.

The owner named a function beside a service and a feature. A function has no record today, so it is not a unit yet. The snapshot carries a nullable group field for each feature, and the screen does not show it. A function can become that group later without a rewrite. The advisor made this choice, and the owner did not ask for it.

## Rules For Every Slice

- No GitHub token and no private path reach the browser or the app image.
- A field with no data or old data shows grey. It never shows green or red.
- A fresh bad state wins over missing data. A stale source never hides a fresh outage.
- Activation state comes from one interface. Its first source reads the flag manifest, the environment overlays and the idea records. The later flag system replaces that source, and the screen does not change.
- Each slice ships behind a flag in the existing flag manifest, with no new flag code. The flag stays off until a live run proves the slice.
- A field in the snapshot holds at most 80 characters, except the title of a lane subject request, which holds at most 120. No field holds a list of sentences.
- Nothing is overwritten. A change is a new record, and the old record stays. The screen shows a change mark for seven days.
- A record is the only proof of something only after a fresh backup and a tested restore. Until then the proof shows unbacked.
- The first data is the own plan of Undercurrent. Every step before the live ingest renders it from a snapshot file.

## Steps

### Step 0: Research And Decisions, Done First

These items have no writer ticket. A researcher or the advisor finishes each one and records the answer on its ticket. Each ticket that needs an answer waits for it.

- [x] [decision(undercurrent): report the write route, the snapshot table and the sign-in state of the app](https://github.com/corekraft/kore/issues/5735)
- [x] [decision(undercurrent): choose the credential source for each snapshot publisher](https://github.com/corekraft/kore/issues/5736)
- [x] [decision(undercurrent): record the uptime route as an in-cluster publisher delivered by Argo CD](https://github.com/corekraft/kore/issues/5737)
- [x] [decision(undercurrent): record the stable key, the alias rules and the record model as an ADR](https://github.com/corekraft/kore/issues/5783)

Done when: each item has a comment with its answer and evidence, and no owner step is necessary. R1 also reports the backup state of the app database.

### Step 1: Snapshot Contract With Plans And Records

- [x] [feat(undercurrent): define the cockpit snapshot schema and its fixtures](https://github.com/corekraft/kore/issues/5738)
- [x] [feat(undercurrent): add the prod down, stale source, missing data and not measured fixtures](https://github.com/corekraft/kore/issues/5813)
- [x] [feat(undercurrent): add the per-item fields to the snapshot schema](https://github.com/corekraft/kore/issues/5808)
- [x] [feat(undercurrent): add the plans block, changes block and record fields to the snapshot schema](https://github.com/corekraft/kore/issues/5820)
- [x] [feat(undercurrent): add the plan fixtures of Undercurrent and of a second service](https://github.com/corekraft/kore/issues/5817)
- [x] [feat(undercurrent): copy the snapshot fixtures into the harness](https://github.com/corekraft/kore/issues/5815)
- [x] [feat(undercurrent): refuse a token, a key or a private path in a snapshot](https://github.com/corekraft/kore/issues/5739)
- [x] [feat(undercurrent): turn a snapshot into a verdict and three look-first items](https://github.com/corekraft/kore/issues/5740)
- [x] [feat(undercurrent): define the activation interface with a fake](https://github.com/corekraft/kore/issues/5741)

Done when: the tests pass, and each later step builds against the fixtures. The schema holds the plans, the five glance stages and the record fields. A test holds this: prod down plus a stale idea source gives Needs attention with the outage first. A second test holds this: a blocked plan step gives Needs attention and shows in the look-first list.

### Step 2: The Plan View, From A File

The plan view is the top of each card. It shows the purpose line, the steps in order with Done, Now, Blocked, Next and Later, and the line Now: X. Next: Y. These tickets need only Step 1. They start at once and wait for no backend.

- [x] [feat(undercurrent): read a plan file into steps with state words](https://github.com/corekraft/kore/issues/5784)
- [x] [feat(kore): add the optional plan field to the service record and load the plan of each service](https://github.com/corekraft/kore/issues/5785)
- [x] [feat(undercurrent): show the card shell with the as-of stamps](https://github.com/corekraft/kore/issues/5742)
- [x] [feat(undercurrent): grey a stale field, a missing field and an old snapshot](https://github.com/corekraft/kore/issues/5814)
- [x] [feat(undercurrent): show the plan view at the top of each card](https://github.com/corekraft/kore/issues/5786)
- [x] [feat(undercurrent): show the summary bar with the verdict](https://github.com/corekraft/kore/issues/5743)
- [x] [feat(undercurrent): render the cockpit from a snapshot file when the ingest route is not live](https://github.com/corekraft/kore/issues/5787)
- [x] [test(undercurrent): read the plan of a second service with no new code](https://github.com/corekraft/kore/issues/5788)
- [x] [test(undercurrent): show the own plan of Undercurrent on the screen from a real snapshot](https://github.com/corekraft/kore/issues/5789)

Done when: the first real screen answers whether all is well, with the summary bar above the plan view. The screen shows the real plan of Undercurrent from a snapshot file made by a hand run. A second plan needs no new code.

### Step 3: Use It

- [ ] [docs(factory): the lane reports with the cockpit and files a screen fault as a ticket](https://github.com/corekraft/kore/issues/5790)

Done when: the lane reports with the cockpit, and each fault on the screen becomes a ticket.

Next: [docs(factory): the lane reports with the cockpit and files a screen fault as a ticket](https://github.com/corekraft/kore/issues/5790). The live proof of the own plan passed on kore-nonprod.

### Step 4: Records And Ingest

- [x] [feat(undercurrent): add the append-only record tables, the latest view and the refusal of update and delete](https://github.com/corekraft/kore/issues/5791)
- [ ] [feat(undercurrent): add the latest view, the append-only trigger and the revoke on the record tables](https://github.com/corekraft/kore/issues/5936)
- [x] [feat(undercurrent): resolve aliases into a subject key and mint a key once](https://github.com/corekraft/kore/issues/5792)
- [x] [feat(undercurrent): refuse an ingest post that has no service credential](https://github.com/corekraft/kore/issues/5748)
- [x] [feat(undercurrent): add the Kotlin redaction check of the BFF](https://github.com/corekraft/kore/issues/5811)
- [x] [feat(undercurrent): add the hand-written Kotlin schema check of the BFF](https://github.com/corekraft/kore/issues/5818)
- [x] [feat(undercurrent): check an ingest post against the schema and hand it to the appender](https://github.com/corekraft/kore/issues/5749)
- [x] [feat(undercurrent): bind the ingest route to the snapshot check and the record appender](https://github.com/corekraft/kore/issues/5938)
- [x] [feat(undercurrent): append records only for subjects that changed](https://github.com/corekraft/kore/issues/5793)
- [x] [feat(undercurrent): rate limit the ingest route](https://github.com/corekraft/kore/issues/5750)
- [x] [feat(undercurrent): add the snapshot read route](https://github.com/corekraft/kore/issues/5751)
- [ ] [feat(undercurrent): add the features to the snapshot read route](https://github.com/corekraft/kore/issues/5825)
- [ ] [feat(undercurrent): add the uptime to the snapshot read route](https://github.com/corekraft/kore/issues/5826)
- [ ] [feat(undercurrent): store and serve the plan of a posted snapshot](https://github.com/corekraft/kore/issues/6032)
- [ ] [feat(undercurrent): make the screen read the snapshot route](https://github.com/corekraft/kore/issues/5752)
- [x] [feat(undercurrent): read the cockpit snapshot again every 60 seconds](https://github.com/corekraft/undercurrent/pull/114)
- [ ] [test(undercurrent): prove the snapshot route on kore-nonprod](https://github.com/corekraft/kore/issues/5753)
- [ ] [test(undercurrent): prove the history survives a restart, a redeploy and a schema change](https://github.com/corekraft/kore/issues/5800)

Done when: a live run on kore-nonprod shows a posted snapshot on the screen. A post without the credential fails. The history survives a restart, a redeploy and a schema change.

### Step 5: Change Marks And History

- [ ] [feat(undercurrent): write a change record when an idea changed](https://github.com/corekraft/kore/issues/5794)
- [ ] [feat(undercurrent): write a change record when an idea drops or an idea replaces it](https://github.com/corekraft/kore/issues/5819)
- [ ] [feat(undercurrent): write a change record when a plan step changed](https://github.com/corekraft/kore/issues/5804)
- [ ] [feat(undercurrent): add the change read route](https://github.com/corekraft/kore/issues/5795)
- [ ] [feat(undercurrent): show the change mark and its detail](https://github.com/corekraft/kore/issues/5805)
- [ ] [feat(undercurrent): keep a dropped or replaced idea findable with its successor](https://github.com/corekraft/kore/issues/5796)

Done when: a changed idea shows a short mark for seven days, with the old and the new text one click away. A dropped or replaced idea stays findable with its successor.

### Step 6: The Other Views And The Publishers

- [ ] [feat(undercurrent): show the five glance stages and the state words for each idea](https://github.com/corekraft/kore/issues/5744)
- [ ] [feat(undercurrent): show the activation grid for each feature and environment](https://github.com/corekraft/kore/issues/5745)
- [x] [feat(undercurrent): read ideas into the five glance stages from the issue labels and pull requests](https://github.com/corekraft/kore/issues/5754)
- [ ] [feat(undercurrent): read the recorded outcome of an idea](https://github.com/corekraft/kore/issues/5776)
- [x] [feat(undercurrent): read activation cells from the flag manifest and the overlays](https://github.com/corekraft/kore/issues/5755)
- [ ] [feat(undercurrent): read ready and not proven from the idea records](https://github.com/corekraft/kore/issues/5777)
- [x] [feat(undercurrent): give each active flag a since-date from the git commit date](https://github.com/corekraft/kore/issues/5756)
- [x] [feat(undercurrent): build the idea and activation publisher program](https://github.com/corekraft/kore/issues/5757)
- [x] [feat(undercurrent): add the plan block to the snapshot builder](https://github.com/corekraft/kore/issues/5809)
- [x] [feat(undercurrent): add the aliases of each idea, step and flag to the snapshot builder](https://github.com/corekraft/kore/issues/5816)
- [x] [feat(undercurrent): add the publisher command with a dry run and a post](https://github.com/corekraft/kore/issues/5778)
- [ ] [feat(undercurrent): run the idea and activation publisher from a GitHub Action](https://github.com/corekraft/kore/issues/5772)
- [ ] [test(undercurrent): prove ideas and activation on the cockpit in kore-nonprod](https://github.com/corekraft/kore/issues/5758)

Done when: a live run on kore-nonprod shows real ideas and flags of the Undercurrent service. A stopped publisher turns the page grey within 30 minutes.

### Step 7: Backup Before Sole Proof

The owner approved Cloudflare R2 only inside its free allowance. The estimate comes before the first upload. If use would pass the allowance, the work stops and the inbox gets a line that starts with MONEY:.

- [ ] [feat(undercurrent): set backup on the Undercurrent database record and show the proof as unbacked](https://github.com/corekraft/kore/issues/5798)
- [ ] [feat(kore): print the Undercurrent database as unprotected in kore platform status](https://github.com/corekraft/kore/issues/5812)
- [ ] [feat(undercurrent): show a proof record as unbacked until a tested restore exists](https://github.com/corekraft/kore/issues/5807)
- [x] [docs(undercurrent): estimate the backup size and operations against the R2 free allowance before the first upload](https://github.com/corekraft/kore/issues/5803)
- [ ] [test(undercurrent): prove a backup of the Undercurrent database restores into a scratch database with equal records](https://github.com/corekraft/kore/issues/5799)

Done when: a restore into a scratch database gives equal row counts and an equal chain digest. Then a record may be the only proof of something.

### Step 8: Availability Now

- [x] [feat(undercurrent): add the availability route that reads pod health from Prometheus](https://github.com/corekraft/kore/issues/5940)
- [x] [feat(undercurrent): show the availability as the big text of the summary, and name only the parts really missing](https://github.com/corekraft/kore/issues/5941)
- [ ] [feat(suborgs): allow the undercurrent namespace to reach the Prometheus in observability on port 80](https://github.com/corekraft/kore/issues/5942)
- [ ] [feat(undercurrent): show the heartbeat of the application as a user sees it](https://github.com/corekraft/kore/issues/5943)

Done when: the big text of the summary shows Up, Down or Cannot tell for the application on nonprod.

### Step 9: Uptime, In The Cluster

This step now holds the uptime history. Availability comes first, in Availability Now, and the history comes later.

- [ ] [feat(undercurrent): classify the uptime state from the canary logs](https://github.com/corekraft/kore/issues/5759)
- [ ] [feat(undercurrent): show the uptime state now and the 14-day strip](https://github.com/corekraft/kore/issues/5746)
- [ ] [feat(undercurrent): add the 14-day strip and the worst day to the uptime field](https://github.com/corekraft/kore/issues/5773)
- [ ] [feat(undercurrent): build the uptime publisher program](https://github.com/corekraft/kore/issues/5760)
- [ ] [feat(undercurrent): add the uptime publisher Dockerfile and its release step](https://github.com/corekraft/kore/issues/5774)
- [ ] [feat(undercurrent): approve the uptime publisher image digest in the image catalog](https://github.com/corekraft/kore/issues/5782)
- [ ] [feat(canary-prober): add the uptime publisher CronJob beside the log reader](https://github.com/corekraft/kore/issues/5761). Replaced by [feat(cockpit): add an outside uptime check to the cockpit-publish workflow](https://github.com/corekraft/kore/issues/6030).
- [ ] [feat(cockpit): add an outside uptime check to the cockpit-publish workflow](https://github.com/corekraft/kore/issues/6030)
- [ ] [feat(kore): hand the kore-canary-prober release to Argo CD](https://github.com/corekraft/kore/issues/5762)
- [ ] [test(undercurrent): prove uptime on the cockpit in kore-nonprod](https://github.com/corekraft/kore/issues/5763)
- [ ] [test(undercurrent): prove uptime on the cockpit in kore-prod through Argo CD alone](https://github.com/corekraft/kore/issues/5764)
- [ ] [feat(flags): turn the canary-prober flag on in prod](https://github.com/corekraft/kore/issues/5765)
- [ ] [feat(undercurrent): keep uptime minutes and day roll-ups as proof records](https://github.com/corekraft/kore/issues/5797)
- [ ] [feat(undercurrent): keep each flag activation moment as a proof record](https://github.com/corekraft/kore/issues/5806)
- [ ] [feat(ci): check the public Undercurrent address daily from a hosted runner](https://github.com/corekraft/kore/issues/5802)

Done when: the screen shows uptime in nonprod and in prod, and a stopped prober shows unknown with its last record time. The daily outside check shows the uptime of the cockpit itself.

The evidence for the Argo CD route: `platform-argocd-delivery` is on in the nonprod and prod overlays. The catalog marks `owner: argocd` for 15 releases, and `kore-canary-prober` is not one of them. If the handover cannot carry the image and the URL, the fallback is a ticket for `platform up` on prod. The hold on `platform up` blocks that ticket, and the owner decides it.

### Step 10: Deploy Proof

- [ ] [feat(canary-prober): give the uptime publisher the deploy times of the measured service](https://github.com/corekraft/kore/issues/5781)
- [ ] [feat(undercurrent): join deploy times to down minutes](https://github.com/corekraft/kore/issues/5766)
- [ ] [feat(undercurrent): show deploys against down minutes](https://github.com/corekraft/kore/issues/5747)
- [ ] [feat(undercurrent): add the deploy proof to the uptime snapshot](https://github.com/corekraft/kore/issues/5767)

Done when: the chip shows a real count from a live run, and it reads n/a while the prober is off.

The target of [Undercurrent on corekraft.ca Plan](23-undercurrent-on-corekraft.md) is no down minute across 10 platform activations and 10 app releases. It is a target for the later live record. It is not a done-when of this step. The hold on release 0.71.0 slows the release count.

### Step 11: Lanes View

- [ ] [feat(undercurrent): define the lane record with idea links](https://github.com/corekraft/kore/issues/5768)
- [ ] [feat(undercurrent): read and redact the lane files into lane records](https://github.com/corekraft/kore/issues/5769)
- [ ] [feat(undercurrent): post lane records from the agent host](https://github.com/corekraft/kore/issues/5775)
- [ ] [feat(undercurrent): show the Agents now line on each card](https://github.com/corekraft/kore/issues/5770)
- [ ] [feat(undercurrent): open the lane view from a card](https://github.com/corekraft/kore/issues/5771)

Done when: the collapsed line and the opened view show the lanes of a live run with no path and no inbox text.

### Step 12: Undercurrent Is A Platform Service

Undercurrent moves into the Kore repository at `apps/undercurrent`, as the flagger did, and into the platform catalog, so that `platform up` installs it in each environment. The prod instance is the single view of the factory. It takes records from nonprod, prod and the agent hosts. The nonprod instance proves only the changes of Undercurrent itself. It runs with more than one replica, a backed-up database with a tested restore (Step 7), and Argo CD self-heal. Every read needs sign-in through the identity service, for a person and for an agent.

Refined 2026-12-27: Undercurrent has no entry in the platform catalog. The words "and into the platform catalog, so that `platform up` installs it in each environment" do not hold. Its Service record, [`infra/services/undercurrent.yaml`](../../infra/services/undercurrent.yaml), delivers it to local, nonprod and prod. The [record refinement](../../docs/decisions/0306-undercurrent-is-a-platform-service-that-keeps-the-records-of-every-subject-kore-runs.md#refinement-2026-12-27-the-service-record-delivers-undercurrent-not-a-catalog-entry) gives the facts.

Tickets come from the lane that takes this mandate, through `/to-spec` and `/to-tickets`.

Done when: the Service record of Undercurrent delivers it on kore-nonprod (refined 2026-12-27: no catalog entry). A killed pod comes back without a person. Undercurrent refuses a read without sign-in.

### Step 13: An Outside Prober Watches Undercurrent

A small prober outside the cluster watches Undercurrent. When Undercurrent is unreachable, the existing alert email says so, with the last verdict and its time. Undercurrent is a subject of itself and shows on its own card.

Done when: a stopped Undercurrent on kore-nonprod sends the alert email within the promised time, and the card of Undercurrent shows its own uptime.

### Step 14: Owners Register Their Subjects

A subject joins Undercurrent when its owner pushes its registration through one registration API. Undercurrent never scans. The first subject kinds are service, agent, lane, feature, idea, plan, step, database, backup and drill. A service registers when its repository registers with Kore: today from its record in `infra/services/`, later from the Kore API, behind one reader. Argo CD pushes the deploy state of each service. A subject that misses its promised report turns grey.

Done when: a new service record on kore-nonprod shows on the screen with no step for Undercurrent, and a stopped publisher turns its subjects grey.

### Step 15: Agents Register And Report Through OpenTelemetry

Each agent registers at spawn with its role, lane, product and work item. Its activity comes as OpenTelemetry through a collector, and Undercurrent derives its agent state: working, waiting, blocked, silent, done or failed. Undercurrent keeps state changes only. Each state change links to its telemetry window, and raw telemetry stays in the telemetry stack.

Done when: a live lane on the agent host shows each agent with its state, and an agent that stops reporting shows silent.

### Step 16: The Factory Band And The Agent Statistics

Above the cards, the factory band shows services, agents, features in flight, backups and drills, Main and spend. Each count opens its filtered view. Below it, the agent statistics show for each lane the activity (tool calls, tokens, turns, sessions), the quality (send-back rate, merged PRs per hour, ready to merge) and the spend. The look-first list ranks a prod outage, a red main, spend past the line, blocked or silent agents, an overdue proof, a nonprod outage and a stale source, in that order, and the order may change after use. The first screen follows the [Undercurrent first screen mockup](https://claude.ai/artifact/NcGmsoMfLQWJ2TkS4U4XGc).

Done when: a live run on kore-nonprod shows the band and the agent statistics from real records.

### Step 17: Spend

The band shows the spend of today and the projection to midnight at the current rate. The detail opens by service, capability and agent: an agent's work item names its capability. The line that turns the verdict to Needs you is a money decision of the owner. Until the owner names it, the projection shows and never raises Needs you.

Done when: a live run shows the spend of today, its projection and the detail down to one agent.

## How The Plan Changed On 2026-12-15

This is the first history of the plan. The cockpit shows it as a change mark when the plan file changes. The owner decided items 2 to 5. Item 1 is a review by owner-main.

| Change                               | What it did to the plan                                                                                                           |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| 1. The owner-main review             | The steps split into small tickets. The uptime publisher moved into the cluster. A fresh bad state outranks missing data.         |
| 2. The cockpit dogfoods itself       | The plan view and the plan reader became Step 2, before uptime and deploy proof. Step 3 uses the cockpit for the lane.            |
| 3. History is persistent             | Steps 4 and 5 hold the append-only records, the stable key, the change marks and the dropped ideas.                               |
| 4. A database record can be proof    | Step 7 holds the backup and the tested restore. Until then each proof shows unbacked.                                             |
| 5. R2 only inside the free allowance | Step 7 holds an estimate ticket before the first upload, an alert near 70 percent, and a MONEY: line if use would pass the limit. |

## How owner-main's Notes Settled

The notes come from the review of the prototype by owner-main. They are not decisions of the owner. The advisor settled each one.

| Note                                     | Settled                                                                                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| No top-level answer                      | A summary bar with one verdict and three look-first items sits above the cards. The cards sort by worst state. Step 6 builds it.                 |
| Lanes are not on the screen              | Each card has the line Agents now. Step 11 builds the full view, and the factory files its ticket.                                               |
| Down 3 minutes reads as down now         | The chip shows the state now. A separate strip shows history. Step 9 builds it.                                                                  |
| Deploys against down minutes shows n/a   | Step 10 is its own step with a first ticket.                                                                                                     |
| Plain words                              | Ready, not proven, test failed, Worked, Did not work, Unclear. The glossary maps each to its delivery term.                                      |
| Waiting for owner appears only for money | The chip Needs your money OK shows only for a money ask or an active `hold all`. Any other wait shows as Blocked, because it is a process fault. |

## How The Plan Changed On 2026-12-18

The owner widened the mandate in a grilling on 2026-12-18. It is the same product. The decision is [Undercurrent is a platform service that keeps the records of every subject Kore runs](../../docs/decisions/0306-undercurrent-is-a-platform-service-that-keeps-the-records-of-every-subject-kore-runs.md).

| Change                                | What it did to the plan                                                                                                          |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 1. Undercurrent is a platform service | Step 12 moves it to `apps/undercurrent` and into the platform catalog, with the prod instance as the single view.                |
| 2. It must not go down                | Step 12 adds replicas and self-heal. Step 13 adds a prober outside the cluster.                                                  |
| 3. Everything Kore runs registers     | Step 14 widens the unit from a registered service to a subject of a closed list of kinds. Owners push; Undercurrent never scans. |
| 4. Agents are subjects                | Step 15 registers each agent at spawn and derives its state from OpenTelemetry. Lane is a kind of its own.                       |
| 5. The factory is glanceable          | Step 16 adds the factory band, the agent statistics and the look-first order.                                                    |
| 6. Spend is visible after the fact    | Step 17 shows the projection and the detail by capability. The line is a money item of the owner.                                |
| 7. Observe only, for now              | No step adds an action. Filing a ticket from a fault stays.                                                                      |

## How The Review Of 2026-12-15 Settled

Owner-main reviewed the first version of this plan. These findings are not decisions of the owner.

| Finding                                      | Settled                                                                                                                      |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| A stale source hides an outage               | A fresh bad state wins over missing data. Step 1 has a test: prod down plus a stale idea source.                             |
| The uptime publisher has no access           | The publisher runs in the cluster beside the log reader, and Argo CD delivers it. The agent host gets no kubeconfig. Step 9. |
| Prod uptime has no path                      | Argo CD can deliver it once the release is handed over. The flag turns on in prod after a live run. Step 9.                  |
| The steps are too large for one Haiku writer | Step 0 holds the research and decisions. Step 2 builds the screen from a file. Each later step splits into small tickets.    |
| Wrong attribution                            | The section above now names owner-main, and says the notes are not owner decisions.                                          |
