---
status: active
summary: Accepted 2026-12-01. Work the open backlog in tiers ranked from docs/domains/ranking.yaml (value times two when urgent), labelled tier:0 to tier:4 on GitHub, then the backlog tiers tier:5 to tier:10 added 2026-12-02; every other open ticket is paused, and plan 18's lanes are on hold until the tiers clear.
last-verified: 2026-12-03
---

# Capability Tiers Plan

## Purpose

On 2026-12-01 the backlog held 320 open issues across 16 domains, five dormant
domains and the factory. About 120 were paused or held behind `horizon:then`,
and the plan 18 lanes worked whatever their product's queue offered, so the
capabilities the owner ranked highest were not the ones moving.

This plan puts the plan 18 lanes on hold and works the backlog by tier. A tier
is a set of capabilities with the same computed priority: each capability's
value in [`docs/domains/ranking.yaml`](../../docs/domains/ranking.yaml),
doubled when its time criticality is urgent (`tools/harness/src/plan/ranking.ts`).
The owner agreed the tiering on 2026-12-01.

## Who Does What

- **The building agent** is one `product-lead` session on kore-agents
  (`hc run claude --agent product-lead`). It works the queue below, starts one
  `writer` at a time for a ticket and a `judge` for each pull request through
  `harness session spawn`, and starts the researchers and challengers of the
  owner-item route. It never edits a file and never runs anything live.
- **The live runner** is one session on kore-agents that only runs live runs,
  one at a time ([ADR 0194, refinement of 2026-12-01](../../docs/decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md)).
- **The owner** answers only what reaches #1923 as a one-way door.

## The Rules

- **Labels are the plan's state.** Each tier ticket carries exactly one of
  `tier:0` to `tier:10`. Every other open ticket carries `paused`, except #1923,
  the owner's decision inbox. A tier ticket carries neither `paused` nor
  `horizon:then`; the relabel removed them on 2026-12-01.
- **The queue is the order.** Take the first open item of the highest tier's
  queue below. A tier's queue was built by wave (dependency level), then by
  issue number; do not re-sort it.
- **A ticket is not agent work** when it carries `ready-for-human`,
  `needs-info`, `shape:live-proof` or `live-proof`, is assigned to someone, or
  its last comment waits on a person. Skip it and route it: a person's item
  goes the owner-item route, a live run goes to the live runner.
- **When the next item cannot start,** read
  `gh api repos/corekraft/kore/issues/<n>/dependencies/blocked_by` and the
  body, then take the next item. Never stop the queue for one item.
  - Blocked: add the missing native blocked-by edge and comment
    `blocked by #m (plan 19)`.
  - An owner wait or a live run: route it as below, and move it to the
    matching list in the next recompute.
  - The wrong tier: comment why and leave the label; only the owner re-tiers.
  - Sent back three times by the judge: stop it, comment why.
- **An item is done for the queue** when its pull request is approved and
  handed to `harness queue merge`, when its decision is recorded, or when it
  is parked with a reason in a comment. A pull request that needs a live run
  before merge (a cluster-facing `no-behaviour-change`) is parked with the
  `live-proof` label; its merge follows the runner's recorded outcome.
- **Owner items reach the owner only as one-way doors.** This route applies to
  each item in an "Owner items" list and to each `shape:decision` queue item
  with no recorded decision:
  1. Spawn a `researcher`; it files its brief with `harness decision post`.
  2. Spawn a `challenger` on a different model, and one from outside the
     ticket's product; each posts its verdict with `harness decision post`.
     The challenger asks whether the item is a two-way door.
  3. If it is not, the researcher works out how to make it a two-way door and
     the challengers test that again.
  4. A two-way door, first time or made so, is recorded: `harness decision
default` closes it once its default date passes, or `harness decision
make` while `decision-default-on-silence` is off. Its dependents join the
     queue at the next recompute.
  5. Only an item that stays a one-way door reaches the owner, listed in #1923
     by `harness decision inbox`; act on the reply with `harness decision answer`.

  A `shape:decision` item that already carries a recorded decision is build
  work: land what the decision says.

