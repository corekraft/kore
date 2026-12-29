---
status: done
summary: Drafted 2026-12-09. One work graph supersedes the Capability Tiers Plan and the Undercurrent Plan. The tier:0 label marks the spine that puts Undercurrent on undercurrent.platform.corekraft.ca on kore-vps with the canary on, while the other tiers change the platform and the host beside it. Live runs happen only on kore-vps; the activation is the proof, the revert is the rollback and a failed change recovers in at most 5 minutes, and the owner decides only money.
last-verified: 2026-12-17
---

# Undercurrent on corekraft.ca Plan

> **Closed on 2026-12-17 by owner decision.** The horizon tiers of
> `docs/vision.md` in corekraft/kore-vision replace this plan. The live point
> moved from kore-vps to kore-nonprod and kore-prod on 2026-12-12. The text
> below stays as the record of the plan; the tier rules in it no longer apply.

## Purpose

On 2026-12-09 two leads worked the backlog. The lead of the
[Capability Tiers Plan](19-capability-tiers.md) worked the tiers. The lead of
the [Undercurrent Plan](21-undercurrent.md) worked Undercurrent. They shared one host and one
live slot, and each filed tickets that the other did not rank. Of 538 open
issues, 137 had no tier.

The owner bought `corekraft.ca` on 2026-12-08. This plan proves that kore is
durable. A team can change its app, and the factory can change the platform
and the host, at the same time and safely. Each of them can change at any
time, and the app stays up. One work graph does these three things at the
same time:

- **Undercurrent goes public first.** It serves at
  `https://undercurrent.platform.corekraft.ca` from kore-vps.
- **The capability tiers continue.** Each tier builds behind flags that are
  off, beside the app.
- **The app does not go down.** The canary prober of the Undercurrent Plan
  measures each minute.

## Owner Items

The owner takes part only when a cost is in the picture (owner, 2026-12-09).
Each item below goes to the owner as one decision page from the
`decision-page` role. Each other decision goes to the advisor.

- **The backup spend.** R2 storage for the off-host backups of the board's
  data.
- **Host maintenance.** kore-vps is one k3s node. A k3s or kernel upgrade
  stops every pod, so it causes a down minute. Two options go to the owner,
  each with its cost:
  - Keep a declared maintenance window. It costs nothing, and the canary
    report lists the window.
  - Buy a second node. Then a drain moves the app before an upgrade.

  The recommendation is the maintenance window until the done check passes.
  The owner decided on 2026-12-06 that kore-vps is the host.

- **The domain renewal.** The yearly cost of `corekraft.ca`.

## The Spine

The `tier:0` label marks the spine. Each `tier:0` ticket also carries one
spine label. The stages follow in the order below. The merge path always goes
first.

| Stage                            | Label                 | Done when                                                                                    |
| -------------------------------- | --------------------- | -------------------------------------------------------------------------------------------- |
| Merge path                       | `spine:merge-path`    | A pull request can merge.                                                                    |
| kore on kore-vps, following main | `spine:kore-on-vps`   | `platform up` converges on kore-vps, and a merge to main updates kore-vps with no hand step. |
| Platform base, restarts first    | `spine:platform-base` | Each change in "Before the live point" is on in vps.                                         |
| Undercurrent inside, canary on   | `spine:app-inside`    | The board answers on its internal name, and `canary-prober` writes a record each minute.     |
| The public name                  | `spine:public-name`   | `https://undercurrent.platform.corekraft.ca` answers with a valid Let's Encrypt certificate. |

### kore on kore-vps, following main

