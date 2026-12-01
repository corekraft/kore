---
status: active
summary: Accepted 2026-12-01. Work the open backlog in five tiers ranked from docs/domains/ranking.yaml (value times two when urgent), labelled tier:0 to tier:4 on GitHub; every other open ticket is paused, and plan 18's lanes are on hold until the tiers clear.
last-verified: 2026-12-01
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

## The Rules

- **Labels are the plan's state.** Each tier ticket carries exactly one of
  `tier:0` to `tier:4`. Every other open ticket carries `paused`, except #1923,
  the owner's decision inbox. A tier ticket carries neither `paused` nor
  `horizon:then`; the relabel removed them on 2026-12-01.
- **Higher tiers first.** A lane takes a ticket from a tier only when the tier
  above it has no ticket that can start today. A ticket can start when it has
  no open blocker and is not an owner decision, a spec of record or an
  activation waiting on a live outcome.
- **Within a tier, by capability order,** as listed in its step, then by how
  much a ticket unblocks.
- **A new ticket filed for a tier capability** gets that tier's label; any
  other new ticket gets `paused` until the owner tiers it.
- **Owner items reach the owner only as one-way doors.** Every owner item (a
  decision, a purchase, an approval) goes first to a researcher, who writes the
  brief. A challenger then asks whether it is a two-way door. If it is, it is
  decided without the owner and recorded. If it is not, the researcher works
  out how to make it a two-way door, and the challenger tests that again. Only
  an item that still cannot be made a two-way door reaches the owner, as the
  researched and challenged brief.
- **Live runs go through one runner.** Every live run (a proof, a drill, a
  measurement) joins one queue, and a single runner on kore-agents takes them
  one at a time, so the machine never runs two at once. The building agent
  never starts a live run itself; it queues it and moves on.
- **The rest of AGENTS.md holds unchanged:** safety patterns, live proof before
  a flag turns on, workloads on kore-agents.

## Frontier for One Agent

One agent works the backlog, so the queue below is strict: take the first
unclosed item of the highest tier, finish it (merged, or a decision recorded),
then take the next. A wave is a dependency level: every item in wave n has its
blockers in waves before it, so the queue never hands the agent a blocked
ticket. Items under the queue are not the agent's: owner items go to the
researcher and challenger, and reach the owner only if they stay one-way
doors; live runs go to the live runner's queue; and blocked builds join the
queue once their blocker closes.

Computed on 2026-12-01 from each ticket's open native blockers and the blockers
its body names, read by three Haiku readers. A blocker in a lower tier was moved
up to its dependent's tier, so no tier waits on a later one: #1554, #1557,
#1583, #1594, #1634, #1673, #2706, #2712, #2713 and #2714 to tier 1; #1500,
#1506, #1537, #1538 and #1542 to tier 2; #1642 to tier 3. Recompute the
frontier when an owner item closes or a ticket is filed.

Edges for the owner, not followed:

- #1599 (service secrets, tier 1) is natively blocked by #1653 (remove the
  per-service Gateway path), which waits on the external-path proof #1651 and
  the domain purchase. Drop the edge, or #1599 waits on the purchase.
- #1546 (paused) blocks #1670 and #1626; #1646 (paused) blocks #1651. Tier
  them, or drop the edges.

### Tier 0 queue

1. #1978 (wave 0): The PR secrets scan reads every branch on origin, so one stale branch fails every PR
2. #2896 (wave 0): flag-retire-command.spec.ts runs over its 2000 ms spec-file budget in CI, failing unrelated PRs
3. #2771 (wave 0): Judge panes cannot merge: mergePullRequest is not accessible to the judge token
4. #2929 (wave 0): bug(judge): no safety pattern fits a local flag activation
5. #2913 (wave 0): Choose the rule id the unquoted-heredoc refusal emits once role-read-only is retired
6. #2595 (wave 0): decision: accept ADR 0165, so the suborg capabilities are decided
7. #2633 (wave 0): decision: accept ADRs 0132, 0135, 0157, 0158, 0161, 0162, 0163 and 0164, so Names and certificates' DNS, ACME and domain capabilities are decided