- **Live runs go through one runner,** one at a time, on kore-agents until
  kore-vps accepts deploys (#1404). The building agent queues a run by adding
  the `live-proof` label with a comment naming the command, the head commit and
  the flag, after a passing `harness proof rehearse` at that head. The runner
  takes the oldest `live-proof` item of the highest tier, runs it, records the
  outcome with `harness outcome record`, and removes the label. A run that
  needs kore-vps itself waits on #1404, and the runner skips it.
- **A new ticket** filed as a split, follow-up or blocker of a tier ticket
  (`Refs #n`, a sub-issue or a blocked-by edge) takes the highest tier of the
  tickets it relates to. Any other new ticket gets `paused` and a line in #1923.
- **Specs and concepts close by the building agent,** once every sub-issue is
  closed and every live-proof child has a recorded outcome, with a comment
  listing them. A concept that a spec replaced closes with a comment naming
  the spec.
- **Recompute the frontier** after an owner item or a live run closes, and at
  most once a day otherwise. First turn every blocker a body names into a
  native blocked-by edge, so the native graph is the only source; then run
  `harness plan graph-check --all` and `gh issue list --label tier:<n> --state
open` for each tier, and update the queues in one plan pull request. Between
  recomputes, work from this file and `gh`, never from memory.
- **Plan 18 is on hold.** Its frontmatter stays `status: active`, because
  plan files take only `active` or `done`; plan 19, the highest-numbered
  active plan, is the default. Its rules hold where this plan says nothing,
  except that order comes from the tiers, not the lanes. An open plan 18 pull
  request for a tier ticket becomes that ticket's pull request and lands
  through the judge; one for a `paused` ticket becomes a draft with the
  comment `held by plan 19`. Neither is closed.
- **The rest of AGENTS.md holds unchanged:** safety patterns, live proof before
  a flag turns on, workloads on kore-agents.

## Frontier for One Agent

Computed on 2026-12-01 from each ticket's open native blockers and the
blockers its body names, read by three Haiku readers, and checked by an
adversarial review. A wave is a dependency level: every item in wave n has its
blockers in earlier waves or earlier tiers. A blocker in a lower tier was
moved up to its dependent's tier, so no tier waits on a later one: #1554,
#1557, #1583, #1594, #1634, #1673, #2706, #2712, #2713 and #2714 to tier 1;
#1500, #1506, #1537, #1538 and #1542 to tier 2; #1642 to tier 3.

The tier 0 to tier 4 lists below were re-derived from GitHub on 2026-12-03.
Start a writer only for an item in a numbered queue or in the
Proof-order decisions list.
A `(wave n)` tag records the 2026-12-01 level of an item.
A queue keeps the 2026-12-01 order of each item that stays.
A queue lists each added item last, in issue number order.

Before you start a writer on item `<n>`, run
`gh api repos/corekraft/kore/issues/<n>/dependencies/blocked_by --jq 'map(select(.state=="open"))|length'`.
The output `0` means no open native blocker.

Edges not followed, which go the owner-item route:

- #1599 (service secrets, tier 1) is natively blocked by #1653 (remove the
  per-service Gateway path), which waits on the external-path proof #1651 and
  the domain purchase. Drop the edge, or #1599 waits on the purchase.

### Tier 0 queue

No open issue carries `tier:0` on 2026-12-03.
Run `gh issue list --label tier:0 --state open --json number --jq length`.
The output `0` means tier 0 holds no work.

### Tier 1 queue

1. #2543 (wave 0): decision: how platform alerts reach the one contact point (ADR 0182 and the Prometheus rule file)
   First, comment on #2543 that #3074 recorded option (a) on 2026-12-03.
   The comment states that #2543 is build work.
   Then record option (a) as the acceptance criteria of #2543 ask.
   File the follow-up `shape:impl` ticket that moves the Prometheus alert rules.
   Done when `gh issue view 2543 --json state --jq .state` prints `CLOSED`.