- [Deliver kore onto the vps environment](https://github.com/corekraft/kore/issues/1404):
  the in-cluster CA, registry trust, the registry push path,
  `gateway-namespace-marks` and `host-published-ports`.
- The host updater: kore-vps applies main by itself, in place, from git
  (owner, 2026-12-08). Until it does, only the Mac main session can reach
  kore-vps, so the loop is not yet self-running. The lead ranks the updater
  tickets first in this stage.

### Platform base, restarts first

- In vps order: `platform-dns`, `platform-shared-gateway`,
  `ingress-agentgateway`, `platform-argocd-delivery`,
  `platform-organization-service-apis`, `platform-portal`, `suborg-tenancy`.

### Undercurrent inside, canary on

- App images reach kore-vps by signed digest.
- The vps Service record of Undercurrent in the organization `platform` (owner,
  2026-12-09), and its database claim, with `golden-path-databases` on. The
  record that merged uses the suborg `canary`. A writer moves it.
- `canary-prober` on, with `platform-dns` on before it.

### The public name

- The factory does the Cloudflare zone, the registrar records (nameservers
  and the DNSSEC DS record) and the Cloudflare tokens. They have no cost. The
  encrypted token documents for vps are in the repository.
- `acme-dns01`, with Let's Encrypt staging first and then production, under
  one outcome. Then `acme-issuers` and `acme-production`.
- `platform-hostname-ownership`, `service-listener-sets`, `external-gateway`
  and `external-dns`.
- Public names follow `<service>.<suborg>.<domain>` (owner, 2026-12-09).
  The record of Undercurrent names the organization `platform`. It runs in
  the zone of the platform organization, not in a tenant suborg. Its record sets
  `gateway: external` and claims no name, so it gets its default public name,
  `undercurrent.platform.corekraft.ca`.
- [Certificates for the default and own-zone public names of an external service](https://github.com/corekraft/kore/issues/3809)
  is on the spine. The certificate comes through DNS-01, so the HTTP-01
  tickets are not on the spine.

## Tiers

The rule below ended on 2026-12-17 with the closing of this plan. The labels
`tier:now-1` to `tier:factory-3` replace the labels `tier:0` to `tier:10`.

Each open issue carries one tier label, or `paused`. The exception is the
owner's decision inbox. The re-tier pass of 2026-12-09 used these rules. The
lead gives a tier to each new ticket with the same rules.

| Label     | Name              | What it holds                                                                                                     |
| --------- | ----------------- | ----------------------------------------------------------------------------------------------------------------- |
| `tier:0`  | The spine         | The work that "The Spine" names.                                                                                  |
| `tier:1`  | Ship an app       | Undercurrent after its public name, and each other ship-an-app capability.                                        |
| `tier:2`  | Rebuild the box   | Backups, restore, recovery, OpenBao and data protection.                                                          |
| `tier:3`  | Names on vps      | Names that are not on the spine: names under another domain, HTTP-01, the domain expiry alert, hostname clean-up. |
| `tier:4`  | Host and sandbox  | Host maintenance, the suborg sandbox and the hostname audit.                                                      |
| `tier:5`  | Merge reliability | Merge path and reliability work that does not stop merges today.                                                  |
| `tier:6`  | App extensions    | Disruption budgets, SLO rules, autoscaling and sizing.                                                            |
| `tier:9`  | Factory           | The harness, the ledger, metrics, retro ideas, agent tooling and documentation hygiene.                           |
| `tier:10` | Later             | OpenFGA and far-future work.                                                                                      |

## Decisions for the Advisor

The lead sends each of these to an advisor in the cutover. None is a money
item.

- **The platform domain in git.** Read
  [The platform domain is a run-time value and the repository holds a placeholder](../../docs/domains/names-certificates/decisions/0164-the-platform-domain-is-a-run-time-value-and-the-repository-holds-a-placeholder.md).
  It kept the domain out of git because nobody owned it. The owner now owns
  `corekraft.ca`, and kore-vps follows git. The advisor decides if the vps
  overlay holds `corekraft.ca`. The recommendation is yes, recorded as a
  refinement of that decision.

## The Live Point

Undercurrent keeps the board's tiles in PostgreSQL. Git, GHCR and a backup
cannot rebuild that data before the backups are on. So the first Undercurrent
pod on kore-vps is the live point. It comes in the stage "Undercurrent inside,
canary on", before the public name.

### Before the live point

Turn on each change that restarts a shared part in the first two spine
stages, while no app runs:

- `k3s-registry-trust` restarts k3s.
- `in-cluster-ca` replaces the CA of the gateway.
- `host-published-ports` changes the host firewall.
- `ingress-agentgateway` deletes and makes the Gateway again.
- `platform-dns` restarts the portal.

### After the live point

These rules apply to each change that reaches kore-vps:

- **A merge is a deploy.** A merge to main reaches the cluster through the rollout timer, when its apply flag is on. See [A timer on kore-vps rolls out the platform from main](../../docs/domains/platform-releases/decisions/0247-a-timer-on-kore-vps-rolls-out-the-platform-from-main.md). So a
  cluster-facing pull request declares a safety pattern. Its flag-off render
  must be equal to the render of main. Or a green identity check must prove
  its output identical.
- **The activation is the proof** (owner, 2026-12-09). This order applies
  after a writer completes the Cutover step "Record the owner's rule". Until
  then, `harness flag activate` and its recorded outcome stay in force. After
  that step, no local proof comes first, because no local cluster runs. A flag
  turns on in the vps overlay through a merge, and that run on kore-vps is its
  live run. The outcome follows the run and holds the canary report for its
  window.
- **The revert is the rollback.** When the run fails, the revert of the
  overlay change goes first. The canary report gives the down minutes from
  the first failed minute to the first good minute after the revert. That
  time is the recovery time of the change.
- **Recovery has a limit.** The recovery time of a failed change is at most 5
  minutes. A longer recovery stops each new activation until a writer records
  the cause and its fix.
- **The canary measures a known outage.** A change with a recorded outage runs with
  the canary on. Its outcome records the down minutes. An advisor decides
  if the change needs a zero-downtime variant.
- **Data stays safe.** A change that can delete retained data keeps its
  second opt-in. A revert cannot bring back deleted data.
- **The app tolerates a restart.** Undercurrent runs two replicas with a
  disruption budget, a `preStop` drain, readiness gates and expand-contract
  migrations. Its clients reconnect with `Last-Event-ID`.

## Who Does What

- **The lead** is one `product-lead` session on kore-agents, named
  `undercurrent-lead`, in its own Herdr space. It runs on Sonnet at high effort.
- **The other roles** are in this table. The lead starts each one with
  `session spawn`. Each role uses the model and the effort that its definition
  in `.claude/agents/` names. The writer is the one exception: it runs at high
  effort.

| Role            | Model  | Effort | Stage in "The Ticket Route"          |
| --------------- | ------ | ------ | ------------------------------------ |
| `reader`        | Haiku  | low    | Recompute: gives each ticket a route |
| `advisor`       | Sonnet | high   | Decide                               |
| `researcher`    | Haiku  | high   | Research                             |
| `challenger`    | Sonnet | high   | Research, two for each brief         |
| `decision-page` | Haiku  | high   | Research, when money is in it        |
| `griller`       | Sonnet | high   | Grill                                |
| `answerer`      | Haiku  | medium | Grill: the domain expert             |
| `ticket-review` | Haiku  | medium | Slice                                |
| `writer`        | Haiku  | high   | Write, Activate                      |
| `judge`         | Haiku  | medium | Judge                                |

- **A writer** on a ticket that a judge sent back two times moves to Sonnet.
- **Only the lead** has the auto-compact window of 250000 tokens. The lead
  starts each other session with
  `env -u CLAUDE_CODE_AUTO_COMPACT_WINDOW node skills/bin/harness.mjs session spawn`,
  so that the session does not get the window of the lead.
- **The live runner** is the Mac main session until the host updater runs.
  Then the live runner moves to kore-vps runs from merged commits.
- **The owner** decides only the items in "Owner Items" and `hold all`.

Start the lead from the main checkout on kore-agents, in a long-lived hc
terminal. The command writes the launch record of the lead. The lead is a child
of that terminal. The lead ends when the program of that terminal ends. Its goal
is in a file, so a `pkill -f` cannot match its launch text.

The plan wants an auto-compact window of 250000 tokens for the lead.
`session spawn` does not pass `CLAUDE_CODE_AUTO_COMPACT_WINDOW` to the new
terminal. Thus this command does not give the lead that window. The ticket
[Set the auto compact window in harness session exec only for leads, grillers, answerers and judges](https://github.com/corekraft/kore/issues/6901)
is open, and it covers that window.

```sh
node skills/bin/harness.mjs session spawn --role product-lead --name undercurrent-lead --model claude-sonnet-5-5 --effort high --brief 'Read ~/lanes/undercurrent-lead.goal and do it.'
```

## The Work Loop

The lead follows this graph until "Done When" is true. Each box names a
section of this plan. The loop has two parts: refine and deliver. Deliver
ends with a recorded proof, not with the merge.

```mermaid
flowchart TD
    goal(["Done When: is each line true?"])
    goal -- yes --> stop(["Write the summary and stop"])
    goal -- no --> recompute

    subgraph refine["Refine"]
        recompute["Recompute: readers give each ticket a tier, a spine stage and a route"]
        pick{"Pick: alternate the spine track and the tier track"}
        recompute --> pick
        pick -- decide --> advisor["Decide: advisor"]
        pick -- research --> research["Research: researcher, then two challengers"]
        pick -- grill --> grill["Grill: griller, with the answerer"]
        pick -- slice --> slice["Slice: ticket review"]
        research -- money --> owner["Decision page to the owner"]
        research -- reversible route --> advisor
        advisor --> grill
        grill --> chain["Plan the chain: plan-feature, when a flag is new"]
        chain --> slice
        slice -- returned two times --> grill
    end

    subgraph deliver["Deliver"]
        write["Write: the writer runs the checks and opens the pull request with pr open"]
        evidence["Evidence: the Run, Diagram and Proof parts for the current head"]
        judge{"Judge: does the evidence prove the change?"}
        deploy["Merge: the merge is the deploy on kore-vps, with the flag off"]
        activate["Activate: a writer opens a pull request that turns the flag on in the vps overlay with flag activate, one flag for each merge"]
        judge2{"Judge: one flag, revert ready?"}
        canary{"Canary: does the app stay up?"}
        outcome["Record the outcome: the verification outcome for the flag, the outage minutes, a comment on the issue"]
        revert["Revert: recovery in 5 minutes or less"]
        write --> evidence --> judge
        judge -- send back --> write
        judge -- merge --> deploy
        deploy -- a flag is in the change --> activate
        deploy -- no flag --> canary
        activate --> judge2
        judge2 -- merge: the activation is the live run --> canary
        judge2 -- send back --> activate
        canary -- yes --> outcome
        canary -- no --> revert --> outcome
    end

    slice -- pass --> write
    outcome -- pass --> goal
    outcome -- fail: file a fix ticket --> recompute
    owner -- owner decides --> recompute
```

- Each recompute starts the loop again at "Recompute". A recompute runs each
  4 hours, and each time a spine stage is complete.
- The proof has two parts. The Evidence section of the pull request proves the
  change before the merge. The recorded outcome on kore-vps proves it after the
  merge. An item is complete only after the lead records its outcome.
- A writer does the activation, not the lead. The writer opens one pull
  request for each flag, with `harness flag activate --environment vps`. A
  judge merges it. The issue "[Let a vps flag turn on by merge, with its live run as the proof](https://github.com/corekraft/kore/issues/4144)"
  is open. Until it lands, the run comes first. The writer asks the live
  runner for the run, and the lead records the outcome before the activation.
- A failed canary is a result, not a stop. Record the outcome and the minutes
  of the outage, revert, and file a fix ticket.
- The lead goes back to "Done When" after each recorded outcome.

## The Rules

### One graph

- GitHub holds the graph: the tier labels, the spine labels and the
  blocked-by edges. The lead keeps no other graph.
- This plan supersedes the Capability Tiers Plan and the Undercurrent Plan.
  Their status is `done`. This plan uses their rules and sections only where
  it links to them. Their tier lists are history: the labels set the order
  now.

### Recompute

The tiers change as work lands. The lead keeps them current. Nobody else
changes a tier or a spine label.

- Give a tier to each new ticket when the lead files it, from the table in
  "Tiers".
- Run a recompute each 4 hours, and each time a spine stage is complete. The
  lead and the griller file new tickets all the time, so a daily recompute is
  too slow.
- A recompute reads only the tickets that changed since the last recompute.
  Read all open tickets once each day.
- In a recompute, start Haiku readers with `session spawn --role reader`. Give
  each reader a batch of about 34 open issues. Its brief holds the "Tiers"
  table, the "The Spine" section and the obsolete-work rules below.
- Each reader prints one JSON line for each issue: the tier, the spine stage,
  the action, the route and the reason. The lead reads each result, checks
  each proposed close, and then applies the labels.
- Work is obsolete when it serves only the stopped lanes, the orchestrator
  tick or the beads graph. Close it with a comment that names the reason.
- A live proof that names a local cluster is not obsolete. Change its target
  to kore-vps.

### The Edges

The lead picks only a ticket with no open blocker. Thus the blocked-by edges
must stay correct. The edges are GitHub issue dependencies. Each edge has a
kind: needed-to-build or needed-to-prove.

- The spine stages and the live point do not change. The ticket edges grow as
  tickets come in. Do not draw edges for a stage before the stage before it
  starts.
- Each new ticket gets its edges when the lead files it. This includes the tickets
  of the lead, of the griller and of ticket review. File them with
  `plan-feature`, so that `plan graph-check` passes before the ticket exists.
- A new ticket can also block a ticket that is already open. Give it that
  reverse edge too. `plan graph-check` checks only the chain that it drafts.
- In each recompute, a spine reader checks the edges of the changed tickets of
  one stage. It proposes the edges to add, the edges to remove, and each
  blocker of a later tier that must move to tier 0. The lead reads each
  proposal by title, and then applies it.
- After the lead applies edges, it checks the graph again: no cycle, and no
  spine ticket that waits on a ticket of a later tier.
- Log each edge that the lead adds or removes, with the database id of the
  blocker. A revert is then a delete of each logged edge.

### The Ticket Route

Each ticket goes through these stages before a writer starts. The recompute
readers give each ticket its first stage, so the lead does not read each
ticket again at pick time. Refinement runs in parallel with the writers, so
the queue of ready tickets stays full.

| Stage          | Role                                                | Goes to a ticket when                                             | Output                                                       |
| -------------- | --------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------ |
| Decide         | `advisor`                                           | it holds a reversible open decision                               | the decision, on the ticket                                  |
| Research       | `researcher`, then two `challenger` sessions        | it holds a decision that is hard to undo                          | a reversible route, or a `decision-page` when money is in it |
| Grill          | `griller`, with the `answerer` as the domain expert | it has no spec, an open question or an unclear outcome            | a spec and its tickets                                       |
| Plan the chain | the lead, with `plan-feature`                       | it adds a flag: decision, contract, build, live proof, activation | a chain that passes `plan graph-check`                       |
| Slice          | `ticket-review`                                     | each ticket, before its first writer                              | pass, or a smaller slice                                     |
| Write          | `writer`                                            | the ticket passed the slice stage                                 | a pull request                                               |
| Activate       | `writer`                                            | the build merged with its flag off                                | one pull request that turns one flag on in the vps overlay   |
| Judge          | `judge`                                             | each pull request                                                 | merge, or send back                                          |

The models of the roles are in "Who Does What".

- A recompute reader prints a `route` for each ticket: `decide`, `research`,
  `grill`, `slice` or `write`. A reader gives `write` only to a ticket that
  has a passed slice result on it.
- The griller starts no session. It names each question for the answerer or
  the advisor in its report. The lead starts that session and sends the answer
  back to the griller.
- The lead files the tickets of the griller and the slices of ticket review.
  It records each slice result as a comment on the ticket.
- A ticket that the review returns two times goes to the griller.
- After a decision, the ticket goes back to the grill stage or the slice
  stage. Do not start a writer on a ticket with an open decision.

### Two tracks in parallel

The lead runs two tracks at the same time (owner, 2026-12-09). Neither track
waits for the other. Only a blocked-by edge makes one item wait for another.

- **The Undercurrent track** holds each `tier:0` issue, each open issue in
  `corekraft/undercurrent`, and each issue that names Undercurrent. In it,
  take the first free `spine:merge-path` item. Then take the first free item
  of the earliest spine stage that has one. Then take the first free app
  item.
- **The tier track** holds each other issue from `tier:1` to `tier:10`. In
  it, take the first free item of the lowest tier.
- **Alternate the picks.** When a writer slot is free, take the next item
  from the track that did not get the last pick. When that track has no free
  item, take one from the other track.
- An item that waits on a live run or an owner item does not stop its track.

### Load and safety

- Start no session when the 1-minute load on kore-agents is more than 14.
- Never run `pkill`, `pkill -f` or `killall`. Tell each writer the same.
- Close each terminal you start after you record its result.
- Put a sender line first in each comment.

Each other rule of the
[Capability Tiers Plan](19-capability-tiers.md#the-rules) applies. Pass
the path of this plan to each `plan` command in place of that plan's path.

## Live Runs

- Live runs happen only on kore-vps (owner, 2026-12-08). Nothing runs live on
  kore-agents. The pull request
  [docs: run live proofs only on kore-vps, never on kore-agents](https://github.com/corekraft/kore/pull/3966)
  records the refinement. It lands in the cutover.
- One live run on kore-vps at a time.
- Before the live point, a proof runs on the platform itself.
- After the live point, the activation is the proof, as "After the live
  point" says.
- Each run records its outcome on its issue. After the live point, the
  outcome holds the canary report.

## Steps

### Cutover

- [x] Stop the lead of the Capability Tiers Plan and the lead of the
      Undercurrent Plan (2026-12-09). Keep their state files and worktrees.
- [x] Re-tier each open issue (2026-12-09): 538 issues, 297 label changes,
      10 obsolete issues closed with a reason.
- [x] Land [docs: run live proofs only on kore-vps, never on kore-agents](https://github.com/corekraft/kore/pull/3966).
- [x] Start `undercurrent-lead` (2026-12-09). It adopted the open pull
      requests of the two superseded plans and the thread on
      [Deliver kore onto the vps environment](https://github.com/corekraft/kore/issues/1404).
- [x] Send "The platform domain in git" to an advisor (2026-12-09). The
      decision is yes, as a refinement. A writer works on
      [Put the platform domain corekraft.ca in the vps overlay](https://github.com/corekraft/kore/issues/4145).
- [ ] Land this plan through a judge.
- [ ] Record the owner's rule of 2026-12-09: the activation is the proof.
      The chain is under [Let a vps flag turn on by merge, with its live run as the proof](https://github.com/corekraft/kore/issues/4144):
  - [ ] [Record the decision that a vps flag may turn on by merge](https://github.com/corekraft/kore/issues/4146).
  - [ ] [Order harness flag activate for a merge-run in vps, behind a flag](https://github.com/corekraft/kore/issues/4147).
  - [ ] [Let the judge land a vps flag-on pull request as a live-run-by-merge, behind a flag](https://github.com/corekraft/kore/issues/4148).
  - [ ] [Put the live-run-by-merge rule in AGENTS.md and turn its flag on locally](https://github.com/corekraft/kore/issues/4149).
- [ ] Send each item in "Owner Items" to the `decision-page` role: backup
      spend, host maintenance and domain renewal. The Cloudflare zone, the
      registrar records and the tokens have no cost. They are factory work,
      not owner items.
- [ ] Change the `product-lead` definition to agree with this plan. Change
      the load limit to 14 and the open pull request limit. Activation is the
      work of a writer. Only the judge merges.
- [x] Check the edges of the spine (2026-12-09): six readers, one for each
      stage. The main session added 72 edges and removed 4. No spine ticket waits on a
      ticket of a later tier. The spine tickets with no edge went from 32 to 16.
- [ ] Run the first recompute with a route and the edges for each ticket.
      Then run one each 4 hours.
- [ ] File the missing tickets of the stage "kore on kore-vps, following
      main": no open ticket holds `gateway-namespace-marks`,
      `ingress-agentgateway` or `platform-dns`.

### Land the Open Pull Requests

The lead adopted these pull requests from the two superseded plans and the
pull request rally of 2026-12-09. The spine pull requests go first. Each line
names the next action.

Spine:

- [ ] [record that a vps flag may turn on by the merge that is its live run](https://github.com/corekraft/kore/pull/4151): a judge.
- [ ] [let the judge land a flag activation outside local](https://github.com/corekraft/kore/pull/4102): a judge. It changes harness code only, so it needs no live run.
- [ ] [count a kore-vps live run for vps behind flag-proof-kube-context](https://github.com/corekraft/kore/pull/4013): a writer merges main into it.
- [ ] [mark the gateway namespace for Helm on a non-local up](https://github.com/corekraft/kore/pull/4084): a judge. Its flag stays off in vps, so it merges before the live run.
- [ ] [give the vps internal Gateway a node port and refuse it without host-published-ports](https://github.com/corekraft/kore/pull/4085): an advisor decides the safety pattern.
- [ ] [let a reply through the vps node-port drop](https://github.com/corekraft/kore/pull/4105): a judge, as feature-flagged.
- [ ] [`add a workflow that checks from outside that a node port is closed`](https://github.com/corekraft/kore/pull/4086): a writer fixes the checks.
- [ ] [turn k3s-packaged-addons-off on in vps](https://github.com/corekraft/kore/pull/4060): an advisor decides the safety pattern.
- [ ] [let golden-path-app-images apply to vps, and refuse it with no enforce policy](https://github.com/corekraft/kore/pull/4054): a judge. Its flag stays off in vps.
- [ ] [build the two app images of a Service from a named commit](https://github.com/corekraft/kore/pull/3955): a draft. The lead finishes it or closes it.
- [ ] [refuse canary-prober while platform-dns is off](https://github.com/corekraft/kore/pull/3887): a draft. The lead finishes it or closes it.
- [ ] [pass service-listener-sets and its ingress values to the workload chart](https://github.com/corekraft/kore/pull/4081): an advisor decides the safety pattern.

Tier track:

- [ ] [`pin where a removed primary database claim is refused by suborg tenancy`](https://github.com/corekraft/kore/pull/4113): a writer fixes the checks.
- [ ] [name the reboot-window exception to close only your own terminals](https://github.com/corekraft/kore/pull/4114): a writer fixes the checks.
- [ ] [accept the git record as the app's view of its flag outcomes](https://github.com/corekraft/kore/pull/4124): a writer fixes the checks.
- [ ] [Refuse an apply that moves a service namespace while the old namespace holds its resources](https://github.com/corekraft/kore/pull/3890): a new review.
- [ ] [admit the evidence workflow's write scopes in the signer guard](https://github.com/corekraft/kore/pull/4108): the head moved after the approval. A new full run, then a new review.
- [ ] [move the disk alert thresholds to a Signals-owned values file](https://github.com/corekraft/kore/pull/3800): an advisor decides the safety pattern.
- [ ] [stop the agent panes with --window inside the window](https://github.com/corekraft/kore/pull/4122): an advisor decides the safety pattern.
- [ ] [prove the platform reserve counts the backup CronJob with database-backups on](https://github.com/corekraft/kore/pull/4133): an advisor decides the safety pattern.
- [ ] [serve the app's flags from the bff for the static frontend](https://github.com/corekraft/kore/pull/4134): an advisor decides the safety pattern.
- [ ] [record the KEDA catalog release for request-rate scaling](https://github.com/corekraft/kore/pull/4128): no checks ran. A writer starts them.
- [ ] [record the BFF sign-in as an accepted decision](https://github.com/corekraft/kore/pull/4131): no checks ran, and it conflicts with main. A writer merges main into it.
- [ ] [prove a values-file move by rendering base and head](https://github.com/corekraft/kore/pull/3828): a judge.
- [ ] [add the evidence-on-actions flag and the route that reads it](https://github.com/corekraft/kore/pull/4138): a judge.
- [ ] [narrow the role-worktree guard allows the challenger broke](https://github.com/corekraft/kore/pull/4140): a judge.
- [ ] [run pr evidence on the workflow when evidence-on-actions is on](https://github.com/corekraft/kore/pull/4141): a judge, after the evidence-on-actions flag pull request.
- [ ] [release 0.56.0](https://github.com/corekraft/kore/pull/4136): a judge, after the spine pull requests above that it carries.

The advisor decides the pattern pull requests as one batch. The lead does not
ask the owner. The lead rebuilds the harness bundle right before each judge
starts, because a judge refuses a bundle that is behind main.

### The Spine Stages

- [ ] kore on kore-vps, following main.
  - [ ] Land [mark the gateway namespace for Helm on a non-local up](https://github.com/corekraft/kore/pull/4084)
        and [give the vps internal Gateway a node port](https://github.com/corekraft/kore/pull/4085).
  - [ ] The live runner installs kore on kore-vps one time, with
        `platform-argocd-delivery` on. After this, a merge reaches the cluster
        by a hand rollout. The rollout timer replaces this when its apply flag is on. See [A timer on kore-vps rolls out the platform from main](../../docs/domains/platform-releases/decisions/0247-a-timer-on-kore-vps-rolls-out-the-platform-from-main.md).
  - [ ] [Run the host updater of kore-vps as a shadow with no root access, flag off](https://github.com/corekraft/kore/issues/4018).
        Then turn it on. After this, the live runner on the Mac stops.
- [ ] Platform base, restarts first.
- [ ] Undercurrent inside, canary on. This is the live point.
- [ ] The public name: `https://undercurrent.platform.corekraft.ca` answers.

### Undercurrent Keeps Changing

These are the later steps of the
[Undercurrent Plan](21-undercurrent.md#steps). They run in the Undercurrent
track from the start, beside the spine. An item waits only on its blocked-by
edges, not on the public name.

- [ ] [Delivery from its own repository](21-undercurrent.md#step-3-delivery-from-its-own-repository).
- [ ] [The canary gate, audit](21-undercurrent.md#step-4-the-canary-gate-audit).
- [ ] [Backstage shows it](21-undercurrent.md#step-5-backstage-shows-it).
- [ ] [Service switches](21-undercurrent.md#step-6-service-switches).
- [ ] [Platform control](21-undercurrent.md#step-7-platform-control).
- [ ] [The canary gate, enforce](21-undercurrent.md#step-8-the-canary-gate-enforce).

### The Tier Track

- [ ] Each `tier:1` to `tier:6` item has a merged pull request, a close
      reason, or a wait on one owner item.

## Done When

All on kore-vps, read from the canary report and GitHub:

- **Public:** `https://undercurrent.platform.corekraft.ca` answers with a valid
  Let's Encrypt certificate.
- **Bounded loss:** 14 daily logs in sequence, 20160 records. Each down
  minute falls in a declared exclusion or in the window of a failed change.
  Each failed change recovered in at most 5 minutes.
- **The platform changed under it:** at least 10 flag activations on
  kore-vps in those 14 days. Each outcome holds the canary report.
- **The host changed too:** the host updater applied at least 3 host-layer
  changes from main in those 14 days. Each outcome holds the canary report.
- **The app changed too:** at least 10 Undercurrent releases through
  `app-delivery` in those 14 days. The platform reverted at least one of them
  by itself.
- **The tiers moved:** no open `tier:0` issue, and "The Tier Track" is
  complete.
- **Supervision stayed low:** at most 3 owner interrupts each week, each a
  money item.

Next: Cutover: land this plan, then the chain under "Let a vps flag turn on
by merge, with its live run as the proof". Spine: install kore on kore-vps
with Argo CD on.
