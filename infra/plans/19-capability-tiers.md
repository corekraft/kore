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

Edges not followed, which go the owner-item route:

- #1599 (service secrets, tier 1) is natively blocked by #1653 (remove the
  per-service Gateway path), which waits on the external-path proof #1651 and
  the domain purchase. Drop the edge, or #1599 waits on the purchase.
- #1546 (paused) blocks #1670 and #1626; #1646 (paused) blocks #1651. Tier
  them, or drop the edges.

### Tier 0 queue

1. #1978 (wave 0): The PR secrets scan reads every branch on origin, so one stale branch fails every PR
2. #2896 (wave 0): flag-retire-command.spec.ts runs over its 2000 ms spec-file budget in CI, failing unrelated PRs
3. #2929 (wave 0): bug(judge): no safety pattern fits a local flag activation
4. #2595 (wave 0): decision: accept ADR 0165, so the suborg capabilities are decided
5. #2633 (wave 0): decision: accept ADRs 0132, 0135, 0157, 0158, 0161, 0162, 0163 and 0164, so Names and certificates' DNS, ACME and domain capabilities are decided
6. #2611 (wave 0): Record the owner's answer (option A) in ADR 0155, then close #2610, #1652 and #2220 as its duplicates and re-point #1652's blocked-by edge on #2534 to #2611
7. #2756 (wave 0): Build the owner's answer (option 1, measure input and output tokens) in the reserved matcher
8. #2780 (wave 0): Owner steps gating #2676 guard tickets; both guardrail requests approved on #2913 (2026-12-02)
9. #2916 (wave 1): Remove the `role-read-only` row once #2780's enforce step lands (done: PR #3181 merged 2026-12-03)

- Owner items, to the researcher and challenger: #2771, #2913
- Specs and concepts, closed by the building agent: #1479, #1480, #1484, #1485, #1486

### Tier 1 queue

Lifted on 2026-12-03 under the Step 0 lift rule: #1586 (tier 1) is blocked by #1657, and #1657 by #2534 (tier 2), so both move up to tier 1. Items 1 and 2 start the queue.