2. #2544 (wave 0): decision: raise a notify-only alert from an event that is not a metric series, on the one path
   First, comment on #2544 that #3078 (option F) and #3075 (option A) are recorded.
   The comment names the answer that the ADR records.
   The comment states that #2544 is build work.
   Then land the ADR that the acceptance criteria of #2544 ask for.
   Done when `gh issue view 2544 --json state --jq .state` prints `CLOSED`.

- Owner items, to the researcher and challenger:
  - #1565: the owner reviews PR #2134. #1565 carries `ready-for-human`.
  - #1566: the researcher files a brief first, because `graph-check` reports 9
    missing fields.
  - #1588: the owner reviews PR #2147. Close #1588 only after that review.
  - #1594 (blocked by #1595): the researcher files a brief first, because
    `graph-check` reports 9 missing fields.
  - #3167: the body holds an open Question. #3167 blocks #1562.
- Live runs, to the live runner:
  - #1504
  - #1534 (blocked by #1524, #1562)
  - #1567
  - #1580 (blocked by #1524, #1565, #1568, #1571, #1572, #1578, #1586, #1587)
  - #1581 (blocked by #1567, #1573, #1579, #1580, #1588)
  - #1841: PR #1965 merged on 2026-12-03, and the local proof is still owed.
  - #2233
- Blocked builds, join the queue when their blocker closes:
  - #1524 (blocked by #1571)
  - #1530 (blocked by #1524, #2544)
  - #1554 (blocked by #1571)
  - #1557 (blocked by #1554)
  - #1562 (blocked by #1571, #3167)
  - #1568 (blocked by #1565)
  - #1571 (blocked by #2495)
  - #1572 (blocked by #1571)
  - #1573 (blocked by #1572)
  - #1575 (blocked by #1568)
  - #1576 (blocked by #1575)
  - #1577 (blocked by #1576)
  - #1578 (blocked by #1571, #1577)
  - #1579 (blocked by #1577, #1586)
  - #1583 (blocked by #1554)
  - #1586 (blocked by #1571, #1657, #2506)
  - #1587 (blocked by #1586)
  - #1595 (blocked by #1557)
  - #1599 (blocked by #1583, #1595, #1653)
  - #1601 (blocked by #1595)
  - #1636 (blocked by #1554, #1586, #2705, #2706, #3170)
  - #2495 (blocked by #3178)
  - #2499 (body names #1580, #1581 and an `app-delivery` soak; no native edge)
  - #2506 (blocked by #3178)
  - #2705 (blocked by #3109)
  - #2706 (blocked by #3113)
  - #2737 (blocked by #3169)
  - #2879 (blocked by #3186)
  - #3113 (blocked by #3170)
  - #3158 (blocked by #3183)
  - #3170 (blocked by #1554)
- Done for the queue, still open (start no writer):
  - #2494: PR #3085 merged. #1580 records the owed proof.
  - #2502: PR #3106 merged. #1580 records the owed proof.
  - #3137: PR #3156 merged. `gh pr checks 3181` shows the three `integration`
    checks passing. Close #3137 after you check the body's "Done when" line.
- Specs and concepts, closed by the building agent: #1489, #1510, #1527, #1561

### Tier 2 queue

1. #2725 (wave 0): Capability request (Secrets): OpenBao issues the migration DDL credential on demand, behind its own flag (for #1605)
2. #1663 (wave 2): Verify a restore every week without a person, with a canary database and a drill-only identity
3. #1665 (wave 2): Tell the owner when a backup fails or goes missing, notify-only
4. #2718 (wave 2): Capability request: refuse a rollout that changes a database or OpenBao unless it is restorable, for #1655
5. #3190 (added 2026-12-03): Delivery loop: schedule the daily stage-ledger
   copy on kore-agents
6. #3200 (added 2026-12-03): Secrets: copy each database's backup-role password
   into kore-backup
7. #3201 (added 2026-12-03): Data protection: hand the backup job's inputs to
   platform-config