- Owner items, to the researcher and challenger: #2610, #2611, #2756
- Spec of record, closes with its children: #1479, #1480, #1484, #1485, #1486

### Tier 1 queue

1. #1493 (wave 0): The flag audit reports every true vps flag with no live-run outcome, and a guardrail request asks to enforce it
2. #1565 (wave 0): Platform workflow: build, evaluate, sign and attest an app's images
3. #1566 (wave 0): Spike: choose how an app reads its own outcomes, read-only
4. #1634 (wave 0): Create each suborg's internal wildcard ListenerSet and certificate from the Organization composition
5. #1661 (wave 0): Copy every image a record names into the vps registry from the controller
6. #1841 (wave 0): feat(templates): keep the golden-path BFF session in a shared store so the signed-in BFF scales
7. #1989 (wave 0): Release proof records the build it ran on
8. #2022 (wave 0): flag activate accepts a release gate clearance
9. #2493 (wave 0): decision: accept ADR 0169 and say where an app's flag state lives
10. #2494 (wave 0): Capability request: the golden-path workload mounts its service's app flag state at /etc/kore/flags
11. #2498 (wave 0): decision: accept ADR 0172 so the app release capabilities are decided
12. #2502 (wave 0): Capability request: copy a candidate digest with its signatures into the vps registry and verify it there
13. #2505 (wave 0): decision: accept ADR 0171 and say where the shadow migration's copy of the data comes from
14. #2543 (wave 0): decision: how platform alerts reach the one contact point (ADR 0182 and the Prometheus rule file)
15. #2544 (wave 0): decision: raise a notify-only alert from an event that is not a metric series, on the one path
16. #2551 (wave 0): decision: accept ADRs 0133, 0134, 0136, 0159 and 0160, so Name serving's shared Gateway, listeners and claims are decided
17. #2553 (wave 0): Capability request: the default-host certificate split out of the workload chart's ingress.yaml, owned by Names and certificates
18. #2559 (wave 0): decision: accept ADRs 0148 and 0149 so the flag manifest and flag retirement are decided
19. #2560 (wave 0): decision: accept ADR 0174 so the activation window's evidence rules are decided
20. #2705 (wave 0): Name serving: render each service's route and ListenerSet listeners from its record (for #1636)
21. #2706 (wave 0): Names and certificates: an HTTP-01 certificate for each claimed external name (for #1636)
22. #2709 (wave 0): Alert on a certificate within 21 days of expiry on the notify-only path: the signals-alerts part of #1646
23. #2712 (wave 0): Sandbox suborg: the sandbox attribute on the Organization API and its teardown (#1673)
24. #2713 (wave 0): Sandbox suborg: confine its claims to its own zone in kore validate (#1673)
25. #2714 (wave 0): Sandbox suborg: its internal certificate comes from the in-cluster CA (#1673)
26. #2723 (wave 0): Deliver a preview app release into its suborg preview namespace, then remove it
27. #2724 (wave 0): Add the suborg preview namespace with its guardrails, refusal on quota, and teardown
28. #2737 (wave 0): split the alert thresholds into a Signals-owned values file
29. #2879 (wave 0): Capability request: the platform workflow passes --plaintext-scan to kore eval when its flag is on
30. #1567 (wave 1): Signer-claim proof: the platform workflow identity at a SHA, verified on a throwaway repository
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
52. #1580 (wave 6): Local dark launch: app-delivery proven end to end on a fixture app repository

- Owner items, to the researcher and challenger: #1594, #2618, #2619
- Live runs, to the live runner: #1504, #1534, #1562, #1581, #2233
- Blocked build: #1595, #1599, #1601, #2499
- Spec of record, closes with its children: #1105, #1489, #1510, #1527, #1561

### Tier 2 queue

