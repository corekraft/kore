---
status: active
summary: The capabilities Platform releases offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; the rollout record, the one rollback owner and platform pod sizing wait on #2526's decision.
last-verified: 2026-11-29
capabilities:
  [
    {
      id: release-chart-lock,
      title: Signed platform charts and a release chart lock from each tag,
      status: decided,
      flag: none,
      flag-reason: "Release tooling outside any cluster: the tag-only charts job publishes and attaches the lock in the release workflow, which the judge precheck treats as developer tooling (“The judge precheck treats the release workflow as developer tooling”), so no cluster behaviour waits on it",
      products: [platform-releases, evidence-activation, portal],
      items: [],
      decided-by: [44, 138],
      environments: {},
    },
    {
      id: main-chart-lock,
      title: Signed charts and a main chart lock from every push to main for local proofs,
      status: decided,
      flag: none,
      flag-reason: "“Publish signed configuration charts from main for local proofs” adds no flag: no kore code checks a chart signer, so a flag for the second signing identity would gate nothing, and the change declared no-behaviour-change",
      products: [platform-releases, local-environment, evidence-activation],
      items: [1370, 1371, 1372],
      decided-by: [138],
      environments: {},
    },
    {
      id: chart-lock-drift-check,
      title: A chart lock checked against the checkout before a run,
      status: decided,
      flag: none,
      flag-reason: "A read-only check that runs before any cluster work: it packages the checkout offline, and only --require-fresh-lock, which a proof passes, turns a drift into a refusal",
      products: [platform-releases, local-environment, evidence-activation],
      items: [1349, 1354],
      decided-by: [43, 138],
      environments: {},
    },
  ]
---

# Platform releases capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## release-chart-lock

On a tag, the `charts` job in `.github/workflows/release.yaml` packages each
configuration-phase chart with `.github/scripts/package-platform-charts.sh`
under a content-addressed version. It pushes the chart to the platform
registry, signs the pushed digest as `release.yaml@refs/tags/<tag>` and
verifies it. A separate job attaches `platform-charts.lock.json` to the
release, never replacing a different one. That lock is the release chart lock,
the only chart lock activation reads.

- **Decided by**
  [Managed platform images from the mirror](../images/decisions/0044-managed-platform-images-from-the-mirror.md)'s
  amendment (accepted), "the configuration-phase charts are published by digest
  at release", and
  [Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md)
  (accepted): "The release chart lock is the one attached to the release."
- **Flag:** none. The job runs in the release workflow and changes nothing in a
  cluster by itself; the judge precheck treats that workflow as developer
  tooling
  ([The judge precheck treats the release workflow as developer tooling](../factory/decisions/0105-the-judge-precheck-treats-the-release-workflow-as-developer-tooling.md)).
- **Products:** Platform releases itself; Evidence and activation, whose
  activation reads this lock; Operator portal and GitOps, whose Argo CD renders
  each delivered chart by its digest.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## main-chart-lock

On every push to `main`, the `charts-main` job packages the same charts with the
same script and pushes only a version that is absent. It signs as
`release.yaml@refs/heads/main` and verifies every lock entry. It then uploads
the main chart lock as a 30-day workflow artifact named by commit, never
attached to a release. `kore local` fetches that artifact for a commit
(`tools/kore/src/platform/chart-lock-fetch.ts`), so a chart fix reaches a local
proof in minutes, not after a release.

- **Decided by**
  [Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md)
  (accepted).
- **Flag:** none. [Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md) adds no flag: no kore code checks a chart signer, so
  a flag for the second identity would gate nothing.
- **Products:** Platform releases itself; Local environment, whose proofs run on
  it; Evidence and activation, which counts such a proof only when its chart
  digests equal the release lock's (#1373).
- **Items:** #1370 (the signer guard's per-job gate), #1371 (the `charts-main`
  job) and #1372 (fetching the main lock for a commit), all closed. None
  carries a shape label, so the status command counts no implementation item
  for it yet.
- **Environments:** none activated; it has no flag.

## chart-lock-drift-check

Chart versions are content-addressed, so a lock whose version for a handed-over
release differs from what the checkout packages to points at a chart without
the change under test. `kore local lock-check --platform-chart-lock <file>`
packages the checkout's charts offline and prints one row per handed-over
release with a verdict, exiting 1 on any drift. `kore local up` runs the same
comparison after the lock's schema check and before any cluster work. It warns
by default; `--require-fresh-lock`, which a proof passes, makes the drift a
refusal. A release missing from the lock or the packaging fails closed.

- **Decided by**
  [Deliver platform configuration through the platform Argo CD](../portal/decisions/0043-platform-configuration-through-argo-cd.md)'s
  lock-drift amendment (accepted, #1349, #1354, #1355), and kept as the gate a
  main lock passes by
  [Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md)
  (accepted): "`--require-fresh-lock` stays the gate".
- **Flag:** none. It only reads, and it runs before any cluster work.
- **Products:** Platform releases itself; Local environment, whose `kore local`
  commands run it; Evidence and activation, whose proofs pass
  `--require-fresh-lock`.
- **Items:** #1349 and #1354, both closed.
- **Environments:** none activated; it has no flag.

## Accepted decisions awaiting capability evidence

These are built or planned and rest on
[Platform releases reach vps by a recorded rollout and roll back by revert](decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md)
and
[Rollback goes through the release owner and host maintenance never drains](decisions/0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md),
and on the platform pod line of
[One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md).
The owner accepted [Platform releases reach vps by a recorded rollout and roll back by revert](decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md) and [Rollback goes through the release owner and host maintenance never drains](decisions/0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md) and [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md)'s platform-pod memory
line on 2026-11-30 in [#2526](https://github.com/corekraft/kore/issues/2526).
The rest of [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md) remains `proposed`. These entries no longer await an
owner decision; capability evidence and status recording remain separate,
as do delivery and flag activation. Acceptance supplies no live proof.

- **A recorded rollout to vps, with drift against the last record.** Built by
  #1497: `harness platform rollout-record` and `harness platform rollout-drift`.
- **One rollback owner per release.** The refusal of a Helm rollback of a
  release Argo CD owns is built behind `release-recovery-argocd-refusal`, off
  in every overlay (#1541). #2122 limits it to after `kore-config-delivery` is
  installed, and #1953 extends it to app releases.
- **Every platform pod sized from the vps measurement** (#1597, #1600, #1602),
  with the data-path flags `data-path-guaranteed-qos` and
  `data-path-priority-class` built (#1593, #1531). #2527 proves and activates
  the three sizing flags on vps.