- Owner items, to the researcher and challenger:
  - #2535: decision D2 on #2534 (where drill evidence is stored) has no brief.
    The researcher files the brief.
  - #2715 (blocked by #3202): the body also says the item waits until the owner
    ranks Data services.
- Live runs, to the live runner:
  - #1500 (blocked by #1537)
  - #1542
  - #1603 (blocked by #1594, #1595, #1599, #1601)
  - #1671 (blocked by #1644, #1647, #1649, #1650, #1668, #2535)
  - #1672 (blocked by #1506, #1659, #1660, #1662, #1668, #1671)
  - #2536 (blocked by #1671, #1672)
- Blocked builds, join the queue when their blocker closes:
  - #1506 (blocked by #1500, #1538)
  - #1537 (blocked by #1542)
  - #1538 (blocked by #1537)
  - #1546 (blocked by #1623)
  - #1605 (blocked by #1595, #1644, #2725, #2726)
  - #1644 (blocked by #2715, #2716)
  - #1647 (blocked by #1644)
  - #1649 (blocked by #3192)
  - #1654 (blocked by #3194)
  - #1655 (blocked by #2718, #3195)
  - #1657 (blocked by #3192)
  - #1658 (blocked by #2719, #2720)
  - #1659 (blocked by #2569)
  - #1660 (blocked by #3192)
  - #1662 (blocked by #3194)
  - #1668 (blocked by #1506)
  - #1670 (blocked by #1546)
  - #2569 (blocked by #1595)
  - #2716 (blocked by #2715, #3200, #3201)
  - #2719 (body names #2506, the shadow hook; no native edge)
  - #2720 (blocked by #1649)
  - #2726 (body names the Secrets ADR that #2725 writes; no native edge)
  - #3192 (blocked by #3183)
  - #3194 (blocked by #3199)
  - #3195 (blocked by #3199)
- Done for the queue, still open (start no writer):
  - #1650: PR #2150 merged, and #1638, #1643 and #2534 are closed. Close #1650
    only after you check each acceptance criterion on `main`.
- Specs and concepts, closed by the building agent: #1481, #1610

### Tier 3 queue

1. #1623 (wave 0): Refine ADR 0042 and ADR 0142 for the run-time domain, one zone and ACME
2. #2702 (wave 0): Host and node: publish the port table and host addresses the vps overlay check reads (for #1632)
3. #2703 (wave 0): Name serving: vps Gateway node ports match the port table, and external-gateway refuses without host addresses (for #1632)
4. #2704 (wave 0): Names and certificates: platform-dns on vps refuses before any change without host addresses (for #1632)
5. #2708 (wave 0): Expose certificate and DNS facts per hostname for the status chain: the names-certificates part of #1646
6. #2739 (wave 0): carve out platform-config gateway templates for name serving
7. #2740 (wave 0): carve out hostname tests for name serving
8. #2741 (wave 0): carve out readiness-gateway for name serving

- Owner items, to the researcher and challenger:
  - #1404: assigned to the owner. See the graph fix below.
  - #1628: carries `ready-for-human`.
- Live runs, to the live runner:
  - #1624
  - #1625 (blocked by #1624)
  - #1648 (blocked by #1628, #1632, #1636, #1642, #1645)
  - #1651 (blocked by #1640, #1646, #1648)
  - #1998: PR #2084 merged, and the kore-vps proof is still owed.
- Blocked builds, join the queue when their blocker closes:
  - #1626 (blocked by #1546, #1588)
  - #1632 (blocked by #1628, #2702, #2703, #2704)
  - #1640 (blocked by #1636)
  - #1642 (blocked by #1636)
  - #1645 (blocked by #1628, #1632)
  - #1646 (blocked by #1636, #1647, #2707, #2708)
  - #1653 (blocked by #1651, #1658)
  - #1675 (blocked by #1651)
  - #1678 (blocked by #1624)
  - #2707 (blocked by #1647)
- Parked until the owner buys the domain:
  - #1622
  - #2067
