---
status: done
summary: Accepted 2026-11-28. Reorganise the factory into one lane per product built on capabilities, competing by computed priority; two-way-door changes merge without the owner and gather outcomes, and only one-way doors reach the owner as researched, challenged briefs; live proofs run on kore-vps, top cross-domain products first; every pull request carries evidence; each domain carries its own charter, glossary and ADRs.
last-verified: 2026-11-29
---

# Product Lanes Plan

## Purpose

The owner's goal: agents build every feature, and only product and
architecture decisions reach the owner, after agents have researched them,
written a recommendation and had it challenged.

The lane run of 2026-11-28 falls short of that in four measured ways:

- **Decisions wait on the owner.** Resolved owner waits have a p90 of 86 hours,
  and the 8 still open are about 5 days old (GitHub label timelines,
  2026-11-28).
- **The graph is mostly blocked, and the blocks are invisible across lanes.**
  Of 140 bd items, 83 are blocked and 12 to 18 are ready. #2115, an owner
  purchase, blocks 8 items transitively, deep in the graph.
- **Topic lanes are uneven.** Backup had 21 open items while dns had 1.
- **The host is the ceiling.** The 1-minute load was 112 on 6 CPUs, against a
  spawn limit of 8 and a live-proof limit of 4.8.

This plan replaces topic lanes with **product lanes**, starting from
**capabilities** rather than from the repository's folders.

## The Model