1. #2534 (wave 0): Backup trial contract: the backup records, the restorable rule's interface and the stubs the implementations build on (lifted from tier 2; its only blocker, #2611, is closed)
2. #1657 (wave 1): Clone a database from the live primary into a scratch database, never stored (lifted from tier 2; joins the queue once #2534 closes)
3. #1493 (wave 0): The flag audit reports every true vps flag with no live-run outcome, and a guardrail request asks to enforce it
4. #1565 (wave 0): Platform workflow: build, evaluate, sign and attest an app's images
5. #1634 (wave 0): Create each suborg's internal wildcard ListenerSet and certificate from the Organization composition
6. #1661 (wave 0): Copy every image a record names into the vps registry from the controller
7. #1841 (wave 0): feat(templates): keep the golden-path BFF session in a shared store so the signed-in BFF scales
8. #1989 (wave 0): Release proof records the build it ran on
9. #2022 (wave 0): flag activate accepts a release gate clearance
10. #2493 (wave 0): decision: accept ADR 0169 and say where an app's flag state lives
11. #2494 (wave 0): Capability request: the golden-path workload mounts its service's app flag state at /etc/kore/flags
12. #2498 (wave 0): decision: accept ADR 0172 so the app release capabilities are decided
13. #2502 (wave 0): Capability request: copy a candidate digest with its signatures into the vps registry and verify it there
14. #2505 (wave 0): decision: accept ADR 0171 and say where the shadow migration's copy of the data comes from
15. #2543 (wave 0): decision: how platform alerts reach the one contact point (ADR 0182 and the Prometheus rule file)
16. #2544 (wave 0): decision: raise a notify-only alert from an event that is not a metric series, on the one path
17. #2551 (wave 0): decision: accept ADRs 0133, 0134, 0136, 0159 and 0160, so Name serving's shared Gateway, listeners and claims are decided
18. #2553 (wave 0): Capability request: the default-host certificate split out of the workload chart's ingress.yaml, owned by Names and certificates
19. #2559 (wave 0): decision: accept ADRs 0148 and 0149 so the flag manifest and flag retirement are decided
20. #2560 (wave 0): decision: accept ADR 0174 so the activation window's evidence rules are decided
21. #2705 (wave 0): Name serving: render each service's route and ListenerSet listeners from its record (for #1636)
22. #2706 (wave 0): Names and certificates: an HTTP-01 certificate for each claimed external name (for #1636)
23. #2709 (wave 0): Alert on a certificate within 21 days of expiry on the notify-only path: the signals-alerts part of #1646
24. #2712 (wave 0): Sandbox suborg: the sandbox attribute on the Organization API and its teardown (#1673)
25. #2713 (wave 0): Sandbox suborg: confine its claims to its own zone in kore validate (#1673)
26. #2714 (wave 0): Sandbox suborg: its internal certificate comes from the in-cluster CA (#1673)
27. #2723 (wave 0): Deliver a preview app release into its suborg preview namespace, then remove it
28. #2724 (wave 0): Add the suborg preview namespace with its guardrails, refusal on quota, and teardown
29. #2737 (wave 0): split the alert thresholds into a Signals-owned values file
30. #2879 (wave 0): Capability request: the platform workflow passes --plaintext-scan to kore eval when its flag is on
31. #1568 (wave 1): Trust list accepts exact SHA subjects and the image policy verifies attestations, behind a flag
32. #1588 (wave 1): Revise AGENTS.md, ADR 0120, ADR 0109 and ADR 0143 for the owner's delivery decisions
33. #1673 (wave 1): Let a suborg be a sandbox: claims confined to its own zone and an internal certificate from the in-cluster CA
34. #2495 (wave 1): Capability request: the delivery ApplicationSet passes each service's app flag state to its workload
35. #2506 (wave 1): Capability request: the golden-path workload runs a shadow migration hook before the migration hook
36. #1571 (wave 2): Per-app flag state and the mounted flags ConfigMap
37. #1575 (wave 2): Delivery pass: discover, verify and copy a candidate, then open the bump PR
38. #1524 (wave 3): Turn an app flag on from an activation window, by a git change
39. #1554 (wave 3): Deliver services from the per-environment records into their suborg namespaces
40. #1572 (wave 3): Kotlin BFF template reads flags from the mounted file
41. #1576 (wave 3): Delivery pass: bump checklist and merge through the judge
42. #1586 (wave 3): Shadow migration before the real migration
43. #1530 (wave 4): Tell the owner when an activation window fails or is inconclusive
44. #1557 (wave 4): Make record deletion and suborg removal safe
45. #1573 (wave 4): Static frontend template reads flags through its BFF
46. #1577 (wave 4): Delivery pass: watch the Application, revert an unhealthy bump and keep the rejected list
47. #1583 (wave 4): Let an app declare its egress and have the platform enforce it
48. #1587 (wave 4): Break-glass bypass of the shadow migration, recorded and owner-visible
49. #1636 (wave 4): Render each service's route, and the listener and certificate of its claimed external names, from its record
50. #1578 (wave 5): Per-app queue and flag state PRs, with a flag off and a revert going first
51. #1579 (wave 5): Contract release gate: last-used release, soak and backup precondition

- Owner items, to the researcher and challenger: #1566, #1594, #2618, #2619
- Live runs, to the live runner: #1504, #1534, #1562, #1567, #1580, #1581, #2233
- Blocked builds, join the queue when their blocker closes: #1595, #1599, #1601, #2499
- Specs and concepts, closed by the building agent: #1105, #1489, #1510, #1527, #1561

### Tier 2 queue

1. #2568 (wave 0): decision: accept ADR 0155, so Data protection and recovery's backup capabilities are decided
2. #2569 (wave 0): Capability request: an OpenBao role that only reads the Raft snapshot, for the daily snapshot job
3. #2717 (wave 0): Capability request: count the backup CronJob pod in the platform reserve, for #1644
4. #2722 (wave 0): Capability request: the delivery loop runs the daily stage-ledger copy on kore-agents (#1664)
5. #2725 (wave 0): Capability request (Secrets): OpenBao issues the migration DDL credential on demand, behind its own flag (for #1605)
6. #2726 (wave 0): Capability request (Database change safety): the migration hook reads a short-lived DDL credential, behind its own flag (for #1605)
7. #1664 (wave 1): Copy the stage ledger to the backup target daily, encrypted
8. #1647 (wave 2): Record the freshness of each backup and show it in the backups row on vps
9. #1649 (wave 2): Take a backup on demand with kore data backup
10. #1650 (wave 2): Restore a database from the backup target on the controller
11. #1654 (wave 2): Refuse a destroy without a restorable backup and take a final backup before any data removal
12. #1659 (wave 2): Snapshot OpenBao daily, encrypted, to the backup target
13. #1660 (wave 2): Restore an OpenBao snapshot from the controller into a fresh instance
14. #1662 (wave 2): Hold every app unsynced after a rebuild until its databases are restored
15. #1663 (wave 2): Verify a restore every week without a person, with a canary database and a drill-only identity
16. #1665 (wave 2): Tell the owner when a backup fails or goes missing, notify-only
17. #2535 (wave 2): Implement the restorable rule and the append-only drill evidence record
18. #2718 (wave 2): Capability request: refuse a rollout that changes a database or OpenBao unless it is restorable, for #1655
19. #2719 (wave 2): Golden-path: order the backup PreSync hook before the shadow and migration hooks
20. #2720 (wave 2): Data protection: an on-demand backup the migration hook can gate on
21. #1655 (wave 3): Refuse a platform rollout that changes databases or OpenBao unless they are restorable
22. #1658 (wave 3): Take a backup as the first PreSync hook of any release that carries a migration