- Done for the queue, still open (start no writer):
  - #2509: PR #3051 merged. `docs/domains/mesh-security/CAPABILITIES.md` lists
    `gateway-scrape-bypass`.
  - #2554: `docs/domains/names-certificates/CHARTER.md` says the charter
    answers #2554. Close #2554 after you check each acceptance criterion.
- Specs and concepts, closed by the building agent: #1194, #1195, #1482, #1483,
  #1611, #1612

### Tier 4 queue

1. #2700 (wave 0): Host and node: kernel reboot playbook with its window (for #1539)
2. #2701 (wave 0): Factory delivery loop: stop and restart the delivery tick and agent panes around a host reboot (for #1539)
3. #2532 (moved from Owner items): Resolve host-node owner actions #1500 and
   #1542

- Live runs, to the live runner:
  - #1238
  - #1516: PR #2006 merged, and the vps run is still owed.
  - #1544
  - #1545 (blocked by #1539, #1544)
  - #1559 (blocked by #1554, #1557, #1582)
- Blocked builds, join the queue when their blocker closes:
  - #1240 (blocked by #1233)
  - #1539 (blocked by #1538, #2700, #2701)
  - #1582 (blocked by #1554, #1557, #1595)
  - #2944 (blocked by #1238, #1559, #2509)
- Not agent work:
  - #2947: assigned to the owner.
- Specs and concepts, closed by the building agent: #1511

### Backlog Tiers 5 to 10

Added 2026-12-02 on the owner's instruction, from a triage of the 141 open
tickets that had no tier. They follow tier 4 in the same way: take the first
open item of the highest tier. A tier's blocked items join its queue when
their blocker closes.

#### Tier 5 queue: merge path and local reliability (unscored)

1. #2049: judge precheck refuses an existing off flag
2. #2050: judge merge does not require being up to date with main
3. #2656: a stale harness bundle on kore-agents refuses approved pull requests
4. #2484: precheck cannot read a diff over 300 files
5. #2088: principles-review panes stop without a report
6. #2052: kore local up leaves flag-off resources behind
7. #1701: print failing pod logs before a platform rollback
8. #2877: rewrite an open pull request's summary through the tool
9. Owner-approved activation chains: #2215 then #2217; #2273 then #2274; #2275 then #2276

- Not agent work: #1988 (needs-info), #2182 (ready-for-human)
- Live runs, to the live runner: #2037

#### Tier 6 queue: ship-an-app extensions (score 26)

1. #2622: BFF sign-in ADR (docs only)
2. #2004: PodDisruptionBudget and replica audit
3. #1158 and #1159, then #1160, then #1161 (SLO rules; #1158 decides where they live, per ADR 0177)
4. #1237, then #1243, then #1245 (Blackbox probes)
5. #1152, then #1154 and #1155, then #1153, then #1156 (SBOM and scan; osv-scanner first, after #1568 and ADR 0170, per #1146)
6. #2621: static frontend outside the cluster
7. #2023: goal check records an outcome

- Owner items, to the researcher and challenger: #2620
- Live runs, to the live runner: #1162, #1244, #1157
- Specs and concepts, closed by the building agent: #1149, #1150, #1230

#### Tier 7 queue: rebuild the box (score 8)

1. #1953, then #2122, then #1541 (rollback refusal)
2. #1597, then #1600, then #1602 (pod sizing)

- Live runs, to the live runner: #2527

#### Tier 8 queue: names on vps (score 5)

1. #2145
2. #2746

- Blocked builds: #1358 (held while platform-portal is off)

#### Tier 9 queue: factory throughput and hygiene (unscored)

1. #2674: cut agent waiting time
2. #2675: navigation friction from the retro
3. Retro fixes: #2108, #2101, #2102, #2107, #2104, #2106
4. #1187, #2738, #2841, only if measured

- Owner items, to the researcher and challenger: #2668 (remove the tick), #2615, #2522, #2105, #2021, #1021, #804, #994
- Specs and concepts, closed by the building agent: #998, #615, #626, #818