- **A capability** is one thing the platform offers, said in user terms ("an
  operator restores a database into a scratch copy"). It ships as decision →
  contract → implementation behind a flag → live proof → activation
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../docs/decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- **A domain** is a set of capabilities that share vocabulary, invariants and
  data, and change together. It is found by grouping capabilities, never by
  folder.
- **A domain product is its domain,** one lane each. It owns the domain's code
  and has its own backlog, researcher, challenger, judge and worker pool
  ([Lanes are products built from capabilities](../../docs/decisions/0190-lanes-are-products-built-from-capabilities.md)).
- **A cross-domain product** owns a result that needs several domains. It owns
  only the integration: the end-to-end contract, the glue, the end-to-end live
  proof and the activation. It never changes a domain's code; it files a
  capability request into the domain's backlog and is blocked by it.
- **Each domain carries its own documents:** a charter, a capability list
  naming the products each capability supports, a glossary and its ADRs,
  under `docs/domains/<domain>/`. Agents read them by progressive disclosure:
  AGENTS.md, then the context map, then the domain charter, then its glossary
  and ADRs ([Each domain keeps its own charter, capabilities, glossary and ADRs](../../docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).
- **Two-way doors do not wait for the owner.** A change that passes the
  two-way-door test (below) merges once its evidence and checks pass, and the
  platform gathers its outcome. A decision on a two-way door takes its
  recommended default if the owner does not object by its stated date. The
  owner reads a digest of what defaulted, not a queue.
- **A one-way door is first researched into a two-way door.** Before it
  reaches the owner, the researcher looks for a way to make it reversible:
  put it behind a flag, split the irreversible core from a reversible part,
  stage it (a dry run, a shadow, a sandbox suborg), choose a reversible
  alternative, or take the smallest reversible step first (a trial or a short
  commitment). If one works, the work takes the two-way path.
- **Only what stays a one-way door goes to the owner,** as a one-page brief
  that says what was tried to make it reversible and why only this core
  remains, researched by the domain's researcher and challenged before it
  arrives
  ([Product scope and architecture reach the owner as researched, challenged briefs](../../docs/decisions/0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md)).
- **Every pull request carries evidence** of what it does: the thing run, a
  diagram of what changed, and proofs, each tied to the head commit
  ([Every pull request carries evidence tied to its head commit](../../docs/decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md)).
- **Parallelism comes from the plan.** The dependency graph decides how much
  can run at once; compute is provisioned to fit, not the other way round.

## Coordination

Settled with the owner on 2026-11-28, after two independent research reviews
(organisation design, and flow and scheduling) and the owner's answers.

### The two-way-door test

A change or decision is a two-way door only if every one of these holds, and
it is checked by something other than its author (a check or the challenger):

- it is behind a flag that is off, or it is no-behaviour-change;
- `git revert` undoes it completely: no data migration, no state left behind;
- it has no external effect: nothing bought, published to public DNS, emailed
  or issued as a credential;
- it destroys nothing and supersedes no accepted ADR.

Anything that fails one test is a one-way door and goes to the owner. A flag
still turns on only after a recorded live proof; a default never replaces a
proof.

### Priority and competition

- **The owner ranks products and capabilities only,** each with a rough value
  and time-criticality. That is the owner's one recurring product decision.
- **Priority is computed, never set by a lane:** cost of delay (the value of
  everything an item transitively unblocks, weighted by time-criticality)
  divided by its remaining size. Items on the critical chain of the top cross-domain product,
  or gating three or more others, are _expedite_; the rest are _standard_.
- **Products compete** for writers, reviews and merge slots by that computed
  priority, and each product chooses what to spend its share on within its
  own backlog.
- **The end of the chain is focused:** live-proof slots and activation go
  first to the one or two top-ranked cross-domain products, so something finishes while the
  other products keep building behind flags.

### Flow limits

Limits sit on the slow stages, not on the number of agents:

- no limit on open pull requests per product (the owner removed the limit of 2
  on 2026-12-09);
- at most about 4 approved but unlanded pull requests across all products;
- flags merged dark but not yet proven held to about 1.5 times the weekly
  proof capacity.

A product at a limit spends its agents on unblocking: rehearsing proofs,
merging main into its branches, reviewing. Landing goes through a merge
queue, not by hand.

### Live proofs on kore-vps

Live proofs run on kore-vps, away from the agents' load
([Live proofs run on kore-vps, top cross-domain products first](../../docs/decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md)).
A cheap local rehearsal comes first (unit and integration tests and rendering
on the agents' host, never a live run there), so a doomed proof never takes
the slot,
and two or three independent flags are proven per cluster bring-up, each with
its own recorded outcome. While nothing real runs on kore-vps that is safe;
once something does, proofs move to a throwaway k3s on the host or a sandbox
suborg.

### Working ahead

A product with no ready work has its researcher work ahead on its next
decisions and plan. Anything prepared ahead is re-checked against main before
it is acted on, and parked work keeps a written resume state, so a stateless
agent returning days later neither repeats nor contradicts it.

### Independence

The challenger runs on a different model from the researcher, and a decision
that reaches the owner also passes one challenger from outside the product.
A domain judge and the principles review both pass a change.

## Draft Product Map

Classified on 2026-11-28 from all 114 open bd items, capabilities first. This
draft becomes `docs/domains/context-map.md` in Step 4.

### Domain products

| #   | Domain                       | Capabilities, in short                                                                           | Items                                          |
| --- | ---------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| 1   | Images: supply and trust     | Signed, attested candidates; admission by signer at a SHA; vps registry refilled by digest       | 1565, 1567, 1568, 1556, 1661                   |
| 2   | App release pipeline         | Candidate to bump PR with no human; checklist merge; automatic revert; reverts before bumps      | 1575, 1576, 1577, 1578                         |
| 3   | App flags                    | Per-app flag state mounted into the pod                                                          | 1571, 1585                                     |
| 4   | Golden-path app kit          | BFF and static frontend read flags; a signed-in BFF scales                                       | 1572, 1573, 1841                               |
| 5   | Database change safety       | Shadow-rehearsed migrations; recorded break-glass; contract only after soak and a fresh backup   | 1586, 1587, 1579                               |
| 6   | Suborg tenancy               | Services per suborg; no data loss on delete; sandbox teardown; declared egress                   | 1554, 1557, 1582, 1583                         |
| 7   | Secrets                      | OpenBao per suborg; scoped, rotated secrets; values off argv and disk; token rotation reaches us | 1594, 1595, 1599, 1601, 1998                   |
| 8   | Host and node                | Eviction before OOM; windowed k3s upgrades; rehearsal k3s; one port table; host backup target    | 1537, 1538, 1500, 1506, 1628, 1632, 1668       |
| 9   | Platform releases            | Measured memory sizing; one rollback owner per release                                           | 1597, 1600, 1602, 1541, 2122                   |
| 10  | Evidence and activation      | Outcomes, clearances with provenance, activation windows, flag governance and retirement         | 1524, 1530, 1562, 2022, 1989, 2023, 2055, 1502 |
| 11  | Data protection and recovery | Daily backup, restore, scratch clone, OpenBao snapshot, ledger copy, restorable proof            | 1644–1665, 1670, 1671                          |
| 12  | Name serving                 | Gateways and listeners per suborg; served from the record; hostname ownership                    | 1626, 1634, 1636, 1642, 1646, 1653, 1673, 1675 |
| 13  | Names and certificates       | Internal zone on the tailnet; ACME DNS-01 and HTTP-01; public records; registration expiry       | 1622, 1623, 1624, 1625, 1640, 1645, 1678       |
| 14  | Signals and alerts           | Disk and volume alerts; the single notify-only alert path                                        | 1516                                           |
| 15  | Factory delivery loop        | Spawn with guards; fixed advisor handoff; merge on the principles verdict; writer token limit    | 1988, 2019, 2020, 2021                         |
| 16  | Mesh and network security    | Ambient enrollment; inbound capture and its bypass trade-offs                                    | 2118, PR 2127                                  |

### Cross-domain products

| Product                          | End-to-end result                                                                                                                                                                                                      | Needs domains         | Own items              |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ---------------------- |
| Ship an app from push to flag-on | A real app goes from signed candidate to a platform-activated flag on vps                                                                                                                                              | 1, 2, 3, 4, 5, 10, 11 | 1588, 1580, 1581, 1534 |
| A suborg is a safe sandbox       | Two suborgs isolated in network, secrets and images; clean teardown                                                                                                                                                    | 1, 6, 7, 12           | 1559, 1603             |
| Host maintenance with no hand    | A reboot in the window brings every release back to Ready                                                                                                                                                              | 8, 9                  | 1545, 1539, 1540       |
| Rebuild the box                  | The box is rebuilt from git, GHCR and backups ([The box is rebuilt from git, GHCR and backups under a recovery hold](../../docs/decisions/0156-the-box-is-rebuilt-from-git-ghcr-and-backups-under-a-recovery-hold.md)) | 1, 8, 11              | 1662, 1672             |
| Names serve on vps               | Internal and public names served end to end                                                                                                                                                                            | 8, 12, 13             | 1648, 1651             |

### What the map found

- **Unfiled capabilities:** activation steps for `suborg-tenancy`, the OpenBao
  provider, the three sizing flags and the external-dns sync switch; an
  emergency revert; a real off-host backup target (blocked by #2115);
  self-service suborg creation; an owner for the single alert path.
- **Tickets that span domains** and split into domain requests plus
  integration: #1539, #1540, #1605, #1636, #1640, #1644, #1646, #1530, #1562,
  #1632, #1655, #1658, #1664, #1673, #2118 and PR #2126.
- **Fit no product:** #1566 (a spike), #1546 (a chore), #1978 and PR #2123
  (factory chores), #1501 (duplicate of #1539 and #1545), #2115 (an owner
  action, kept as a blocker outside every product).
- **Probable duplicate:** #1585 and #1524 both say the platform turns an app
  flag on by itself.
- **Folders the domains cut across:** `delivery/` holds both the release
  pipeline and database change safety; image trust is split between
  `config/` and `delivery/`; flag governance spans `tools/kore` and
  `tools/harness`.

## Steps

### Step 1: Flow Baseline

Measure before changing anything, so the effect of each later step is an
outcome, not an impression. "Capabilities live per week" reads zero today, so
progress is measured in two parts. Step 1a needs nothing from another step and
starts at once; Step 1b reads data that Steps 2 to 4 create. Nothing in this
step is cluster-facing or needs a kore-vps run, and nothing needs the owner.
Grilled on 2026-11-28; the record is in this plan's pull request.

**Step 1a: what the baseline needs**

The four ledger fixes and the three wait functions run in parallel. The
baseline table needs only the wait functions; `flow constraint` needs both.

- [x] Activation records `flag.activated` with its issue; find out first why
      none has been written since 2026-11-24. The write path was never broken:
      no flag was turned on after 2026-11-24, so no event was written. The
      event carries the proof's idea number as `idea` and `label`
      `<flag>@<environment>`, with no separate issue or environment field;
      readers parse the label (#2158; ruling on #2164).
- [x] The GitHub poll records `issue.unlabelled` (`ledger/github-poll.ts`,
      `ledger/schema-kinds.ts`), with a stable id across re-polls.
- [x] The poll records `issue.ready` when the last open blocker closes and
      `ready-for-agent` is set.
- [x] The terminal spawn path writes `host-sample` again; it stopped on
      2026-11-22. Restored on the hc spawn path in #2452 (#2161); terminal
      `host-sample` events are recorded again from 2026-11-29T12:30Z.
- [x] One scheduled GitHub poll on kore-agents instead of one per session
      start, behind the off flag `poll-schedule` (owner, 2026-11-29; #2408).
      `ledger poll-github --every <seconds>` and the stamp that lets a session
      start skip its poll merged in #2420; the kore-agents rehearsal passed
      and its confirmed outcome is recorded on #2408 (the outcome file merged in
      #2578); running the `ledger-poll` terminal and retiring the stand-in hold
      script come with activation, which is the owner's act.
      Follow-ups merged: the ready-for-agent search pages past 100 issues
      (#2412, #2407), and only the scheduled poll writes the freshness stamp,
      so session starts elsewhere keep their poll (#2469, #2459); paging the
      workflow run listing past 200 runs is merged (#2463, #2458). A stale poll window now catches up through `since=` with a 10-page bound (#2489, #2481). The owner-action pull request search pages past 200 (#2520, #2518). The poll keeps a request budget and a rate reserve and catches up in steps (#2537, #2517). #2408
      carries `live-proof` for the kore-agents rehearsal.
- [x] Pure functions `flow/owner-decision-wait.ts`, `flow/slot-wait.ts` and
      `flow/proof-activation.ts`, each reporting resolved and still-open
      spans separately; an open span runs to now. Owner decision wait runs
      from the owner-wait label added to its removal or the issue closing.
      Slot wait runs from `issue.ready` to the first session spawned for the
      issue. Proof to activation runs from a recorded live outcome or
      clearance for an environment to `flag.activated` there, local and
      kore-vps apart. Owner decision wait reads the `needs-info` label (#2323);
      slot wait ends at the first `session.launch` that names the issue
      (#2346). `flow/proof-activation.ts` merged in #2367 (#2164): it groups
      spans per environment and reads `flag.activated` by its
      `<flag>@<environment>` label.
- [x] A new `flow constraint` harness command (with `--json`) prints the four waits, WIP per stage,
      send-back share and host load against sessions, and names the largest
      wait. WIP is shown against the flow limits: open pull requests per
      product (per topic lane until product labels exist) against 2, approved
      but unlanded against about 4, dark unproven flags against 1.5 times the
      weekly proof capacity; shape stages join in Step 1b: WIP grouped by product and shape stage merged (#2586, #2171). It writes nothing
      and leaves `flow/report.ts` alone. The owner added a fourth wait on
      2026-11-28: PR wait, the hours from a pull request opening to merging, as
      `flow/pr-wait.ts` (p50, p75, p90, open pull requests by age, split by
      two-way door), printed by `flow constraint` with the other three (#2321).
      The three waits print and name the largest (#2376, #2166); WIP per
      stage against the flow limits merged (#2400, #2167); send-back share and
      host load merged (#2478, #2169), and PR wait (#2496, #2321).
- [x] **The flow baseline** is frozen as a dated table in this plan: the 14
      days to 2026-11-28, computed after the fact from GitHub label timelines
      (the method behind the Purpose figures; a difference from them is
      explained) and kore-agents' ledger, never the Mac's. A metric with no
      history there (host load after 2026-11-22, the shares below) baselines
      from its first recorded week. Steps 2 and 6 never wait for it. Frozen
      below on 2026-11-29 (#2165).
- [ ] Measure the hooks' CPU cost on kore-agents, then serve hooks from one resident process if it is worth it. Added by the owner on 2026-11-29 (#2354). The measurement and a resident hook process behind the off flag `hook-server` merged (#2464), and the server stops when idle or when its checkout is gone (#2556, #2539); #2354 stays open.

**The flow baseline (frozen 2026-11-29, #2165)**

- **Window:** 2026-11-14T00:00Z to 2026-11-28T00:00Z, the end excluded. A
  span still open at the end runs to it.
- **Ledger:** kore-agents' shared ledger (`.kore/state/ledger.jsonl` in its
  main checkout), read at main `41c5fe45`. Its GitHub events start on
  2026-11-08, and its session events start on 2026-11-20T06:47, when delivery
  moved to kore-agents. The Mac's ledger is not read.
- **Figures:** percentiles are nearest-rank. Hours are rounded to 0.1.

| Metric                          | Baseline                                                                                                                                                                     | Source                                  |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Owner decision wait, resolved   | 8 spans: p50 16.8 h, p90 62.6 h, max 62.6 h                                                                                                                                  | GitHub label timelines (`needs-info`)   |
| Owner decision wait, open       | 2 spans (#1505, #1998): 68.7 h and 69.8 h                                                                                                                                    | GitHub label timelines (`needs-info`)   |
| Owner decision wait, ledger     | 2 resolved spans, 13.6 h and 33.5 h; the same 2 open spans. Undercounts; see below                                                                                           | kore-agents ledger                      |
| Slot wait, resolved and open    | No history: no `issue.ready` event recorded by 2026-11-29. Baselines from the first week with one                                                                            | kore-agents ledger                      |
| Proof to activation, local      | 5 resolved spans: p50 4.3 h, p90 26.6 h, max 26.6 h. 24 open spans: p50 240.0 h, p90 312.0 h, max 336.0 h, clipped at the window's start                                     | kore-agents ledger and the idea records |
| Proof to activation, kore-vps   | None: no kore-vps proof was recorded in the window                                                                                                                           | kore-agents ledger and the idea records |
| WIP, open pull requests         | 17 open at the window's end, peak 33, time-weighted average 8.9                                                                                                              | GitHub pull requests                    |
| WIP, per stage (2026-11-20 on)  | Peak and time-weighted average ideas open: write 22 and 3.48, review 4 and 0.33, judge 7 and 0.64, merge 2 and 0.15; await approval (tickets not yet started) 211 and 162.49 | kore-agents ledger                      |
| WIP against the flow limits     | No history: open pull requests per topic lane, approved but unlanded, and dark unproven flags. Baselines from the first week `flow constraint` prints them                   | none yet                                |
| Send-back share (2026-11-20 on) | 78 send-backs over 346 merged changes: 0.23 per merged change. Rule-break 50, pattern-mismatch 14, wrong-statement 6, failed-check 5, others 3                               | kore-agents ledger                      |
| Host load against sessions      | 190 samples, 2026-11-20T07:56 to 2026-11-22T04:39: 1-minute load p50 3.59, p90 8.36, max 38.88; sessions p50 3, max 18; load per session p50 1.02, p90 2.02                  | kore-agents ledger (`host-sample`)      |
| Host load after 2026-11-22      | No history: no `host-sample` since 2026-11-22T04:39. Baselines from the first week the spawn path writes it again                                                            | kore-agents ledger                      |
| Two-way-door and default shares | No history: nothing records them yet. Baselines from the first week Step 1b records them                                                                                     | none yet                                |

**Against the Purpose figures.** The Purpose's p90 of 86 hours reproduces
exactly when the same timelines are read over all history up to the end of
2026-11-28: 11 resolved `needs-info` spans, p90 85.7 h. The baseline's p90
is lower, at 62.6 h, because its window ends at 2026-11-28T00:00Z. The two
longest spans, #1998 (86.8 h) and #1505 (85.7 h), ended on 2026-11-28 after
17:00, so in the baseline they are still open, at 69.8 h and 68.7 h. The
Purpose's "8 still open, about 5 days old" does not reproduce by the span
rule below. At most 2 `needs-info` waits were open at any time on
2026-11-28. Four closed issues (#1114, #1258, #1306 and #1382) were given
the label after they closed, and an issue already closed waits on no one.
`ready-for-human` marks human implementation, not a decision, so it is left
out; 20 issues held it at the window's end.

**Why the ledger reading undercounts owner waits.** The ledger's first
`issue.labelled` event is from 2026-11-19T19:09, and its first
`issue.unlabelled` is from 2026-11-29T01:39. So the ledger misses the six
spans that began before 2026-11-19 (#220, #221, #223, #224, #794, #798). Its
two resolved spans (#1638, #1497) run to the issue closing instead of to the
label's removal: 13.6 h and 33.5 h, against 0.4 h and 12.8 h on GitHub.
From 2026-11-29 the ledger records both ends, so for later windows
`flow constraint` should read the same spans as GitHub.

**How each figure is computed, to rerun it**

- **Owner decision wait (GitHub).** Read every issue updated since
  2026-11-01 with its label, close and reopen events, using
  `gh api graphql --paginate` on `repository.issues(filterBy: {since:
"2026-11-01T00:00:00Z"})` with `timelineItems(itemTypes: [LABELED_EVENT,
UNLABELED_EVENT, CLOSED_EVENT, REOPENED_EVENT])` (1174 issues; none has more
  than 100 such events). A span starts when `needs-info` is added to an open
  issue. It ends when the label is removed or the issue closes. A reopen
  while the label is held starts a new span. Resolved spans are those that
  end inside the window, at full length. Open spans are those still running
  at the window's end. This is the `ownerDecisionWaits` rule, read from
  GitHub instead of the ledger. The spans, by issue: #220, #221 and #224 at
  62.6 h, #223 at 61.8 h, #794 and #798 at 16.8 h, #1638 at 0.4 h and #1497
  at 12.8 h resolved; #1505 and #1998 open. The Purpose reading adds #1505
  (85.7 h), #1998 (86.8 h) and #1540 (under 0.1 h), all resolved on
  2026-11-28.
- **Owner decision, slot and proof-to-activation waits (ledger).**
  `node skills/bin/harness.mjs flow constraint --json --since
2026-11-14T00:00:00Z --until 2026-11-28T00:00:00Z --as-of
2026-11-28T00:00:00Z`, with no `--chart-lock`. So a main-lock live run
  counts as no proof, as activation would count it without the release lock.
  This runs `ownerDecisionWaits`, `slotWaits` and `proofActivationWaits`. A
  proof starts on the day its outcome was recorded, at 00:00 UTC. Spans are
  clipped to the window's start.
- **WIP, open pull requests.** `gh pr list --state all --json
number,createdAt,closedAt`, fetched in date ranges because a search returns at
  most 1000 (1123 pull requests from #1, opened 2026-11-08). A pull request
  is open from its creation until it closes or merges. The count is taken at
  the window's end, and the peak and the time-weighted average over the
  window (the `wipOf` rule).
- **WIP per stage and send-back share.** `node skills/bin/harness.mjs flow
report --json --since 2026-11-20T00:00:00Z --until 2026-11-28T00:00:00Z
--as-of 2026-11-28T00:00:00Z`: `stages[].wip` and `sendBacksPerMergedChange.current`.
  The window starts on 2026-11-20 because session events, send-backs among
  them, start there; over all 14 days the merged changes before it would
  dilute the share.
- **Host load.** `node skills/bin/harness.mjs ledger list --kind host-sample
--since 2026-11-14T00:00:00Z --until 2026-11-28T00:00:00Z --json`: the
  `load` (1-minute) and `sessions` fields of each sample, and load over
  sessions.

**Step 1b: the capability ladder**

- [x] **The capability ladder:** a read-only `flow ladder` command (with
      `--json`, leaving `flow/report.ts` alone) prints each capability's rung
      and the rungs climbed per week, overall and per product. A rung is
      computed from GitHub for the items `CAPABILITIES.md` lists, never kept by
      hand: decided when its decision closes or an accepted ADR already
      decides it; contract when its contract pull request merges; built when
      all its implementations merge behind the flag; proven when a live
      outcome on kore-vps is recorded, or a clearance `flag activate` accepts
      for kore-vps ([Local proof clears a flag for every non-local environment](../../docs/domains/evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)); live when the flag is activated on kore-vps.
      Activation in local counts for nothing above built. `CAPABILITIES.md`
      status is checked against the computed rung. Each domain's capability
      items and status are read through the kb reader (#2369, #2177), and a
      capability's rung is computed from its GitHub facts as of a time (#2379).
      `harness flow ladder [--json] [--ledger] [--chart-lock]` merged (#2398,
      #2179). By the advisor decision on #2179, the accepted-ADR path to decided
      was not read at first; that path moved to #2414, which merged: the ladder reads
      the accepted-ADR path to decided from `decided-by` (#2564, #2414).
- [ ] Rungs a capability held on 2026-11-28 are its starting position, not
      climbs. After that a skipped rung counts once when crossed. A rung lost
      later (a revert, a flag turned off) is a **fall**, reported beside the
      climbs and never netted against them. The owner's digest embeds it.
      Climbs and falls per week merged (#2389, #2175). The flow ladder command
      merged in #2398 (#2179), and by the advisor decision on #2179 its falls
      are rungs lost between two observations plus reverts on main tied to a
      listed item. Falls from a reopened issue or a flag turned off moved to
      #2413; its reopen half was split to #2512 and merged (#2528), and the
      flag-off half stays on #2413, which [A feature flag retires after it soaks on in every environment it applies to](../../docs/domains/evidence-activation/decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md) leaves to the owner; the
      owner's digest embedding the falls is #2351.
- [x] **Time to first live capability** of the first cross-domain product, "ship an app from
      push to flag-on", counted in days from 2026-11-28 (#2130 merged), with
      no target. `flow ladder` prints it, and `firstLive` in `--json` (#2418,
      #2181). It counts whole days from #2130's merge at 2026-11-29T00:17:34Z
      (UTC) to the first
      kore-vps activation, or the days so far while none is live.
- [ ] The share of changes merged as two-way doors, the share of decisions
      closed by default, and how many of each were later reverted, by week of
      the merge or default with no cutoff. A change is reverted when a merged
      commit reverts its pull request. A defaulted decision is reverted when
      the owner's first untagged reply follows the default comment (the
      `overturnEvents` rule of `ledger/github-overturns.ts`, given the default
      command's sender line as a parameter, not a second parser), or a later
      decision on the same question supersedes it. Reverted pull requests are
      detected from merged revert commits (#2359, #2184).
      `overturnEvents` takes the default command's sender line as a parameter,
      merged (#2454, #2185). The two-way-door share is #2187 and the default
      share #2189.

### Step 2: Decision Pipeline

Grilled with the owner on 2026-11-28 (record: the plan18-decide pull
request; refinements in [Product scope and architecture reach the owner as researched, challenged briefs](../../docs/decisions/0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md)). All of it is harness, agent definitions
and GitHub: no live run on kore-vps. Its two flags are proven by a recorded
audit outcome. The order below is the build order; the seed batch runs beside
the rest once the form and the role definitions merge.

- [x] [Product scope and architecture reach the owner as researched, challenged briefs](../../docs/decisions/0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md)
      is accepted by the owner (on the merge of #2130, confirmed 2026-11-28).
- [x] A decision brief is a GitHub issue form with required fields: question,
      options, evidence links, recommendation, the four two-way-door tests as
      checkboxes, what was tried to make it reversible, what it unblocks, the
      default if agreed and its date. Label `shape:decision`. It is built as
      `.github/ISSUE_TEMPLATE/decision-brief.yml` (#2326), which also asks a
      declared category; the judge reads issue forms as developer tooling
      ([The judge precheck treats issue forms as developer tooling](../../docs/domains/factory/decisions/0196-the-judge-precheck-treats-issue-forms-as-developer-tooling.md), #2327); the glossary terms landed with #2183.
- [x] `reserved.ts` and `matcher.ts` gain `product-scope` and
      `architecture`; `decision make` refuses both. Its pull request opens
      right after the form, because the owner reviews it ([Recommended decisions go to an advisor, reserved decisions to the owner](../../docs/domains/factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md) reserves
      the list) and until it is active such briefs route as one-way doors. This is #2240. Its pull request #2357 merged on 2026-11-29 at its pinned head 92733291 with a kore-judge approval, and #2240 closed. The owner's approval is on GitHub only as a comment signed by the main session that relays the owner's reply "approve" (#2357, 2026-11-29T08:36Z), not as an owner review or an untagged owner comment, and the owner listed this item for ticking on 2026-11-29 once closed and proven. Its merge left a stale two-way-check spec that turned main red until #2485 (#2482) fixed the spec; the check itself was unchanged.
- [x] Two read-only role definitions: a researcher (Haiku, effort high) and a
      challenger (Sonnet, effort high). The rule is a different model: a
      researcher escalated to Sonnet gets Haiku challengers. Both post only
      through a harness command that writes the sender line and records the
      model; a verdict whose model equals the researcher's is refused. The
      outside-product challenger is the same definition given the context map
      and the brief, none of the domain's documents. Before Step 4 lands, both
      read the root glossary and the ADRs the question touches. The brief and
      verdict markers and the decision ledger events are fixed by the contract
      in #2345 (#2241). The researcher (Haiku, high) and challenger (Sonnet,
      high) definitions merged in #2368 (#2247), which refines [Agent roles run as Herdr panes from agent definitions](../../docs/domains/factory/decisions/0078-agent-roles-run-as-herdr-panes.md) so the
      challenger runs on Sonnet; the role guard holds both read-only (#2383,
      #2377), and the verified-model report is #2242. Session spawn verifies a
      researcher's or challenger's model before its brief (#2393, #2242).
      `decision post brief` files a brief issue under its sender line and model (#2587, #2251), and `session exec` stamps the pane's role, agent and model into its environment (#2580, #2576); `decision post verdict` records a challenger's verdict and refuses the same model or the author's session (#2593, #2252).
- [x] One unblock counter, `queue/unblock.ts`, returns the set of transitive
      dependents of an item (each once, open items only, cycle-safe), with the
      directly-ready ones apart. It stops at `edge:hot-file` edges and counts
      across products. The GitHub blocked-by reader is a separate unit. Step 3
      reuses it and adds edge kinds and weighting through its input. The
      contract and stub (#2344, #2186), the real counter (#2373, #2248) and
      its edge list from the graph reader, `queue/unblock-edges.ts` (#2396,
      #2255), are merged.
- [ ] The two-way-door test is a check, not the author's claim, behind an off
      flag. Two layers must both pass: every test ticked and the reserved
      matcher (used as a library) matching nothing but product scope or
      architecture; and a challenger verdict of two-way. An unticked test, no
      verdict, or a verdict from the author's session makes it a one-way door.
      The advisor and the challenger may escalate, never downgrade. Routes: a
      non-reserved question goes to the advisor at once ([Recommended decisions go to an advisor, reserved decisions to the owner](../../docs/domains/factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md)); a reserved
      one that research makes a two-way door gets a default and a date; the
      rest never default. The brief parser merged (#2363, #2246).
      The pure routing check merged (#2391, #2253); recording its route
      behind the off flag `decision-two-way-check` is #2254. A brief with no
      default or no default date routes one-way (#2416, #2410).
- [ ] A decision that fails the two-way-door test goes back to the researcher
      first, to find a flag, a split, a staged step or a reversible
      alternative that makes it pass. Only what still fails reaches the owner,
      and its brief says what was tried. This is #2471; the challenger definition sends a failing part back to the researcher before the owner (#2630).
- [ ] The challenger's strongest counter-argument is part of the brief, and
      a brief reaching the owner has also passed a challenger from outside the
      product. This is #2472; the challenger definition limits an outside challenge to the brief and the context map (#2630).
- [ ] The owner's untagged reply on a decision issue, through
      `ledger/github-owner-actions.ts`: `approve` or `option <X>` closes it
      and lists the issues it unblocks; `reject` closes it, lists them as
      affected and sends each direct dependent back to triage for the
      researcher to re-plan; `hold` makes it a one-way wait; other text is
      still an answer, read back by the researcher, acted on at once for a
      two-way door and only after the owner approves the reading for a
      one-way door. A question pauses the default. A tagged reply is ignored.
      The reply classifier merged (#2356, #2243); the actions are #2256 to #2259, `approve all` on #1923 is #2260, and an
      owner reopen or edit of a defaulted decision records `decision.overturned`
      (#2265).
- [ ] A new `decision inbox` harness command, run by the tick on kore-agents,
      owns two marked blocks in the pinned owner-items issue (#1923): the
      open decisions (one-way first by unblock count, oldest on ties; then
      two-way ones with their default dates) and the two-way digest. It
      refuses when the markers are missing, re-reads after writing, retries
      once and fails naming the cause. The lane coordinator keeps only its own
      `lanes-status` block; anything it finds for the owner is filed as a
      decision. `approve all` on #1923 applies to the decisions listed when
      it was written. The marked-block writer merged (#2358, #2244). The
      inbox renderer merged (#2386, #2249), and the decision-inbox,
      two-way-digest and lanes-status markers were added to #1923 on
      2026-11-29 (#2245); the command is #2262. An integration test runs the
      brief parser, the two-way check, the unblock counter and the inbox
      renderer together, merged (#2404, #2267). The kore-agents tick that runs
      decision answer, inbox and default is #2266.
- [ ] The two-way digest lists every decision that defaulted and every pull
      request merged without an owner approval, tagged with its pattern, from
      the owner's last untagged comment on #1923 (at least 7 days), marking
      any later overturned or reverted, each linking its evidence (the pull
      request until Step 7). It keeps to about 50 lines with counts by product
      and pattern; a read-only `decision two-way-digest --since <date>
[--json]` renders any window. It never truncates silently and sends no
      notification. The digest renderer merged (#2378, #2250); the
      `two-way-digest` command is #2261.
- [ ] A new `decision default` harness command closes each two-way decision
      whose date passed with no owner reply, after re-checking it against
      main, and records `decision.defaulted`. A default only closes the
      decision: it never turns a flag on, merges or runs anything live. An
      owner reopen counts as a revert. It ships behind an off flag in audit
      mode, posting "would default"; the period is one constant, 24 hours,
      which the owner set on 2026-11-29 in place of the 72-hour placeholder,
      because #2275's audit window cannot close until a full period has passed
      (#2276, #2263). The pure default-on-silence rule merged (#2397, #2263);
      the command in audit is #2264.
- [ ] Activation, the owner's act, one flag at a time: the check flag after an
      audit outcome comparing its verdicts with the challengers', then the
      default flag after an audit window with at least a few "would default"
      events. The check and default pull requests say `Refs`, not `Closes`.
      The owner pre-approved both activations on 2026-11-28, in local only:
      `decision-two-way-check` once #2273's audit outcome passes and #2240
      merges (#2274), then `decision-default-on-silence` once #2274 is on and
      #2275 passes, with the default period set at 24 hours by the owner on
      2026-11-29, in place of 72 (#2276, #2263). The audit outcomes are #2273 and #2275; the
      owner's activations #2274 and #2276.
      Only `harness flag activate` turns them on; a failed or missing outcome
      means no activation.
- [ ] Seed batch, briefs only, never named with the unbought domain: #2115
      first (its eight dependents build now behind off flags against a local
      S3-compatible stand-in, and only their proofs wait; the backup target
      before the domain), then kore-vps access for kore-agents (filed first,
      as a scoped revocable identity the owner creates), #1485, #1565 and
      #1594. Done when all five are posted and challenged with what was tried;
      each owner wait is recorded as an open span. A paused item gets its
      brief, but no build tickets until paused is lifted. Until the default
      flag is on, no seed brief defaults. The five briefs are #2268 to #2272, in the order
      above.

### Step 3: Dependency-Shaped Work

- [x] [Work is shaped as decision, contract, flagged implementation, live proof and activation](../../docs/decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)
      is accepted by the owner (accepted with #2130's merge).
- [ ] `bd-sync.py` and the lane protocol are versioned in the repository and
      installed by the `agents` role, instead of living only on kore-agents.
      `bd-sync.py` becomes `harness lanes sync` (#2325, #2340); the shadow diff
      on kore-agents is recorded on #2178 (main b5d542e7), and its one
      difference is #2349, which blocks the cutover #2182; the protocol move is
      #2170 and the `agents` role install #2180. The lane protocol moved to
      `docs/agents/lanes.md` (#2371, #2170). Update: the shadow diff's one
      difference was fixed in #2382 (#2349), so the cutover #2182 waited only
      on the `agents` role install #2180. Update: #2180 is closed, and #2419
      (merged) installs the lanes' tooling from the agents role, so the cutover
      #2182 remains open. Update: `lanes sync` closes a GitHub-closed item even
      when its bd mirror is blocked (#2468, #2462), and ends each pass with the
      whole-graph check's report (#2457, #2202). The cutover #2182 is now
      labelled ready-for-human: it is a kore-agents host change the owner
      applies.
- [x] Shape labels (`shape:decision`, `shape:contract`, `shape:impl`,
      `shape:live-proof`, `shape:activation`, `shape:dev-tooling`), a
      `## Files` section in every ticket, and `edge:hot-file` on blocked-by
      links that exist only because two tickets share a file. The six shape
      labels, `edge:hot-file` and the `## Files` convention landed in #2322
      (#2168), and #2154's sub-issues carry them; the other open tickets were backfilled (#2515, #2353), with the exemptions recorded in `docs/agents/shape-backfill-2026-11-29.md`.
- [x] A new `queue lanes-ready` harness command (per lane) sorts ready items by priority,
      then unblock count, then age, without rewriting bd priorities. Built in
      #2361 (#2207): it places items by `lanes sync`'s lane rule and reads the
      unblock count from the #2344 stub until #2248 lands.
- [x] A new `plan graph-check` harness command (per feature) reports the critical path and
      cycles, and fails on a decision without a brief, an owner action with
      dependents, a ticket without a shape, an activation without a live-proof
      blocker, and two unblocked tickets sharing a file with no edge. The work
      graph model and its GitHub reader merged (#2329, #2342); the first rules
      (cycles, critical path, shape, activation, decision and owner action)
      merged in #2385 (#2191). The shared-file and cross-product build-edge
      rules merged (#2395, #2194); the command merged in #2411 (#2196). Over the whole open graph it runs in
      audit mode with `graph-check --all` (#2447, #2200); registering that
      guardrail in the inventory in audit is a follow-up (#2455, open). The shape rule skips open spec issues (#2579, #2531).
- [ ] Every dependency edge says whether it is **needed to build** or **needed
      to prove**. A build that only needs a contract proceeds against a stub
      behind a flag; only its proof waits. #2115's eight dependents are the
      first case. By the graph grilling, the edge kind follows the blocked
      ticket's shape (see Graph and running decisions); rewiring #2115's
      dependents to a stub is #2219.
- [x] A request between products carries a **contract test** at the boundary,
      written by the requester and passing in the provider's lane before the
      request closes. The convention is `docs/agents/contract-tests.md`
      (#2409, #2172): the requester owns the test under
      `tools/<pkg>/integration/contracts/<requester>/` for TypeScript surfaces,
      or as a render-only byte-identical test for charts and manifests; the
      provider runs it locally as evidence and never edits it; it is not a CI
      gate.
- [ ] A repo skill, `plan-feature`, builds a feature's whole chain and runs
      `graph-check` before anything is filed. This is #2204; its pull request
      #2448 is open.
- [ ] Trial on the backup domain: one decision (what makes a backup
      restorable), one contract, about 10 implementations in parallel, two
      live proofs. Expected: depth 5 → 3, parallel items 2–5 → about 10, live
      gates 3 → 2. The tickets are the before snapshot #2216, the reshape
      #2218, the stub rewire #2219, the trial decision #2220, the measurement
      #2214 (`graph-check --measure` prints the three numbers and the gate,
      merged in #2461) and the after-measurement and relaunch gate #2221.

### Step 4: Product Map and Domain Charters

Grilled with the owner's answerer on 2026-11-28; refinements are in
[Each domain keeps its own charter, capabilities, glossary and ADRs](../../docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md).
No step here needs a live run; every check runs locally.

- [x] The owner settles the domain map decisions (2026-11-28).
- [x] `docs/domains/context-map.md`: the domains with their slugs, the
      cross-domain products and the glue and end-to-end specs each owns, how
      they depend on each other, shared terms, and terms that mean different
      things in different domains. It adds **dormant domains**: areas with
      accepted ADRs but no open work (telemetry, identity, policy, the local
      environment, the CLI and others), found by grouping capabilities and
      checked by a challenger. A dormant domain that claims code or a
      capability one of the 16 owns goes to the owner as a brief. Built in
      #2328 with 16 domains, 8 dormant domains (telemetry, identity, policy,
      portal, data-services, local-environment, cli, catalog-engine) and 5
      cross-domain products; the challenger's sign-off is in #2328. No dormant
      domain claims code or a capability of the 16, so there is no owner brief;
      the dormant domains' charters are follow-ups under the charter item below (#2332 to #2339).
- [ ] One agent per domain drafts `docs/domains/<domain>/CHARTER.md` (what it
      offers and refuses, invariants, owned code as `owns:` globs in its front
      matter), `CAPABILITIES.md` and `GLOSSARY.md`. A charter that only
      describes merges as a two-way door: every invariant cites an accepted
      ADR or AGENTS.md rule, every capability is covered by its offer or is a
      filed request, and a challenger from another product signs off.
      Refusals read "does not offer X today"; only a line that drops a filed
      item or argues for a permanent "never" goes to the owner, in one batched
      brief. Moving owned code between two merged charters is architecture.
      One charter ticket per domain, 24 with the dormant ones (#2287 to #2302,
      #2332 to #2339). Charters merged so far: App flags (#2497, #2289), App release pipeline (#2501, #2288), Database change safety (#2507, #2291), Mesh and network security (#2510, #2302), Kore CLI (#2523, #2338), Platform releases (#2530, #2295), Signals and alerts (#2546, #2300), Name serving (#2552, #2298), Evidence and activation (#2562, #2296), Data protection and recovery (#2574, #2297), Secrets (#2590, #2293), Host and node (#2598, #2294), Suborg tenancy (#2597, #2292) and Golden-path app kit (#2623, #2290). The batched owner brief is #2306.
- [x] `CAPABILITIES.md` front matter is JSON-compatible YAML: a
      `capabilities:` list of `id` (unique across domains), `title`, `status`
      (`decided`, `contract`, `built`, `proven`, `live`), `flag` (or `none`
      with a reason), `products`, `items` and `environments`. A harness command
      writes `status` from evidence, never by hand; `proven` and `live` come
      only from a kore-vps outcome or `flag.activated`, so a capability working
      only in local starts as `built`. `flag: none` takes a required
      `flag-reason`, and `environments` is a flow map from environment name to
      its activation evidence ([Each domain keeps its own charter, capabilities, glossary and ADRs](../../docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md) Refinements, 2026-11-29; parser in
      #2343, #2278); the status command merged in #2374 (#2281); the check that `CAPABILITIES.md`
      matches it is #2282, delivered by #2909: kb-check compares each status with the
      status command, its CI token and no-ledger rules are [Each domain keeps its own charter, capabilities, glossary and ADRs](../../docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)'s 2026-12-01 refinement.
- [x] Every open issue carries exactly one `product-<slug>` label, applied by
      script from the context map, then by the domain researcher. Ideas and
      paused items are labelled; specs and plan rollups are exempt.
      `product-none` with a reason is a temporary audit finding: #1566 and
      #1546 both started with it, and only #1546 keeps it; owner actions such as #2115 are `shape:decision` items. #1501
      and #1585 close as decided. The labelling script merged (#2456, #2283), the remaining placements were
      applied (#2285), and the audit merged (#2475, #2284): `products check`
      reported 0 findings over 357 open issues, 52 exempt, on 2026-11-29. #1501
      and #1585 are closed. #1546 keeps `product-none` with a reason, the one recorded exception; #1566 now carries `product-evidence-activation`, and #2115, an owner decision (`shape:decision`), carries `product-data-protection`.
- [ ] A cross-domain ticket is split by keeping the original as the
      integration ticket and filing each domain's part as a capability request
      that blocks it. Open pull requests that say `Closes` the original switch
      to `Refs` first; PR #2126 is split or narrowed by its lane. PR #2126
      merged on 2026-11-28 as two idea records saying `Refs` #1540 and #1541,
      so nothing is left to split there; the splits are #2303, #2304 and #2305.
- [ ] Checks, run locally: two charters owning one file fails; an unowned
      tracked file, a code domain straddling two domains, an unlabelled open
      issue and a pull request touching paths outside its product are audit
      findings; every capability names its flag and products; every term is
      defined once per domain; `CAPABILITIES.md` matches the status command.
      kb-check fails on overlapping `owns:` and warns on unowned files and
      straddling code domains (#2366, #2279); a capability's missing flag or
      products and a term defined twice in one glossary are reported (#2490,
      #2280), and the open-issue product label audit merged (#2475, #2284);
      `CAPABILITIES.md` matching the status command is #2282, delivered by #2909, pull requests
      touching paths outside their product #2286, and surfacing malformed
      charter and capability front matter #2370.

### Step 5: Domain Documents Move

[Each domain keeps its own charter, capabilities, glossary and ADRs](../../docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)
moves each domain's ADRs into `docs/domains/<domain>/decisions/`. There are
189 ADR files, 644 source files with a `// Docs: docs/decisions/…` header,
and the harness `adr` domain, flag verdict code, `write-adr` and four agent
definitions hard-code `docs/decisions`, so the move is expand, move, contract.
Each move rewrites many files, so the steps form one chain of `edge:hot-file`
links and run one batch at a time; a conflicting move pull request is regenerated
from main by its script, never rebased by hand, and lands through
`harness judge merge` until the merge queue exists.

- [x] **Expand, first:** a script turns every code header that links an ADR
      into `// ADR: NNNN`, and the kb upward-link finding resolves the number
      in either folder and fails on an unknown one. `Docs:` and `Plan:` keep
      paths. kb-check resolves a bare `ADR: NNNN` code marker in either folder
      (#2394, #2309); converting the code headers to `// ADR: NNNN` runs in five batches under #2310, declared expand-contract by the decision on #2310: all five merged: `tools/harness` (#2479), `tools/kore/src/platform` (#2503), `tools/kore/src/config` (#2504), `tools/kore/integration` (#2513) and the rest of `tools/kore/src` (#2516).
- [ ] **Expand:** the harness, `write-adr`, the flag verdict code and the agent
      definitions find ADR `NNNN` by number in `docs/decisions/` or
      `docs/domains/*/decisions/`, and a command prints an ADR's path from its
      number. Nothing moves. Finding an ADR by number in either folder merged
      (#2347, #2307); the `adr show` command merged (#2476, #2308). Harness callers finding and numbering ADRs in every decisions folder merged (#2541, #2311); the agent definitions, PR template and skills are #2312.
- [ ] `write-adr` takes a domain and writes into its folder once that domain's
      charter has merged, else at the root. Numbers stay global. (#2313)
- [ ] **Classify:** one list maps every ADR number to a domain or to
      platform, checked by a challenger, after the context map. Platform-wide
      means it sets a rule for the whole repository or factory or binds three
      or more domains; otherwise the ADR goes to the domain that owns the
      resource it decides. Superseded ADRs move with their domain. The list
      becomes `docs/decisions/moved.md`. The classification list merged: every
      ADR number maps to a domain or to platform (#2372, #2314); the
      move chain is filed as #2421 to #2445 (the tracer is App flags, #2421;
      Factory delivery loop goes last, #2445), and #2314 is still open.
- [ ] **Move,** in batches of up to five domains per pull request, each domain
      by an idempotent script (`harness adr move <slug>`), after that domain's
      charter merges: `git mv` the ADRs, rewrite every Markdown link, regenerate
      `docs/index.md`. A second run of the script changes nothing. The batch
      order is the chain order, the tracer first and the largest last. The
      script fails on an ADR missing from the list, and a check fails on any link
      that no longer resolves. This batching is the owner's decision of
      2026-11-30. The move script merged (#2565, #2315); the tracer, App flags,
      moved its ADR into its domain and split its terms (#2600, #2421), followed by
      App release pipeline (#2626, #2422). The batch of Database change safety,
      Mesh and network security, Kore CLI and Platform releases is one pull
      request for #2423, #2424, #2426 and #2427. The batch of Signals and
      alerts, Name serving, Evidence and activation and Data protection and
      recovery is one pull request for #2428, #2429, #2430 and #2431.
- [ ] The root `GLOSSARY.md` becomes the context map's term index; domain
      terms move to their domain glossary. A term with one meaning used by
      several domains is defined once as a shared term; one with different
      meanings is listed as a pair. Only a recommended merge of two
      definitions goes to the owner, batched per move. (#2318) Each domain glossary is the authority for its own terms, and the root `GLOSSARY.md` is aligned to them, never the other way round (owner, 2026-11-29, quoted on [#2318](https://github.com/corekraft/kore/issues/2318#issuecomment-7263250043)). The root glossary as an index and the split of the merged Soak window entry are on #2318; the missing two-meaning words (soak window, release, rollout, manifest) are on [#2573](https://github.com/corekraft/kore/issues/2573#issuecomment-7263250346). This refines [Each domain keeps its own charter, capabilities, glossary and ADRs](../../docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)'s glossary rules without changing its decision.
- [ ] **Contract:** the link rewrite runs on main, no open pull request still
      links an old path, then the fallback is removed. Every ADR left at the
      root carries `scope: platform`, and a check refuses one without it.
      `docs/agents/domain.md` describes the multi-context layout. The contract is
      #2316, `scope: platform` with its check #2317, and `docs/agents/domain.md`
      #2318.

### Step 6: Product Lanes Run

- [x] [Lanes are products built from capabilities](../../docs/decisions/0190-lanes-are-products-built-from-capabilities.md)
      and [Live proofs run on kore-vps, top cross-domain products first](../../docs/decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md)
      are accepted by the owner (accepted with #2130's merge).
- [x] The owner ranks the products and capabilities once; computed priority,
      expedite and standard classes follow from it (see Coordination). The
      owner ranked on #2226 (2026-11-28), by value: ship an app from push to
      flag-on 13, urgent; rebuild the box 8; names serve on vps 5; host
      maintenance with no hand 3; a suborg is a safe sandbox 2; all others
      normal, and capabilities take their product's value. `plan ranking record`
      writes the file once #2224 posts the item.
      The ranking file contract and schema check merged (#2387, #2223);
      `plan ranking-ask` merged (#2525, #2224), named with a hyphen where the plan said `plan ranking ask`; `plan ranking record` merged (#2561, #2225).
      `lanes-ready` computes class and score from the product ranking, merged
      (#2402, #2227). The ranking file `docs/domains/ranking.yaml` merged in #2601 (#2226): it was written by the functions `plan ranking record` uses, from the owner's decision on #2226 as relayed on 2026-11-28, so `plan ranking-ask` was not run and nothing was posted to #1923. This differs from the graph decision below that the file is written only from the owner's untagged reply.
- [ ] Each product has a standing lead only while it has ready work. Its
      researcher, challenger and judge are spawned on demand and load the
      domain's documents; expertise lives in the documents. (#2352) `lanes sync` proposes stopping a product lead whose product has no ready work, and a researcher, challenger or judge spawned for a labelled item gets that product's charter, capabilities and glossary in its brief (#2549, #2352). The box stays open until the lanes run as product leads (#2235).
- [ ] The flow limits are enforced, and landing goes through a merge queue. Flow
      limits reported by `lanes-ready` in audit merged (#2492, #2228); the merge queue
      planner merged (#2540, #2229); `queue merge` lands approved pull requests one at a time through `judge merge` (#2550, #2230). The limits are still reported in audit; enforcing them is a guardrail mode change that needs the owner (see Graph and running decisions), so the box stays open.
- [ ] The CI `check` runs fast on each pull request (typecheck, lint, related tests), and `full.yml` runs the full suites and coverage once per landing, dispatched by `queue merge` for the head commit (owner, 2026-11-28, PR #2237; #2238).
- [ ] Live proofs move to kore-vps, rehearsed locally first, top cross-domain products first,
      two or three flags per bring-up. The off-render comparison and rehearsal
      record merged (#2350, #2209); the `proof rehearse` command merged (#2480, #2210). `proof rehearse` renders without a
      cluster through `kore platform render --offline`, split from #2210 by the
      advisor and merged in #2466 (#2446). Coordinator slot ordering of rehearsed flags merged (#2542, #2213),
      and the first proof through the kore-vps path, with the AGENTS.md wording
      change, is #2233.
- [ ] Working ahead and resume state, as in Coordination. `plan resume` is
      #2231, and the inbox re-check of a brief prepared ahead #2232.
- [ ] The lanes relaunch as product lanes from the context map, staggered.
      `lanes sync` proposing the next product lead merged (#2511, #2234), and the relaunch
      #2235.

### Step 7: Evidence on Every Pull Request

[Every pull request carries evidence tied to its head commit](../../docs/decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md)
makes evidence the reason a two-way door can merge without the owner. It starts
beside Step 1a. Until shape labels exist (Step 3), the evidence profile comes
from the safety pattern. Every item is harness dev tooling: a two-way door
that needs no kore-vps run. The owner's only touch is the last item.

- [ ] A pull request body has an `## Evidence` section with three parts, sized
      to the ticket's shape, each present or skipped by a stated line the judge
      checks, never silently absent:
  - **Run:** the change exercised, with its real output: a command or test
    run, or a rendered diff. Screenshots are not evidence for now.
  - **Diagram:** what changed and where it sits, as Mermaid in the body,
    before and after when the shape of a flow changes. Required for code;
    unparsed, since a parser would be a new dependency.
  - **Proof:** the tests that assert the guarantee (named, and failing without
    the change), and for a live-proof ticket the recorded outcome on kore-vps.
- [x] By profile (the shape label, else the safety pattern): a contract shows
      a byte-identical render (every environment overlay it touches rendered
      at the merge base and at the head by the existing render path, the Run
      showing an empty diff); an implementation shows its tests and a run with
      the flag on as rendered output or an integration test, never a cluster; a
      live proof shows its recorded outcome; a decision links its brief; a
      docs-only change shows `kb-check` and states its diagram skip unless it
      changes a structure or a flow. Profile selection merged in #2380. The docs-only profile, a `kb-check` Run and a stated Diagram skip, merged (#2477, #2405); the contract render (#2491, #2198) and the live-proof Proof (#2519, #2199) merged with `pr evidence`.
- [x] A new `pr evidence` harness command makes the section locally for the head commit. It
      runs the commands the writer names (`--run`, repeatable) itself in a
      clean checkout of the head, refusing any that reaches a cluster or that
      the guard would refuse; cuts each output to its last 60 lines, with the
      full output in a collapsed block when it fits; runs the named tests at
      the merge base with only the test files applied and shows their failure
      output (a failure only from a missing import or module is marked as not
      enough); refuses to post output the secret scan flags; and posts the
      commit status `kore/evidence` on the head SHA with a digest of exactly
      what the section shows. `kore/evidence` is not a required check on main.
      `harness pr evidence <pr> --run <command>` writes the Run part (#2320,
      #2192); the kore/evidence status merged (#2348, #2193), and named tests
      are run at the merge base with `--test` (#2362, #2195); the profile
      choice and the Diagram part or its stated skip merged (#2380, #2197);
      the end-to-end integration test merged (#2460, #2201); the contract
      render merged (#2491, #2198); the live-proof Proof part merged (#2519, #2199). All its tickets are closed.
- [x] `pr open` runs `pr evidence` after the first push, and `pr check`
      reports missing or stale evidence after every push, as a warning while
      in audit. Pull requests open before the tool lands are not backfilled.
      `harness pr open --run <command>` runs `pr evidence` once the pull request
      opens, and the writer definition reruns it after each push (#2360,
      #2203); `pr check` warns `evidence-missing` or `evidence-stale` (#2365,
      #2205).
- [ ] The judge checklist gains `judge-evidence`, in audit, with the
      AGENTS.md line below landing beside it or right after: it would refuse a
      pull request whose evidence is missing, stale or does not match its
      profile, and writes each would-refuse, and each would-pass with evidence
      missing, as a ledger event. It is filed as a harness idea whose primary
      metric is false refusals, judged by the advisor on each would-refuse.
      The checklist item with the `evidence.would-refuse` and
      `evidence.would-pass-missing` ledger events merged (#2399, #2206), and
      the AGENTS.md line and harness idea 0099 merged (#2403, #2208), and idea
      0099's outcome is recorded as confirmed (#2608, #2208). Measuring
      its false refusals and would-pass-missing count in the flow report and
      outcome summary moved to #2406 by the advisor decision on #2208. This
      item stays open until #2406 lands.
- [x] A guard hook refuses a `kore/evidence` status posted any other way, in
      audit. It and `judge-evidence` both edit the guardrail inventory, so
      they are one ticket or linked by `edge:hot-file`. Merged in #2451 (#2211), in audit.
- [ ] AGENTS.md § Changes gains one line for the rule, _Audited:
      `judge-evidence`_, becoming _Enforced_ in the change that records the
      activation. The line landed in § Changes marked _Audited:
      `judge-evidence`_ (#2403, #2208); it becomes _Enforced_ with the
      activation (#2217). This item stays open.
- [ ] After 20 consecutive audited pull requests whose would-refuses, if any,
      the advisor all confirmed as real (a pull request with none counts), both guardrails are filed with `guardrail request` as
      one batch in the decision inbox (Step 2); the owner's one `approve all`
      runs `guardrail activate` for each. The owner pre-approved `approve all`
      for both evidence guardrails on 2026-11-28, effective once #2215 closes on
      its proof; if it fails nothing is activated (#2217). The audit gate passed:
      after the last false refusal (#2566), 20 consecutive audited pull requests
      recorded no would-refuse (#2608, #2212). The guardrail request batch is
      #2215.
- [ ] The owner's digest links each merged change's evidence, so the owner can
      look without being asked.

## Decided by the Owner (2026-11-28)

- Two-way doors merge without the owner and gather outcomes; decisions on a
  two-way door take their default on silence. This reverses the earlier
  proposal of no consent by silence.
- Products compete for resources by computed priority.
- "Outcome" keeps its glossary meaning, the observed result that closes an
  idea. A ranked end-to-end result is a cross-domain product, never an
  outcome (owner, 2026-11-28, from the graph grilling).
- The CI `check` stays a required check and runs less instead: a fast set
  (typecheck and related tests) on each pull request. The full suites and
  coverage run in `full.yml`, once per landing in the merge queue, which keeps
  the gate on the head commit independent of the author, as the two-way-door
  test needs (owner, 2026-11-28, from the graph grilling).
- The end of the chain is focused: proof slots and activation go to the top
  one or two cross-domain products first.
- Live proofs run on kore-vps.
- Dependencies split into needed-to-build and needed-to-prove, with contract
  tests between products.
- Working ahead is wanted.
- Progress is measured by the capability ladder and time to first live
  capability, since no capability is finished yet.
- Every pull request carries evidence: the thing run, a diagram and proofs.

### Domain map decisions (owner, 2026-11-28, on recommendation)

- The three merges stand: images (trust with supply), host and node
  (resilience with the vps host), and evidence and activation with flag
  governance.
- Names are two domains: name serving, and names and certificates.
- #1524 stays in Evidence and activation; #1585 closes as its duplicate.
- Rebuild the box and host maintenance are two cross-domain products.
- Mesh and network security becomes domain 16. It owns the scrape-bypass
  trade-off (#2118, PR #2127) and ambient enrollment; Signals and alerts files
  requests against it.
- Architecture means a new dependency or external service, superseding an
  accepted ADR, or a change of who owns a resource.
- Tests run locally, not in CI, which is paid: unit and integration tests,
  checks and rendering run on the agents' hosts, and only live runs go to
  kore-vps. Writers move off kore-agents if it runs out of room.
- A one-way door is first researched for a way to make it a two-way door
  before it reaches the owner.
- Also as recommended: one maintenance window owned by Host and node (closing
  #1501); Signals and alerts owns the alert contract; Secrets owns token
  rotation; the golden-path kit is its own domain; #1556 lands before #1568;
  bd's events journal stays off; activation is reported for local and kore-vps
  separately.

### Graph and running decisions (2026-11-28, grilling)

Answered for the owner by the graph answerer from this plan, its ADRs and the
owner's notes; none needed the owner. The full record, with each answer's
grounding, is the graph grilling record.

- **Order.** Step 3 is phase A and needs no other step's output; Step 6 is
  phase B and needs the context map and `product-*` labels (Step 4) and the
  baseline (Step 1). The kore-vps proof path (rehearsal first) needs no other
  step and starts in phase A. `lanes-ready` builds against a stub of Step 2's
  unblock counter; whichever lands first builds the real one.
- **The backup trial gates the relaunch** on its graph and build stage, not
  on its live proofs: lanes relaunch as products only if the trial meets at
  least two of chain depth 5 → 3, about 10 parallel items, and live gates
  3 → 2.
- **Edge kind follows the blocked ticket's shape:** an edge into a live-proof
  or activation ticket is needed-to-prove, any other is needed-to-build.
  `graph-check` fails an implementation blocked by another product's
  implementation, live proof or owner action; an `edge:hot-file` edge between
  two implementations of one product is legal.
- **Contract tests** are owned by the requester, in the integration tier under
  `tools/<pkg>/integration/contracts/<requester>/` (#2409) (or render-only for
  charts and manifests), run by the provider locally as evidence, never a CI
  gate.
- **`bd-sync.py` becomes a harness command,** `lanes sync`, placing items by
  label, with `PROTOCOL.md` moved to `docs/agents/lanes.md`. It runs as a
  dry-run shadow beside the live script, diffing bd writes, before the
  cutover, which applies the `agents` role on kore-agents.
- **The merge queue is the harness's,** serialized through `judge merge`, in
  computed-priority order; merging main in makes a new head whose evidence is
  regenerated. GitHub's merge queue would re-run paid CI.
- **A kore-vps proof clears non-local environments only;** `local` keeps its
  own recorded local run (owner's machine, never the agents' host).
- **Proofs leave the live platform** at the first of: a real app's flag on
  kore-vps, data there that git, GHCR or a backup cannot recreate, or a public
  name or certificate served from it. The rehearsal k3s is built ahead,
  behind a flag.
- **Provisional limits:** at most 6 dark, unproven flags (until Step 1 measures
  weekly proof capacity, then 1.5 times it) and 4 approved but unlanded pull
  requests, in audit mode first. Enforcing them is a guardrail mode change,
  so it goes through `guardrail request` and `guardrail activate` with the
  owner's approval and the audit data.
- **The ranking** is a repository file in JSON-compatible YAML: each
  cross-domain product and capability with a value of 1, 2, 3, 5, 8 or 13 and a
  time-criticality of normal (×1) or urgent (×2). It is asked once as a decision
  item in the owner-items inbox, the owner ranks the five cross-domain products
  and capabilities, capabilities inherit their product's value unless
  overridden, and a harness command writes the file only from the owner's
  untagged reply. It never defaults on silence. The first ranking file was written from the owner's decision relayed on #2226 rather than an untagged reply on #1923 (#2601); see Step 6. A capability that serves exactly one ranked product is pre-filled with that product's rank, so a new charter capability of that kind needs its entry in `docs/domains/ranking.yaml` in the same PR: `kb-check --strict`, which full.yml static-checks runs, dispatched once per landing by harness queue merge, fails the charter PR without it (#2613). An owner's override sets a different value on that entry, and the check never fails an override; the release gate's spec still reads each such entry as its product's rank.
- **Computed priority** is the sum of value × time-criticality over every
  ranked cross-domain product or capability an item transitively unblocks,
  divided by its own size, which is 1 for every ticket. `lanes-ready` sorts by
  class (expedite, standard), then that score, then unblock count, then age,
  computed on read and never written to bd; before a ranking exists it falls
  back to bd priority.
- **The backup trial** reshapes the backup tickets in place (shapes, `## Files`,
  splits, #2115's dependents rewired to a stub) after its "before" depth,
  parallel items and live gates are recorded. They stay in the backup lane;
  the `plan18-graph` lane owns the tooling and one measurement ticket. The
  trial's decision goes through Step 2's pipeline.
- **`graph-check`** fails per feature, and `plan-feature` runs it before any
  issue is created or edited. Over the whole open graph it runs each sync in
  report-only mode; unshaped legacy items are reported until Step 4's
  labelling pass backfills their shapes. Switching that pass to fail is a
  guardrail mode change.
- **`proof rehearse <flag>`** runs the flag's unit and integration tests at the
  head commit and renders it off and on, writing Step 7 evidence. The flag-off
  render matches main's except for the field values two renders of main vary
  in, which are left out and not checked ([Live proofs run on kore-vps, top cross-domain products first](../../docs/decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md),
  refinement of 2026-12-05, recording advisor decision proof-comparison-design).
  No kore-vps slot without a passing rehearsal at the same head. Flags share a
  bring-up only if their chains share no file and no edge and their rendered
  objects (kind, namespace, name) are disjoint.
- **Resume state** is one `## Resume` comment per issue, written by a harness
  command, holding the main commit it was checked against. A brief prepared
  ahead is re-checked against main when it enters the inbox. Work prepared
  ahead opens no pull request, so it counts toward no limit.
- **The relaunch** starts leads for products with ready work in
  computed-priority order, the top cross-domain product's chain and factory
  first, one per sync pass, each with its own saved Herdr space. A load of 8
  only pauses between starts; load that stays high is a capacity item (writers
  move off kore-agents), never a standing governor. A topic lane stops once every
  item it held is labelled and picked up by its product.
- **Live runs:** only the first proof through the kore-vps path, the top
  cross-domain product's first flag, which carries the AGENTS.md wording
  change. Everything else in Steps 3 and 6 is developer tooling and merges on
  local unit proof and evidence; the `agents` role cutover is a kore-agents
  host change after the shadow diff.

## Next

**On hold (2026-12-01).** The owner put the lanes on hold for
the [Capability Tiers Plan](19-capability-tiers.md), which works the backlog by capability tier;
every ticket outside a tier is paused. Resume once the [Capability Tiers Plan](19-capability-tiers.md) is done.

**Accepted (2026-11-28).** The owner merged #2130 and accepted [Lanes are products built from capabilities](../../docs/decisions/0190-lanes-are-products-built-from-capabilities.md), [Product scope and architecture reach the owner as researched, challenged briefs](../../docs/decisions/0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md), [Work is shaped as decision, contract, flagged implementation, live proof and activation](../../docs/decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md), [Each domain keeps its own charter, capabilities, glossary and ADRs](../../docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md), [Live proofs run on kore-vps, top cross-domain products first](../../docs/decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md) and [Every pull request carries evidence tied to its head commit](../../docs/decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md). Each topic was grilled into a spec with tickets for the this plan lanes on
kore-agents: measure (Steps 1 and 7, #2156), graph (Steps 3 and 6, #2154),
domains (Steps 4 and 5, #2157) and decide (Step 2).

## Done When

Every open item belongs to one product; the first cross-domain product has a live
capability; two-way doors merge on their evidence without the owner, and only
one-way doors reach the owner as researched, challenged briefs; and the
capability ladder climbs every week against the Step 1 baseline.