- Owner items, to the researcher and challenger: #1481, #1500, #2115, #2533, #2609, #2624, #2625, #2715
- Live runs, to the live runner: #1542, #1603, #1671, #1672, #2536
- Blocked builds, join the queue when their blocker closes: #1506, #1537, #1538, #1605, #1644, #1668, #1670, #2716
- Specs and concepts, closed by the building agent: #1610

### Tier 3 queue

1. #1622 (wave 0): Domain registration expiry alert, with the RDAP read proven
2. #1623 (wave 0): Refine ADR 0042 and ADR 0142 for the run-time domain, one zone and ACME
3. #1642 (wave 0): Make the hostname constraint read claims from the Service and cover every hostname-carrying kind
4. #1998 (wave 0): secrets tokens rolls the external-dns consumer on token rotation
5. #2509 (wave 0): decision: record the agentgateway data-plane scrape bypass and its trade-off
6. #2554 (wave 0): Capability request: each organization's zones as a Names and certificates capability that Name serving reads
7. #2702 (wave 0): Host and node: publish the port table and host addresses the vps overlay check reads (for #1632)
8. #2703 (wave 0): Name serving: vps Gateway node ports match the port table, and external-gateway refuses without host addresses (for #1632)
9. #2704 (wave 0): Names and certificates: platform-dns on vps refuses before any change without host addresses (for #1632)
10. #2707 (wave 0): Show each hostname's chain in kore platform status: the name-serving part of #1646
11. #2708 (wave 0): Expose certificate and DNS facts per hostname for the status chain: the names-certificates part of #1646
12. #2739 (wave 0): carve out platform-config gateway templates for name serving
13. #2740 (wave 0): carve out hostname tests for name serving
14. #2741 (wave 0): carve out readiness-gateway for name serving
15. #1632 (wave 1): Refuse a vps overlay whose node ports or host addresses disagree with the port table
16. #1645 (wave 2): Answer the internal zone from the platform DNS on the vps tailnet address

- Owner items, to the researcher and challenger: #1404, #1628, #1640, #2067
- Live runs, to the live runner: #1624, #1625, #1648, #1651
- Blocked builds, join the queue when their blocker closes: #1626, #1653, #1675, #1678
- Specs and concepts, closed by the building agent: #1194, #1195, #1482, #1483, #1611, #1612

### Tier 4 queue

1. #1516 (wave 0): Alert on node disk and volume fill, notify-only, and expose free disk as a series
2. #2700 (wave 0): Host and node: kernel reboot playbook with its window (for #1539)
3. #2701 (wave 0): Factory delivery loop: stop and restart the delivery tick and agent panes around a host reboot (for #1539)

- Owner items, to the researcher and challenger: #2532
- Live runs, to the live runner: #1238, #1544, #1545, #1559
- Blocked builds, join the queue when their blocker closes: #1539, #1582, #2944 (idea 0107; after #2509, #1238 and #1559), #1240 (a suborgs-domain ownership ADR; after #2595 and #1233)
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

Computed on 2026-12-03 from `harness plan graph-check --all` (critical path
depth 12, no cycles), the GitHub tier labels, #1923's body, the lead's state and
log, and the merged-PR audit. Each draft line was then checked against GitHub.
Where a check disproved a line, the line is reworded here and listed under
What changed.

#### What changed