#### Tier 10 queue: suborg sandbox, OpenFGA (score 2)

1. #1138, then #1139, then #1140
2. #1141, then #1142

- Live runs, to the live runner: #1143 (needs a per-tenant Keycloak, not built)
- Specs and concepts, closed by the building agent: #1130

### Recompute 2026-12-03

#### Graph check

`.claude/hooks/harness.sh plan graph-check --all` ran in audit mode on 2026-12-03 at 19:02Z.

- Critical path: 14 tickets deep, #3178 → #2495 → #1571 → #1554 → #3170 → #3113
  → #2706 → #1636 → #1642 → #1648 → #1651 → #1653 → #1599 → #1603. Proof tail:
  1 link.
- Cycles: none.
- Findings: 288. The kinds are 207 shared-file, 61 cross-product, 9 decision, 8
  owner-action and 3 activation.
- Legacy: 32 open tickets with no shape.

#### Proof-order decisions

Eight items carry an advisor `decision make` comment dated 2026-12-03:
#3123, #3124, #3138, #3139, #3141, #3144, #3145 and #3147.
The plan's rule applies: a `shape:decision` item that already carries a
recorded decision is build work.

- Land what the advisor comment on each of the eight items says. Then close the
  item.
- Start no challenger on any of the eight items.
- Done when `gh issue view <n> --json state --jq .state` prints `CLOSED`.
- #3154 is the fix for the inbox noise: proof-order briefs have no non-reserved
  category.

#### Re-tier proposals for the owner

Only the owner re-tiers.
Change no tier label from the list below.

- #2049 (tier 5): the precheck gap behind #3178 and #3183 blocks tier 1 work.
- #2050 (tier 5): the judge merges a pull request that is behind `main`.
- #2656 (tier 5): a stale harness bundle on kore-agents makes `judge merge`
  refuse approved pull requests.
- #1953 (tier 7): `release-recovery-argocd-refusal` must stay off until #1953
  is resolved.
- #2145 (tier 8): PR #2151 merged, so one check of the reloader integration case
  can close #2145.

#### Owner asks

Owner items are listed in #1923 through `harness decision inbox`; see the decision briefs prepared on 2026-12-03.

#### Held items

- Keep #2122 open until the flag proof of #1541 is recorded. Check the proof
  with `gh issue view 1541 --json comments`.

#### Graph fixes for the lead

The recompute changed no issue.
Run `.claude/hooks/harness.sh plan graph-check --all` after each fix.
A fix is done when the named finding line is gone.

Owner actions (ADR 0191). File the owner's part as a `shape:decision` brief.
Then block each dependent on the brief.

- `owner-action #1500`: dependent #1506. #2532 covers #1500.
- `owner-action #1542`: dependents #1537 and #1597. #2532 covers #1542.
- `owner-action #1544`: dependent #1545.
- `owner-action #1565`: dependents #1568 and #1580.
- `owner-action #1567`: dependent #1581.
- `owner-action #1588`: dependents #1581 and #1626.
- `owner-action #1628`: dependents #1632, #1645 and #1648.
- `owner-action #2182`: dependent #2235.

Activations. Block each activation on the live-proof ticket of its flag.

- `activation #1504`
- `activation #2217`
- `activation #2527`

Decisions.

- `decision #1566`, `#1594`, `#2522`, `#2620` and `#2622`: add the missing
  brief fields.
- `decision #2543` and `#2544`: close each item after its answer is landed.
- `decision #2509`: check the acceptance criteria of #2509. Then close #2509.
- `decision #1923`: #1923 is the inbox. Change nothing for the finding.

Blockers that a body or a comment states. Check each new edge with
`gh api repos/corekraft/kore/issues/<n>/dependencies/blocked_by --jq '[.[].number]'`.

- Add #1580 and #1581 as blockers of #2499.
- Add #1622 as a blocker of #2067.
- Add #2506 as a blocker of #2719.
- File a `shape:contract` ticket for the DDL credential path of #2725 and
  #2726. Add the contract as a blocker of #2726.
