---
status: active
summary: Proposed, awaiting the owner. Reorganise the factory into one lane per product, each with its own backlog, researcher, challenger and judge, built on capabilities; decisions reach the owner only as researched, challenged briefs; work is shaped so its dependencies are visible; each domain carries its own charter, glossary and ADRs.
last-verified: 2026-11-28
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
  ([ADR 0192](../../docs/decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- **A domain** is a set of capabilities that share vocabulary, invariants and
  data, and change together. It is found by grouping capabilities, never by
  folder.
- **A domain product is its domain,** one lane each. It owns the domain's code
  and has its own backlog, researcher, challenger, judge and worker pool
  ([ADR 0190](../../docs/decisions/0190-lanes-are-products-built-from-capabilities.md)).
- **A cross-domain product** owns a result that needs several domains. It owns
  only the integration: the end-to-end contract, the glue, the end-to-end live
  proof and the activation. It never changes a domain's code; it files a
  capability request into the domain's backlog and is blocked by it.
- **Each domain carries its own documents:** a charter, a capability list
  naming the products each capability supports, a glossary and its ADRs,
  under `docs/domains/<domain>/`. Agents read them by progressive disclosure:
  AGENTS.md, then the context map, then the domain charter, then its glossary
  and ADRs ([ADR 0193](../../docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).
- **Product and architecture decisions go to the owner** as one-page briefs,
  researched by the domain's researcher and challenged before they arrive
  ([ADR 0191](../../docs/decisions/0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md)).
- **Parallelism comes from the plan.** The dependency graph decides how much
  can run at once; compute is provisioned to fit, not the other way round.

## Draft Product Map

Classified on 2026-11-28 from all 114 open bd items, capabilities first. This
draft becomes `docs/domains/context-map.md` in Step 4, after the owner settles
the open decisions below.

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
| 14  | Signals and alerts           | Disk and volume alerts; data-plane metrics; the single notify-only alert path                    | 1516, 2118                                     |
| 15  | Factory delivery loop        | Spawn with guards; fixed advisor handoff; merge on the principles verdict; writer token limit    | 1988, 2019, 2020, 2021                         |

### Cross-domain products

| Product                          | End-to-end result                                                         | Needs domains         | Own items              |
| -------------------------------- | ------------------------------------------------------------------------- | --------------------- | ---------------------- |
| Ship an app from push to flag-on | A real app goes from signed candidate to a platform-activated flag on vps | 1, 2, 3, 4, 5, 10, 11 | 1588, 1580, 1581, 1534 |
| A suborg is a safe sandbox       | Two suborgs isolated in network, secrets and images; clean teardown       | 1, 6, 7, 12           | 1559, 1603             |
| Host maintenance with no hand    | A reboot in the window brings every release back to Ready                 | 8, 9                  | 1545, 1539, 1540       |
| Rebuild the box                  | The box is rebuilt from git, GHCR and backups (ADR 0156)                  | 1, 8, 11              | 1662, 1672             |
| Names serve on vps               | Internal and public names served end to end                               | 8, 12, 13             | 1648, 1651             |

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
outcome, not an impression.

- [ ] The GitHub poll records `issue.unlabelled` (`ledger/github-poll.ts`,
      `ledger/schema-kinds.ts`), with a stable id across re-polls.
- [ ] The poll records `issue.ready` when the last open blocker closes and
      `ready-for-agent` is set.
- [ ] The terminal spawn path writes `host-sample` again; it stopped on
      2026-11-22.
- [ ] Activation records `flag.activated` with its issue; find out first why
      none has been written since 2026-11-24.
- [ ] Pure functions `flow/owner-decision-wait.ts`, `flow/slot-wait.ts` and
      `flow/proof-activation.ts`, each reporting resolved and still-open
      spans separately.
- [ ] A new `flow constraint` harness command (with `--json`) prints the three waits, WIP per stage,
      send-back share and host load against sessions, and names the largest
      wait. It writes nothing and leaves `flow/report.ts` alone.

### Step 2: Decision Pipeline

- [ ] [ADR 0191](../../docs/decisions/0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md)
      is accepted by the owner.
- [ ] A decision brief is a GitHub issue form with required fields: question,
      options, evidence links, recommendation, reversibility, what it
      unblocks, the default if agreed. Label `shape:decision`.
- [ ] `reserved.ts` and `matcher.ts` gain `product-scope` and
      `architecture`; `decision make` refuses both. Activating that is the
      owner's act.
- [ ] One unblock counter, `queue/unblock.ts`, counts transitive dependents
      once per item. Step 3 reuses it.
- [ ] A new `decision inbox` harness command renders the open decisions sorted by unblock
      count, oldest first on ties, and edits the pinned owner-items issue
      (#1923) in place.
- [ ] An untagged `approve` or `reject` on a decision issue closes it and
      notes the issues it unblocks; a tagged one is ignored.
- [ ] The challenger runs before a brief reaches the owner, and its strongest
      counter-argument is part of the brief.
- [ ] Seed batch: #2115 first, then kore-vps access for kore-agents, #1485,
      #1565 and #1594.

### Step 3: Dependency-Shaped Work

- [ ] [ADR 0192](../../docs/decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)
      is accepted by the owner.
- [ ] `bd-sync.py` and the lane protocol are versioned in the repository and
      installed by the `agents` role, instead of living only on kore-agents.
- [ ] Shape labels (`shape:decision`, `shape:contract`, `shape:impl`,
      `shape:live-proof`, `shape:activation`, `shape:dev-tooling`), a
      `## Files` section in every ticket, and `edge:hot-file` on blocked-by
      links that exist only because two tickets share a file.
- [ ] A new `queue lanes-ready` harness command (per lane) sorts ready items by priority,
      then unblock count, then age, without rewriting bd priorities.
- [ ] A new `plan graph-check` harness command (per feature) reports the critical path and
      cycles, and fails on a decision without a brief, an owner action with
      dependents, a ticket without a shape, an activation without a live-proof
      blocker, and two unblocked tickets sharing a file with no edge.
- [ ] A repo skill, `plan-feature`, builds a feature's whole chain and runs
      `graph-check` before anything is filed.
- [ ] Trial on the backup domain: one decision (what makes a backup
      restorable), one contract, about 10 implementations in parallel, two
      live proofs. Expected: depth 5 → 3, parallel items 2–5 → about 10, live
      gates 3 → 2.

### Step 4: Product Map and Domain Charters

- [ ] The owner settles the open decisions below.
- [ ] `docs/domains/context-map.md`: the domains, the cross-domain products,
      how they depend on each other, and terms that mean different things in
      different domains.
- [ ] One agent per domain drafts `docs/domains/<domain>/CHARTER.md` (what it
      offers and refuses, invariants, owned code), `CAPABILITIES.md` (each
      capability with status, flag, the products it supports and its items)
      and `GLOSSARY.md`.
- [ ] Every open item carries a `product-<name>` label; the cross-domain
      tickets above are split; the unfiled capabilities are filed.
- [ ] Checks: every capability names its flag and the products it supports;
      every term is defined once per domain; a PR touching code outside its
      product's owned paths is flagged.

### Step 5: Domain Documents Move

[ADR 0193](../../docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)
moves each domain's ADRs into `docs/domains/<domain>/decisions/`. There are
178 ADRs and 1,148 links in 661 files, and the harness `adr` domain, flag
verdict code, `write-adr` and four agent definitions hard-code
`docs/decisions`, so the move is expand, move, contract:

- [ ] **Expand:** the harness and `write-adr` find ADR `NNNN` by number in
      `docs/decisions/` or `docs/domains/*/decisions/`. Nothing moves.
- [ ] `write-adr` takes a domain and writes there. Numbers stay global.
- [ ] **Move,** one domain at a time, by a script: `git mv` the ADRs, rewrite
      every link, regenerate `docs/index.md`. A check fails on any link that no
      longer resolves.
- [ ] `docs/decisions/moved.md` maps each moved number to its new home, for
      links in GitHub issues and comments the repository cannot rewrite.
- [ ] The root `GLOSSARY.md` becomes the context map's term index; domain
      terms move to their domain glossary, and a term defined in two domains
      goes to the owner rather than being merged.
- [ ] **Contract:** the fallback is removed, and a check refuses a domain ADR
      filed at the root. `docs/agents/domain.md` describes the multi-context
      layout.

### Step 6: Product Lanes Run

- [ ] [ADR 0190](../../docs/decisions/0190-lanes-are-products-built-from-capabilities.md)
      is accepted by the owner.
- [ ] Each product has a standing lead only while it has ready work. Its
      researcher, challenger and judge are spawned on demand and load the
      domain's documents; expertise lives in the documents, not in a
      long-running session.
- [ ] A domain judge checks the domain's invariants, glossary and ADRs, and
      the existing `principles-review` checks AGENTS.md. Both must pass.
- [ ] A lead with no ready work sets its researcher to work ahead on the
      product's next decisions and plan, and lends its writers to busier
      products.
- [ ] Compute is provisioned to the planned parallelism (see the open
      decisions), and kore-agents keeps leads, researchers and live proofs.
- [ ] Live proofs are batched: several proof tasks per `kore local up`, in
      quiet hours.
- [ ] The lanes relaunch as product lanes from the context map, staggered.

## Open Decisions for the Owner

Each has a recommendation; the owner decides.

1. **The three merges** in the map: images (trust with supply), host
   (resilience with the vps host), and evidence with flag governance.
   Recommend accepting all three.
2. **Names: one domain or two?** Recommend two, serving and names and
   certificates: Gateway policy and zone and ACME change at different rates.
3. **#1585 and #1524:** recommend keeping #1524 in Evidence and activation
   and closing #1585 as its duplicate.
4. **Rebuild the box and host maintenance:** recommend two cross-domain
   products; a full rebuild is not a routine reboot.
5. **Mesh has no domain:** the scrape bypass (#2118, PR #2127) and ambient
   enrollment have no home. Recommend a small mesh and network-security
   domain, so the trade-off has one judge.
6. **Where extra compute comes from:** unit tests and checks in CI, a second
   or bigger host, writers as cloud sessions, or a mix. Recommend a mix: CI
   first, then writers off kore-agents.
7. **Whose challenger:** the domain's own, or one from another product.
   Recommend a domain challenger plus one cross-product challenger for any
   decision that reaches the owner, since a domain challenger shares the
   researcher's assumptions.
8. **Architecture, narrowly:** a new dependency or external service,
   superseding an accepted ADR, or a change of who owns a resource. Recommend
   this rather than "anything ADR-worthy", which would send the owner dozens
   of refinements.
9. **No consent by silence:** a default is never applied without a reply.
   Recommend keeping it, with one `approve all` comment for a batch.

Decided by recommendation unless the owner objects: one maintenance window
owned by Host and node (closing #1501); Signals and alerts owns the alert
contract; Secrets owns token rotation; the golden-path kit is its own domain;
#1556 lands before #1568; bd's events journal stays off; activation is
reported for local and kore-vps separately.

## Next

**Proposed (2026-11-28).** Nothing is built or moved. First action: the owner
reads this plan and ADRs 0190 to 0193, answers the open decisions, and
accepts or changes the ADRs. Step 1 can start before that, since it only adds
measurement.

## Done When

Every open item belongs to one product; each product runs as its own lane
from its own documents; decisions reach the owner only as researched,
challenged briefs in one inbox; and the flow constraint report shows the
owner's decision wait and the slot wait both falling against the Step 1
baseline.