1. **Strict tier order is the bottleneck.** The critical path (#3178 → #2495 →
   #1571 → #1554 → #3170 → #1636 → #1642 → #1648 → #1651 → #1653 → #1599 →
   #1603) crosses tiers 1–3. Its head is an owner decision, and the biggest
   free blocker (#2534, 14 direct, 34 transitive) is labelled tier:2 and has no
   open blocker. The plan's own rule ("a blocker in a lower tier is moved up to
   its dependent's tier") already lifts #2534 and #1657 to tier 1, through
   #1586. They were not lifted before this recompute.
2. **The merge path is no longer red on the head.** #3137 (integration red on
   main after the comment removal) is still open, but PR #3156 fixed it and
   says `Refs #3137`. On 2026-12-03 the `integration`, `integration-harness` and
   `integration-kore` checks passed on PR #3181, and the last full run on main
   passed on 2026-12-02. The draft's "red" claim and its "last integration run
   2026-11-14" are out of date, so #3137 leaves Wave 0 and goes to housekeeping.
3. **The owner queue is too long to clear.** #1923 has 14 one-way items. Eight
   of them only ask in what order local proofs run (#3123, #3124, #3138, #3139,
   #3141, #3144, #3145, #3147). Proof order is reversible, so these are two-way
   doors.
4. **Two thirds of the live work waits on kore-vps.** #1404 is assigned to the
   owner and is not in #1923 (checked: #1923's body does not mention #1404). It needs
   three owner-run proofs on kore-vps. About 17 tier tickets wait on it. #2615
   (a scoped, revocable identity for kore-agents to run kore-vps proofs) would
   move these proofs to the runner.
5. **Ten issues are open behind merged PRs.** Each is open on a `Refs`. #1588
   waits on the owner's review of PR #2147; #1650 is reshaped and blocked, and
   #2122 waits on #1541's flag proof, so neither closes on an AC check alone.
   #1841 (local) is live-proof. #1661 (kore-vps) is
   already closed, so it gets no label. #1565 continues as #1567, #1541 as
   #1953, and #2145 needs its reloader integration case checked. #1594 and
   #1566 are owner items.
6. **The local runner is held by plan 20's #3076.** It failed twice on
   2026-12-03 (kore-config-delivery is required when argocd-delivery is off;
   Backstage DB KnexTimeout after a restart). Plan 19's local proofs (#1841,
   #1580, #1238, #2037) wait behind it.
7. **Stale state.** The plan's Next line and checkboxes predate the lead's work.
   Step headings disagree with the frontier tiers. lead.state contradicts the
   log on #3076, #3060 and #2913. lead.md says not to dispatch full.yml by hand,
   and the state's TOOLS says to do it.
8. **Checks on 2026-12-03 changed these draft lines.** PR #3179 (#3158's writer)
   closed unmerged at 14:06, and no PR is open for #3158. #2916 is closed, via
   PR #3181. PR #3177 (behind #3178) closed unmerged at 13:37, while #3178 stays
   open. #2609 closed on 2026-12-02 (bucket before domain; only the provider pick
   is open, in #1610). #3074 closed at 14:24. #1661, #1635 (a blocker of #1657)
   and #2553 are closed.

#### How the existing rules apply (no rule changes)

- **Lift rule (Step 0).** "A blocker in a lower tier is moved up to its
  dependent's tier." #1586 (tier 1) is blocked by #1657 (tier 2), and #1657 is
  blocked by #2534 (tier 2). So the rule lifts #1657 and #2534 to tier 1. #2534's
  only blocker, #2611, is closed, so #2534 is wave 0. The backup requests the
  draft named (#2715, #2716, #2717, #2719, #2720) are not lifted: neither #1657's
  body nor #2534's body names them, and neither has a native blocked-by edge to
  them, so the rule does not reach them. They stay in tier 2 until a blocker
  edge or a body reference puts one on #1657's path.
- **Merge-path blockers are tier 0 (Step 1's own category).** #3137 is not
  added, because the integration checks on PR #3181 passed (What changed 2).
  #2656 and #2050 are added, because they make the judge refuse green work or
  land red work.
- **Owner-item route (unchanged).** The eight proof-order items in #1923 (#3123,
  #3124, #3138, #3139, #3141, #3144, #3145, #3147) get one batched challenger.
  Its brief argues that proof order is reversible. Only the items it records as
  two-way are closed with `harness decision default`. The rest stay in #1923.
- **Parking (unchanged).** The domain-purchase subtree (#1612, #1622, #1624,
  #1625, #1651, #2067 and their dependents) and the kore-vps live subtree
  (#1404's dependents) are parked once each, with a `blocked by` comment. #1404
  is added to #1923, because Done When requires every one-way dependency to be
  listed there.

#### Frontier waves

Wave 0: merge path, now

1. #3158: PR #3179 closed unmerged, and no PR is open for #3158. It needs a
   writer: the building agent starts one, or plan19-lead takes it. (#2916 is
   done: PR #3181 merged.)
2. #2656, #2050: a stale bundle refuses approved pull requests; the judge merges
   a PR that is not up to date.

Wave 1: critical-path agent work

3. #2494: golden-path workload mounts app flag state (on the critical path, 34
   transitive).
4. #2534: backup trial contract (14 direct, 34 transitive; lifted to tier 1).
5. #1657: clone from the live primary (lifted to tier 1; waits on #2534).
6. #1567: the #1565 remainder (fixture caller, failing-eval fixture).
7. #2879: plaintext-scan flag in the platform workflow.
8. #2569, #2725, #2726: OpenBao snapshot role, DDL credential (secrets and
   database change safety).
9. #3167: preview proof route for #1562.
10. #1953 (closes the #1541 remainder), then #2145's reloader case.

Wave 2: name serving without the domain (tier 3)

11. #2554, #2708, #2739, #2740, #2741, #1623.

#### Housekeeping (lead, no writer)

- Close #1588 only after the owner has reviewed PR #2147. Its AC is met on main,
  but the owner's 2026-11-28 decision asked for the AGENTS.md and ADR edits to
  come to the owner as a PR review, and #1588 stays open until that review.
- Do not close #1650 now: #2218 reshaped it, and it is blocked by #1638, #1643
  and #2534. Close #2122 only once its flag proof is recorded, since that proof
  belongs to #1541 (idea 0098); an AC check alone does not close it.
- Close #3137 after an AC check on main: PR #3156 fixed it, and the integration
  checks on PR #3181 passed.
- Label #1841 (local) `live-proof`, with its proof command. #1661 is closed, so
  it gets no label.
- Relabel #2534 and #1657 from `tier:2` to `tier:1`, as the lift needs. This
  plan change does not touch labels.
- Run the batched challenger on the eight proof-order items. Add #1404 and the
  two parked subtrees to #1923.
- Skip closed items in the queues. As of 2026-12-03 these include #1661, #2609,
  #2916, #2553, #1635, #1978, #2896, #2929, #2771, #2595, #2633, #2611, #2756,
  #2913, #1479, #1480, #1484, #1485, #1486, #2610, #1652, #2220, #2493 and
  #1493.
- Update the plan: the Next line and the Step 1 and Step 2 ticks for closed
  items are done by this recompute. Still open: Step headings that match the
  frontier tiers, the lead.state contradictions on #3076, #3060 and #2913, and
  the full.yml rule.

#### Owner asks, ranked

1. **#3178**: the route for the flag-state values file that PR #3177 carried for
   #2495. PR #3177 closed unmerged on 2026-12-03, so the route decides how #2495
   comes back. Head of the critical path, 36 tier tickets behind it.
2. **#2615**: a scoped identity for kore-agents to run kore-vps proofs. Without
   it, run #1404's three kore-vps proofs yourself (in-cluster-ca,
   k3s-registry-trust, registry-tailnet-forward). About 17 live tickets wait on
   this.
3. **#2624 / #1594**: who owns OpenBao's `secret/` KV v2 mount and the Kubernetes
   auth method. Unblocks #1595 (5 tickets).
4. **#1610**: which off-host backup bucket provider. #2609 closed on 2026-12-02
   with the order decided (the bucket before the domain), and only the owner can
   pick the provider. The domain subtree stays parked until the bucket is bought.
5. **#3109, #3169, #1566 (ADR 0213, in `docs/domains/app-flags/decisions`)**: one
   tier-1 build each. #3074 closed on 2026-12-03 and is dropped from this list.
6. **Live slot**: #3076 (plan 20) failed twice today. Can plan 19's local proofs
   (#1841, #1580, #1238, #2037) take the runner until a #3076 fix PR names both
   causes?

## Steps

Next: Start at Wave 0 of the Recompute 2026-12-03 frontier: #3158 first (PR #3179 closed unmerged, so it needs a writer), then #2656 and #2050. Closed items in the queues are skipped; #1978, #2896, #2929 and #2771 are closed.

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
      decision in tier 1, which #2568 follows; then #2534, #2535, #2715, #2716, #2717,
      #2718, #2719, #2720, #2722, the backup row #1644 to #1672 under spec
      #1610, #1481, and the activation #2536. Owner items: #2115 (bucket
      purchase), #2533, #2609.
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