- File decision D2 of #2534 as a `shape:decision` brief. Add the brief as a
  blocker of #2535.

Briefs to file.

- File #1404's three kore-vps proofs as a `shape:decision` brief. The proofs
  are `in-cluster-ca`, `k3s-registry-trust` and `registry-tailnet-forward`.
- Block each open kore-vps live ticket on the #1404 brief. Candidates name vps: #1500, #1504, #1516, #1534, #1542, #1544, #1545,
  #1559, #1581, #1603, #1624, #1625, #1648, #1998, #2233 and #2536. Block a
  candidate only where the candidate body needs a run on kore-vps.
- Check the edges with the command below. The output lists each blocked ticket.
  `gh api repos/corekraft/kore/issues/<brief>/dependencies/blocking --jq '[.[].number]'`
- File the backup bucket provider pick of #1610 as a `shape:decision` brief.
  Add the brief as a blocker of each ticket that needs the bought bucket.
- Check each new brief with `gh issue view <brief> --json labels`. The output
  names `shape:decision`.

Other labels.

- #1841: remove `ready-for-human`, left from the PR #1965 merge request.
- #1841: add `live-proof` only after `harness proof rehearse` passes, as the
  live-run rule says.
- Check both label changes with `gh issue view 1841 --json labels`.

Cross-product and shared-file findings.

- List the 61 cross-product findings with the command below.
  `.claude/hooks/harness.sh plan graph-check --all | grep '^cross-product'`
- `cross-product #1586`: block #1586 on a data-protection contract instead of
  #1657.
- `cross-product #2716`: route the edges from #3200 and #3201 through
  contracts, or remove them.
- List the 207 shared-file findings with the command below.
  `.claude/hooks/harness.sh plan graph-check --all | grep '^shared-file'`
- No shared-file finding joins two items of the tier 0 to tier 4 numbered
  queues.
- `shared-file #1665`: #1665 shares `infra/observability` with #2067 and #2145.
  Add an edge before two writers run at once.

## Steps

Next: Comment on #2543, the first free item of tier 1. Tier 0 holds no open issue. The comment states that #3074 recorded option (a) on 2026-12-03, so #2543 is build work. Run `gh issue view 2543 --json comments --jq '.comments[-1].body'`. The output is that comment. Then start one writer for #2543. Tell the writer to record option (a) as the acceptance criteria of #2543 ask. Run `gh api repos/corekraft/kore/issues/2543/dependencies/blocked_by --jq 'map(select(.state=="open"))|length'` before the writer starts. The output `0` means no open blocker. Run `gh issue view 2543 --json labels,assignees`. Start only when the output shows no assignee and no `ready-for-human`, `needs-info` or `live-proof` label. Run `gh pr list --state open --json body --jq '[.[]|select((.body // "")|test("Refs #2543\\b"))]|length'`. The output `0` means no open pull request for #2543.

### Step 0: Hold and Relabel

- [x] Hold the plan 18 lanes: deliver-2676 finishes its in-flight writer and
      stops (2026-12-01).
- [x] Create `tier:0` to `tier:4` and label 176 open tickets; remove `paused`
      and `horizon:then` from them (2026-12-01).
- [x] Pause every other open ticket except #1923 (2026-12-01).
- [x] Compute the frontier for one agent and move 16 blockers up to their
      dependents' tiers (2026-12-01).
- [x] Apply the adversarial review: roles, skip and route rules, the
      owner-item and live-run mechanics, and the queue fixes (2026-12-01).

### Step 1: Tier 0, Unblock Merging and Record Owner Answers

Not ranked capabilities: work done first, because the merge path carries
every later tier.

