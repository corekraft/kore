---
status: active
summary: Drafted 2026-12-16 from the cockpit grilling. Six slices build the Undercurrent cockpit: the snapshot contract and verdict, the ingest route, the idea and activation publisher, the uptime publisher, the deploy proof and the lanes view. The activation source sits behind one interface, and no slice builds a feature flagging system.
last-verified: 2026-12-16
---

# Undercurrent Cockpit Plan

## Purpose

Undercurrent becomes mission control for each registered service. The owner sees, at a glance, the progress of its ideas, the activation of its features and its uptime. The screen shows no ticket count and no text block. The decision is [Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](../../docs/decisions/0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md).

The terms are in [Cockpit](../../docs/domains/cockpit.md). Two issues set the target. The first is [Undercurrent shows idea progress, feature activation state and uptime through continuous updates](https://github.com/corekraft/kore/issues/5700). The second, for the lanes slice, is [feat(undercurrent): show every lane's goal, blockers and open asks in the app as an owner monitor](https://github.com/corekraft/kore/issues/5181).

The owner decided on 2026-12-15 that the agents have full autonomy over the design, the plan, the tickets and the build. The advisor settles each open choice. The owner keeps only money and the holds. The owner holds release 0.71.0, `platform up` on kore-prod and any run on kore-vps. A feature flagging system comes later, and this plan files no ticket for it.

The owner named a function beside a service and a feature. A function has no record today, so it is not a unit yet. The snapshot carries a nullable group field for each feature, and the screen does not show it. A function can become that group later without a rewrite. The advisor made this choice, and the owner did not ask for it.

## Rules For Every Slice

- No GitHub token and no private path reach the browser or the app image.
- A field with no data or old data shows grey. It never shows green or red.
- A fresh bad state wins over missing data. A stale source never hides a fresh outage.
- Activation state comes from one interface. Its first source reads the flag manifest, the environment overlays and the idea records. The later flag system replaces that source, and the screen does not change.
- Each slice ships behind a flag in the existing flag manifest, with no new flag code. The flag stays off until a live run proves the slice.
- A field in the snapshot holds at most 80 characters. No field holds a list of sentences.

## Steps

### Step 0: Research And Decisions, Done First

These items have no writer ticket. A researcher or the advisor finishes each one and records the answer on its ticket. Each ticket that needs an answer waits for it.

- [ ] R1: A researcher reads the app repository and reports three facts. Does a machine write route exist? Does a snapshot table exist? Does sign-in work on nonprod and prod?
- [ ] R2: The advisor decides the credential source for each publisher. The Action in the Kore repository uses a repository secret. The in-cluster uptime publisher needs a secret in its namespace, so the decision checks whether the sealed-secrets flag is on there. If OpenBao is not live, the first run uses local with the sops credential.
- [ ] R3: The advisor decides the uptime route. The publisher runs in the cluster, beside the log reader, and Argo CD delivers it. The agent host gets no kubeconfig. This plan records that decision.

Done when: each item has a comment with its answer and evidence, and no owner step is necessary.

### Step 1: Snapshot Contract And Verdict

- [ ] A JSON schema for the snapshot refuses unknown fields and caps the size. A fixture snapshot of each state comes with it, so the screen needs no backend.
- [ ] A redaction check rejects a token, a key and a private path.
- [ ] A pure function turns a snapshot into the verdict and at most three look-first items.
- [ ] A fresh bad state wins over missing data. The verdict is No data only when nothing fresh is wrong and a source is stale or missing.
- [ ] A test holds this: prod down plus a stale idea source gives Needs attention with the outage first.

Done when: the tests pass, and each later step can build against the fixtures.

### Step 2: The Screen Against A Fixture

These tickets need only Step 1. They start at once and wait for no backend.

- [ ] The summary bar and the card shell with the grey rules.
- [ ] The five glance stages and the state words for each idea.
- [ ] The activation grid with the plain cell words.
- [ ] The uptime chip, the 14-day strip and the deploy-proof chip.

Done when: each part renders from the fixtures, and a fixture with no data shows grey.

### Step 3: Ingest Route

- [ ] One POST route checks the service credential and refuses a post without it.
- [ ] The route checks the snapshot against the schema and stores the latest snapshot.
- [ ] The route applies a rate limit.
- [ ] One GET route returns the latest snapshot to a signed-in browser. It holds no credential.
- [ ] The screen reads the GET route.

Done when: a live run on kore-nonprod shows a posted snapshot on the screen, and a post without the credential fails.

### Step 4: Idea And Activation Publisher

- [ ] A reader turns idea files, labels and outcomes into nine stages.
- [ ] A reader gives the activation cells behind the one activation interface.
- [ ] The since-date of an active cell comes from the commit date in git.
- [ ] A GitHub Action posts the snapshot every 15 minutes and on each push to main.

Done when: a live run on kore-nonprod shows real ideas and flags of the Undercurrent service. A stopped publisher turns the page grey within 30 minutes.

### Step 5: Uptime Publisher In The Cluster

- [ ] A builder turns the canary logs into the uptime field.
- [ ] A publisher image runs the builder and posts the field every minute.
- [ ] The canary-prober chart gets a CronJob for the publisher beside the log reader.
- [ ] Argo CD owns the `kore-canary-prober` release, so Argo CD alone delivers it to nonprod and prod. Today `kore platform up` installs it with values that the kore tool computes.
- [ ] A live run on kore-nonprod shows up for a measured service.
- [ ] The `canary-prober` flag turns on in prod through `harness flag activate`, after the live run records its outcome. A prod live run proves it. This needs no `platform up`.

Done when: the screen shows uptime in nonprod and in prod, and a stopped prober shows unknown with its last record time.

The evidence for the Argo CD route: `platform-argocd-delivery` is on in the nonprod and prod overlays. The catalog marks `owner: argocd` for 15 releases, and `kore-canary-prober` is not one of them. If the handover cannot carry the image and the URL, the fallback is a ticket for `platform up` on prod. The hold on `platform up` blocks that ticket, and the owner decides it.

### Step 6: Deploy Proof

- [ ] A pure join lists deploy times and matches each to the down minutes within two minutes. A deploy with no record around it counts as not measured.
- [ ] The third chip shows N deploys in 14 days and M down minutes near a deploy.

Done when: the chip shows a real count from a live run, and it reads n/a while the prober is off.

The target of [Undercurrent on corekraft.ca Plan](23-undercurrent-on-corekraft.md) is no down minute across 10 platform activations and 10 app releases. It is a target for the later live record. It is not a done-when of this step. The hold on release 0.71.0 slows the release count.

### Step 7: Lanes View

- [ ] A lane record carries a lane name, its goal and its idea links, in redacted structured form.
- [ ] A job on the agent host publishes the lane records. It reads local lane files and needs no kubeconfig.
- [ ] Each card shows the collapsed line Agents now: a pulse on Building and a money mark, with no number.
- [ ] One click opens the lane goal, what the lane works on, what blocks it and the money asks.

Done when: the collapsed line and the opened view show the lanes of a live run with no path and no inbox text.

## How owner-main's Notes Settled

The notes come from the review of the prototype by owner-main. They are not decisions of the owner. The advisor settled each one.

| Note                                     | Settled                                                                                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| No top-level answer                      | A summary bar with one verdict and three look-first items sits above the cards. The cards sort by worst state. Step 1 and Step 2 build it.       |
| Lanes are not on the screen              | Each card has the line Agents now. Step 7 builds the full view, and the factory files its ticket.                                                |
| Down 3 minutes reads as down now         | The chip shows the state now. A separate strip shows history. Step 2 builds it.                                                                  |
| Deploys against down minutes shows n/a   | Step 6 is its own slice with a first ticket.                                                                                                     |
| Plain words                              | Ready, not proven, test failed, Worked, Did not work, Unclear. The glossary maps each to its delivery term.                                      |
| Waiting for owner appears only for money | The chip Needs your money OK shows only for a money ask or an active `hold all`. Any other wait shows as Blocked, because it is a process fault. |

## How The Review Of 2026-12-15 Settled

Owner-main reviewed the first version of this plan. These findings are not decisions of the owner.

| Finding                                      | Settled                                                                                                                         |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| A stale source hides an outage               | A fresh bad state wins over missing data. Step 1 has a test: prod down plus a stale idea source.                                |
| The uptime publisher has no access           | The publisher runs in the cluster beside the log reader, and Argo CD delivers it. The agent host gets no kubeconfig. Step 5.    |
| Prod uptime has no path                      | Argo CD can deliver it once the release is handed over. The flag turns on in prod after a live run. Step 5.                     |
| The steps are too large for one Haiku writer | Step 0 holds the research and decisions. Step 2 builds the screen against fixtures. Steps 3 to 5 each split into small tickets. |
| Wrong attribution                            | The section above now names owner-main, and says the notes are not owner decisions.                                             |