1. #1481 (wave 0): Platform v1, concept 3: Backup, restore and recovery of the box
2. #1652 (wave 0): Decide when a backup is restorable and record the drill evidence
3. #2220 (wave 0): Trial decision: what makes a backup restorable, through decide's pipeline
4. #2568 (wave 0): decision: accept ADR 0155, so Data protection and recovery's backup capabilities are decided
5. #2569 (wave 0): Capability request: an OpenBao role that only reads the Raft snapshot, for the daily snapshot job
6. #2717 (wave 0): Capability request: count the backup CronJob pod in the platform reserve, for #1644
7. #2722 (wave 0): Capability request: the delivery loop runs the daily stage-ledger copy on kore-agents (#1664)
8. #2725 (wave 0): Capability request (Secrets): OpenBao issues the migration DDL credential on demand, behind its own flag (for #1605)
9. #2726 (wave 0): Capability request (Database change safety): the migration hook reads a short-lived DDL credential, behind its own flag (for #1605)
10. #1664 (wave 1): Copy the stage ledger to the backup target daily, encrypted
11. #2534 (wave 1): Backup trial contract: the backup records, the restorable rule's interface and the stubs the implementations build on
12. #1647 (wave 2): Record the freshness of each backup and show it in the backups row on vps
13. #1649 (wave 2): Take a backup on demand with kore data backup
14. #1650 (wave 2): Restore a database from the backup target on the controller
15. #1654 (wave 2): Refuse a destroy without a restorable backup and take a final backup before any data removal
16. #1657 (wave 2): Clone a database from the live primary into a scratch database, never stored
17. #1659 (wave 2): Snapshot OpenBao daily, encrypted, to the backup target
18. #1660 (wave 2): Restore an OpenBao snapshot from the controller into a fresh instance
19. #1662 (wave 2): Hold every app unsynced after a rebuild until its databases are restored
20. #1663 (wave 2): Verify a restore every week without a person, with a canary database and a drill-only identity
21. #1665 (wave 2): Tell the owner when a backup fails or goes missing, notify-only
22. #2535 (wave 2): Implement the restorable rule and the append-only drill evidence record
23. #2718 (wave 2): Capability request: refuse a rollout that changes a database or OpenBao unless it is restorable, for #1655
24. #2719 (wave 2): Golden-path: order the backup PreSync hook before the shadow and migration hooks
25. #2720 (wave 2): Data protection: an on-demand backup the migration hook can gate on
26. #1655 (wave 3): Refuse a platform rollout that changes databases or OpenBao unless they are restorable
27. #1658 (wave 3): Take a backup as the first PreSync hook of any release that carries a migration

- Owner items, to the researcher and challenger: #1500, #2115, #2533, #2609, #2624, #2625, #2715
- Live runs, to the live runner: #1542, #1603, #1671, #1672, #2536
- Blocked build: #1506, #1537, #1538, #1605, #1644, #1668, #1670, #2716
- Spec of record, closes with its children: #1610

### Tier 3 queue

1. #1404 (wave 0): Deliver kore onto the vps environment
2. #1622 (wave 0): Domain registration expiry alert, with the RDAP read proven
3. #1623 (wave 0): Refine ADR 0042 and ADR 0142 for the run-time domain, one zone and ACME
4. #1628 (wave 0): Publish each Gateway from the vps host: a port table, a forward-path rule and the host addresses
5. #1642 (wave 0): Make the hostname constraint read claims from the Service and cover every hostname-carrying kind
6. #1998 (wave 0): secrets tokens rolls the external-dns consumer on token rotation
7. #2509 (wave 0): decision: record the agentgateway data-plane scrape bypass and its trade-off
8. #2554 (wave 0): Capability request: each organization's zones as a Names and certificates capability that Name serving reads
9. #2702 (wave 0): Host and node: publish the port table and host addresses the vps overlay check reads (for #1632)
10. #2703 (wave 0): Name serving: vps Gateway node ports match the port table, and external-gateway refuses without host addresses (for #1632)
11. #2704 (wave 0): Names and certificates: platform-dns on vps refuses before any change without host addresses (for #1632)
12. #2707 (wave 0): Show each hostname's chain in kore platform status: the name-serving part of #1646
13. #2708 (wave 0): Expose certificate and DNS facts per hostname for the status chain: the names-certificates part of #1646
14. #2739 (wave 0): carve out platform-config gateway templates for name serving
15. #2740 (wave 0): carve out hostname tests for name serving
16. #2741 (wave 0): carve out readiness-gateway for name serving
17. #1632 (wave 1): Refuse a vps overlay whose node ports or host addresses disagree with the port table
18. #2067 (wave 1): Route the domain expiry alert through the contact point with an in-cluster RDAP exporter
19. #1645 (wave 2): Answer the internal zone from the platform DNS on the vps tailnet address