- [x] Merge-path blockers: the PR secrets scan reads every branch (#1978); a
      flaky spec budget breaks unrelated PRs (#2896); no safety pattern fits a
      local flag activation (#2929). The judge token cannot merge (#2771): a
      permission only the owner can grant, so it goes the owner-item route.
- [x] Record answers the owner already gave: ADR 0165 (#2595), the Names and
      certificates ADRs (#2633), restorable from freshness and drill (#2611;
      #2610, #1652 and #2220 close as its duplicates), the reserved matcher
      (#2756). The unquoted-tag guardrail (#2913) waits on the owner's
      `guardrail activate` and goes the owner-item route.
- [x] Confirm and close the concepts their specs replaced: #1479, #1480,
      #1484, #1485, #1486.

### Step 2: Tier 1, Ship an App (score 26)

- [ ] app-flag-state (App flags): #2493 decides where the state lives, then
      #1571, #2495; #1566.
- [ ] app-flag-reading (Golden path): #2494, #1572, #1573.
- [ ] service-delivery-by-digest (App release, Images): #2498, #2618, #2619,
      #2502, #1565, #1567, #1568, #1661, #2724, #2723, #1575 to #1581, #2499,
      #1561, #1588; the shadow migration it needs: #2505, #2506, #1586, #1587.
- [ ] proof-clearance and app-flag-activation (Evidence and activation): #2559,
      #2560, #2022, #2233, #1524, #1530, #1534, #1562, #1489, #1493, #1504,
      #1510, #1989.
- [x] default-host-certificate (Names and certificates): #2553.
- [ ] service-default-hostname (Name serving): #2551, then #2705, #1636.
- [ ] notify-only-alert-path and service-default-alerts (Signals and alerts):
      #2543, #2544, #2737, #2709, #1105.
- [ ] service-secrets and app-repository-plaintext-scan (Secrets): #2879,
      #1599, #1595, #1601, #1527.
- [ ] signed-in-bff-scales (Golden path): #1841.

node-registry-ca-trust, static-frontend-image, kotlin-bff-runtime and
workload-autoscaling also score 26 but are already decided in their domains'
`CAPABILITIES.md` and have no open ticket.

### Step 3: Tier 2, Rebuild the Box (score 8)

- [ ] recovery-objectives (Data protection): the backup source is #2505's
      decision in tier 1, which #2568 follows; then #2534 (closed), #2535,
      #2715, #2716, #2717, #2718, #2719, #2720, #2722, the backup row #1644 to
      #1672 under spec #1610, #1481, and the activation #2536. Owner items
      #2115, #2533 and #2609 are closed.
- [ ] openbao-static-seal (Secrets): #2569, #1603, #2624, #2625, #1594, #1605,
      #2725, #2726.

### Step 4: Tier 3, Names Serve on vps (score 5)

- [ ] Name serving and Names and certificates on vps: #2702 first (it unblocks
      #2703 and #2704), #2714, #1998, #1632, #1634, #1628, #1645, #1648, #1651,
      #1640, #1678, #1622, #1611, #1612, #1623 to #1626, #1653, #1675, #2706 to
      #2708, #2554, #1194, #1195, #2509, #2739 to #2741, #1482, #1483, #2067,
      #1404.
- [ ] The plan 13 gateway flags (ingress-agentgateway,
      gateway-class-change-release, gateway-rollback-order,
      agentgateway-mesh-enrollment) have recorded outcomes. Each activation in
      local goes the owner-item route: a local flag turns back off, so the
      challenger is expected to find a two-way door.

### Step 5: Tier 4, Host Maintenance, Suborg Sandbox, Hostname Audit (score 2 to 3)

- [ ] host-maintenance (Host and node): #2532, #2700, #2701, #1500, #1506,
      #1537 to #1539, #1542, #1544, #1545, #1516, #1511.
- [ ] suborg sandbox (Suborgs, Name serving): #2712, #2713, #1673, #1554,
      #1557, #1559, #1582, #1583, #1238, #2944, #1240.
- [ ] hostname-ownership-audit (Name serving): #1642.

## Done When

`gh issue list --label tier:<n> --state open` returns, for every tier, only
tickets whose one open dependency is a one-way door listed in #1923, and #1923
lists that set; every live run in this plan has a recorded outcome or waits on
#1404; and this plan's Next line names the owner's re-tiering of the `paused`
backlog as the one action left.
