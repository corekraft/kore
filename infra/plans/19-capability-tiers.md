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
- **Decisions go to the decider first.** A `shape:decision` ticket in a tier
  gets a researcher brief and the advisor before it reaches the owner, as in
  plan 18 Step 2.
- **The rest of AGENTS.md holds unchanged:** safety patterns, live proof before
  a flag turns on, one live run at a time, workloads on kore-agents.

## Steps

### Step 0: Hold and Relabel

- [x] Hold the plan 18 lanes: deliver-2676 finishes its in-flight writer and
      stops (2026-12-01).
- [x] Create `tier:0` to `tier:4` and label 176 open tickets; remove `paused`
      and `horizon:then` from them (2026-12-01).
- [x] Pause every other open ticket except #1923 (2026-12-01).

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

**Step 1.** The plan 18 lanes are on hold. Start one lane on kore-agents for
tier 0, then tier 1 lanes by capability once tier 0's merge-path blockers have
landed.

## Done When

Every `tier:0` to `tier:4` ticket is closed, or waits only on an owner item
named in its step, and the owner has re-tiered or closed the paused backlog.