- Owner items, to the researcher and challenger: #1640
- Live runs, to the live runner: #1624, #1625, #1648, #1651
- Blocked build: #1626, #1653, #1675, #1678
- Spec of record, closes with its children: #1194, #1195, #1482, #1483, #1611, #1612

### Tier 4 queue

1. #1516 (wave 0): Alert on node disk and volume fill, notify-only, and expose free disk as a series
2. #2532 (wave 0): Resolve host-node owner actions #1500 and #1542 that block #1506: file each as a decision or drop ready-for-human (ADR 0191)
3. #2700 (wave 0): Host and node: kernel reboot playbook with its window (for #1539)
4. #2701 (wave 0): Factory delivery loop: stop and restart the delivery tick and agent panes around a host reboot (for #1539)

- Live runs, to the live runner: #1544, #1545, #1559
- Blocked build: #1539, #1582
- Spec of record, closes with its children: #1511

## Steps

### Step 0: Hold and Relabel

- [x] Hold the plan 18 lanes: deliver-2676 finishes its in-flight writer and
      stops (2026-12-01).
- [x] Create `tier:0` to `tier:4` and label 176 open tickets; remove `paused`
      and `horizon:then` from them (2026-12-01).
- [x] Pause every other open ticket except #1923 (2026-12-01).
- [x] Compute the frontier for one agent and move 16 blockers up to their
      dependents' tiers (2026-12-01).

### Step 1: Tier 0, Unblock Merging and Record Owner Answers

Not ranked capabilities: work that every later tier waits on.

- [ ] Merge-path blockers: the PR secrets scan reads every branch (#1978); a
      flaky spec budget breaks unrelated PRs (#2896); the judge token cannot
      merge (#2771); no safety pattern fits a local flag activation (#2929).
- [ ] Record answers the owner already gave: ADR 0165 (#2595), the Names and
      certificates ADRs (#2633), restorable from freshness and drill (#2611,
      with its duplicate #2610), the reserved matcher (#2756), the unquoted-tag
      rule id (#2913).
- [ ] Confirm and close the concepts their specs replaced: #1479, #1480,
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
- [ ] default-host-certificate (Names and certificates): #2553.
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

- [ ] recovery-objectives (Data protection): settle the backup source between
      #2505 and #2568 first, then #2534, #2535, #2220, #2715, #2716, #2717,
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
      agentgateway-mesh-enrollment) wait on the owner's activations in local.

### Step 5: Tier 4, Host Maintenance, Suborg Sandbox, Hostname Audit (score 2 to 3)

- [ ] host-maintenance (Host and node): #2532, #2700, #2701, #1500, #1506,
      #1537 to #1539, #1542, #1544, #1545, #1516, #1511.
- [ ] suborg sandbox (Suborgs, Name serving): #2712, #2713, #1673, #1554,
      #1557, #1559, #1582, #1583.
- [ ] hostname-ownership-audit (Name serving): #1642.

## Next

**Step 1.** The plan 18 lanes are on hold. One agent works the
[frontier](#frontier-for-one-agent) from its first item, #1978.

## Done When

Every `tier:0` to `tier:4` ticket is closed, or waits only on an owner item
named in its step, and the owner has re-tiered or closed the paused backlog.
