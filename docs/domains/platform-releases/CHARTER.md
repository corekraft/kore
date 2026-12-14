---
status: active
summary: Platform releases publishes the platform's charts signed, each under a content-addressed version with a chart lock, from every tag and every push to main, and keeps a main lock to local proofs. Under accepted "Platform releases reach vps by a recorded rollout and roll back by revert" and "Rollback goes through the release owner and host maintenance never drains", it also records each rollout to vps, rolls a release back through its one owner and sizes every platform pod from the measurement. It never builds or admits an image, installs a release, or sets the node's budget.
last-verified: 2026-11-29
owns:
  [
    "docs/domains/platform-releases/**",
    "docs/operations/support-and-upgrades.md",
    ".github/scripts/package-platform-charts.sh",
    "tools/kore/src/platform/chart-lock-fetch*",
    "tools/kore/src/platform/chart-lock-drift*",
    "tools/kore/src/platform/chart-version-status*",
    "tools/kore/src/platform/release-lock*",
    "tools/kore/src/platform/preflight-locks*",
    "tools/kore/src/platform/rollout-backup-gate*",
    "tools/kore/src/platform/release-recovery*",
    "tools/kore/integration/config/platform-charts-lock.spec.ts",
    "tools/harness/src/rollout/**",
    "tools/harness/src/cli/platform-commands*",
    "tools/harness/src/cli/platform-drift-commands.spec.ts",
    "tools/harness/src/cli/platform-help*",
    "tools/harness/src/ledger/schema-rollout*",
    "tools/*/integration/contracts/platform-releases/**",
  ]
---

# Platform releases

A platform release is a tag. The release workflow packages the platform's
configuration charts, signs them as release automation at that tag and attaches
the chart lock that names each chart by version and digest. Platform releases
is the domain that makes those charts and locks. It also decides which lock a
run may trust, how a release reaches vps and is undone, and how much memory
each platform pod asks for.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

- **Signed platform charts and a release chart lock from each tag**
  (capability `release-chart-lock`). The tag-only `charts` job packages each
  configuration-phase chart with `.github/scripts/package-platform-charts.sh`
  under a content-addressed version, pushes it to the platform registry, signs
  the pushed digest as `release.yaml@refs/tags/<tag>`, verifies it, and
  attaches `platform-charts.lock.json` to the release. It is the only chart lock
  that counts for activation. Decided by
  [Managed platform images from the mirror](../images/decisions/0044-managed-platform-images-from-the-mirror.md)'s
  amendment and
  [Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md).
- **Signed charts and a main chart lock from every push to main**
  (capability `main-chart-lock`). The `charts-main` job packages the same
  charts with the same script, pushes only a version that is absent, signs as
  `release.yaml@refs/heads/main`, and keeps the lock as a 30-day workflow
  artifact named by commit. It never attaches that lock to a release.
  `kore local` fetches the main chart lock for a commit, so a chart fix reaches
  a local proof without a release. Decided by
  [Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md).
- **A lock checked against the checkout before a run**
  (capability `chart-lock-drift-check`). `kore local lock-check` packages the
  checkout's charts offline and compares each handed-over release's version
  with the lock's, naming every chart that drifted. `kore local up` runs the
  same comparison before any cluster work: it warns by default, and with
  `--require-fresh-lock`, which a proof passes, it refuses. Decided by
  [Deliver platform configuration through the platform Argo CD](../portal/decisions/0043-platform-configuration-through-argo-cd.md)'s
  lock-drift amendment and kept as the gate by
  [Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md).

### Accepted decisions; delivery and activation tracked separately

The rest of this domain's offer rests on
[Platform releases reach vps by a recorded rollout and roll back by revert](decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md)
and
[Rollback goes through the release owner and host maintenance never drains](decisions/0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md),
both accepted by the owner on 2026-11-30 in #2526, and on the platform-pod
memory line of Host and node's
[One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md),
accepted in the same decision. The rest of [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md) remains `proposed`.
Acceptance does not activate a flag or supply the outstanding live proofs.

- **A recorded rollout to vps.** `harness platform rollout-record` writes the
  `platform.rolled-out` ledger event, with each lock's sha256 and each chart's
  name, version and digest. It refuses unless every authorized signer of both
  locks is release automation at that tag. `harness platform rollout-drift`
  compares the last event with `kore platform status`. Built by #1497
  ([Platform releases reach vps by a recorded rollout and roll back by revert](decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md)). Only that command writes the event: the ledger refuses
  `platform.rolled-out` from `ledger record`, as it does for every
  command-owned kind (AGENTS.md, Destruction requires consent: the stage
  ledger is append-only, written through its owning script). This is an
  invariant of this domain under accepted [Platform releases reach vps by a recorded rollout and roll back by revert](decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md).
- **One rollback owner per release** (#1541, #2122, #1953). A release Argo CD
  owns rolls back by a git revert of its record, never by `helm rollback`, and
  a kore-owned release rolls back by a reverted lock and a `kore platform up`.
  #1541 built the refusal behind `release-recovery-argocd-refusal`, off in
  every overlay. #2122 limits it to after `kore-config-delivery` is installed,
  and #1953 covers app releases. The flag is not activated until both land
  ([Rollback goes through the release owner and host maintenance never drains](decisions/0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md)). Once the flag is on, under accepted [Rollback goes through the release owner and host maintenance never drains](decisions/0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md), this domain's
  invariant is one rollback owner: no `helm rollback` runs against a release
  Argo CD owns (AGENTS.md, One owner per resource). It is not one today: with
  the flag off, kore's recovery still rolls back a canceled upgrade of such a
  release with Helm.
- **Every platform pod sized from the measurement** (#1597, #1600, #1602). Each
  container of the bootstrap, core, configuration and observability phases
  declares a CPU request and a memory request equal to its memory limit, taken
  from the vps measurement, behind a flag that is off everywhere. #1597 also
  carries the live proofs of `data-path-guaranteed-qos` and
  `data-path-priority-class` ([One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md), Every pod is sized).

## What it does not offer

Each line below is "not today". Each would come as a filed capability request,
unless it restates a rule cited beside it.

- **A main chart lock for a managed environment.** Not offered: the main
  identity is trusted for a local proof and nowhere else, and only the release
  chart lock counts for activation
  ([Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md#decision)).
- **Rolling a release back with `helm rollback` while Argo CD owns it.** Not
  offered once `release-recovery-argocd-refusal` is activated (#1541; [Rollback goes through the release owner and host maintenance never drains](decisions/0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md),
  `accepted`): a release has one desired-state owner, and Argo CD's self-heal
  would undo the rollback
  ([Platform principles](../../principles/platform/README.md), One owner per resource;
  [Deliver platform configuration through the platform Argo CD](../portal/decisions/0043-platform-configuration-through-argo-cd.md#decision)).
  Until then the flag is off in every overlay, and kore's recovery still rolls
  a canceled upgrade of such a release back with Helm.
- **Verifying chart signatures when a lock is loaded.** Platform releases does
  not offer it today. It would come as a filed capability request. [Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md)
  keeps it as a watch item whose trigger is a managed environment reading a
  main lock.
- **Pruning published charts.** Platform releases does not offer it today.
  Nothing is pruned until the owner sets a storage figure
  ([Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md#decision)).
- **A rollout to vps that runs by itself.** Platform releases does not offer it
  today. It would come as a filed capability request. [Platform releases reach vps by a recorded rollout and roll back by revert](decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md) (`accepted`)
  plans each rollout as an explicit run.
- **A notice when vps lags the latest release.** Platform releases does not
  offer it today; it would come as a filed capability request. [Platform releases reach vps by a recorded rollout and roll back by revert](decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md)
  (`accepted`) records the owner's 2026-11-30 decision in #2526: a notice
  only, not a block, after more than 30 days or a security-fix release.
- **An emergency revert that skips the judge.** Platform releases does not
  offer it today; it would come as a filed capability request. A platform
  revert is a pull request, judged like any other.
- **Undoing a CRD-changing pin upgrade.** Platform releases does not offer it
  today; it would come as a filed capability request. [Platform releases reach vps by a recorded rollout and roll back by revert](decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md) (`accepted`)
  makes such an upgrade forward-only once rolled out.
- **Sizing an app's pods, the node's budget or its quotas.** Platform releases
  does not offer it today; it would come as a filed capability request. Under
  [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md) (`proposed`), Host and node owns the capacity budget, the kubelet
  reserves and the suborg quotas, and the app record carries each app's sizing
  ([One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md)).
- **Building, mirroring or signing an image.** Platform releases does not offer
  it today; it would come as a filed capability request. Images owns the mirror
  and the release image lock
  ([Managed platform images from the mirror](../images/decisions/0044-managed-platform-images-from-the-mirror.md)).

## Next to other domains

- **Catalog engine** installs each release in the catalog's order, waits on its
  readiness and resumes a partial run. It applies what this domain decides:
  `reconcile.ts` calls this domain's `recoverRelease` for a canceled upgrade.
- **Operator portal and GitOps** runs Argo CD and keeps the ownership facts
  this domain's refusal reads: `releaseOwner` and `helmInstalledComponents` in
  `tools/kore/src/config/ownership.ts`
  ([Deliver platform configuration through the platform Argo CD](../portal/decisions/0043-platform-configuration-through-argo-cd.md)).
  It also renders the delivered charts by the lock's digests.
- **Images** owns the release image lock and the platform mirror. It also
  keeps the previous digests a revert needs, behind `registry-revert-keep`
  (`tools/kore/src/images/lock-digests.ts`).
- **Evidence and activation** reads the release chart lock when a flag turns
  on, and counts a main-lock proof only when its chart digests equal the
  release lock's (#1373, [Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md)). It owns that check; this domain owns the
  locks it compares.
- **Host and node** owns the capacity budget, its verdict over the platform's
  requests (`platform-requests.ts`), the maintenance window and the cold-boot
  drill ([The VPS host is converged by an Ansible playbook in the repository](../host-node/decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md), and [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md), `proposed`). This domain sizes the platform pods the budget
  subtracts.
- **Local environment** runs `kore local up` and `kore local lock-check`; the
  module that fetches and checks the chart lock for it
  (`tools/kore/src/cli/local-chart-lock.ts`) calls this domain's code.
- **App release pipeline** rolls an app back through a git revert of its
  record (#1577). This domain owns the refusal of a Helm rollback of an Argo
  CD-owned release, and #1953 extends it to app releases.
- **Database change safety** owns the soak window a contract release waits on
  and its verdict (`tools/kore/src/config/app-soak*`, #1579).
- **Data protection and recovery** asks for a platform rollout that changes a
  database or OpenBao to be refused unless it is restorable (#1655).
- **Factory delivery loop** treats the release workflow as developer tooling
  ([The judge precheck treats the release workflow as developer tooling](../factory/decisions/0105-the-judge-precheck-treats-the-release-workflow-as-developer-tooling.md)).
  It owns the signer guard, whose per-job gate admits `charts-main` (#1370), and
  the merge path every release pull request takes.
- **Host maintenance with no hand** needs every release back to Ready after a
  reboot in the window (#1545). It would file a request here for anything that
  needs from a release.

## Invariants

- **Only the release chart lock counts for activation.** A main chart lock
  feeds a local proof only. A proof on it counts for activation only when its
  chart digests equal the release lock's; any difference means a new proof
  ([Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Deploy often from one trusted release).
- **A chart version names its content.** A version is
  `0.0.0-<12 hex of the staged chart tree's sha256>`. A version that already
  exists is never pushed again, and a push whose digest differs from the
  registry's fails
  ([Managed platform images from the mirror](../images/decisions/0044-managed-platform-images-from-the-mirror.md)'s
  amendment, Versions are content-addressed;
  [AGENTS.md](../../principles/platform/README.md), Pin everything).
- **Every published chart is signed and verified before its lock is kept.**
  The tag job signs as release automation at the tag, `charts-main` as `main`,
  and each verifies every lock entry before it uploads the lock
  ([Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md#decision);
  [Managed platform images from the mirror](../images/decisions/0044-managed-platform-images-from-the-mirror.md)'s
  amendment).
- **One publish per commit at a time.** `charts` and `charts-main` share the
  concurrency group `charts-${{ github.sha }}` and never cancel a running
  publish
  ([Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md#decision)).
- **A stale lock is caught before any cluster work.** The lock is checked
  against the checkout before a run touches a cluster, and a handed-over
  release missing from the lock or the packaging fails closed, naming it
  ([Deliver platform configuration through the platform Argo CD](../portal/decisions/0043-platform-configuration-through-argo-cd.md)'s
  lock-drift amendment;
  [AGENTS.md](../../principles/safety/README.md), Validate before touching a cluster).
- **Dark until proven.** A change to how a release recovers or is sized ships
  behind a flag that is off in every overlay. Only `harness flag activate` turns
  it on, after a recorded live-run outcome for that flag and environment
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).
- **Status and drift never mutate.** `kore platform status`, the chart version
  rows and `harness platform rollout-drift` only read
  ([Safety principles](../../principles/safety/README.md), Read-only by default).
- **Removing what a flag installed needs consent.** Turning a flag off leaves
  its release in place. Only an explicit uninstall that names the environment
  and the release removes it, under the destructive-consent gate
  ([Safety principles](../../principles/safety/README.md), Destruction requires consent).
- **Side effects through the runner.** The release code reaches `helm`, `gh`
  and `kubectl` only through the injectable runner, so each rule is testable
  without a cluster
  ([Code principles](../../principles/code/README.md), Side effects behind an interface).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them.

- `.github/scripts/package-platform-charts.sh`: the one packaging script both
  chart jobs and `kore local lock-check` run, and its integration spec
  `platform-charts-lock.spec.ts`, which reads the `charts` and `charts-main`
  jobs.
- `tools/kore/src/platform/`: `chart-lock-fetch*` (the main chart lock for a
  commit), `chart-lock-drift*` (the lock against the checkout),
  `chart-version-status*` (the chart version rows of `kore platform status`),
  `release-lock*` and `preflight-locks*` (whether a lock is a release lock, and
  the locks a managed environment needs), `rollout-backup-gate*` (the backup
  a rollout that changes a database or OpenBao takes first, and its refusal
  without a restorable backup, dark behind `database-backups`), and
  `release-recovery*` (a canceled upgrade's recovery and the refusal for a
  release Argo CD owns).
- `tools/harness/src/rollout/**`, the `harness platform` commands and help, and
  the ledger's rollout schema (`schema-rollout*`): the rollout record and the
  drift comparison.
- `docs/operations/support-and-upgrades.md`: the support window, the upgrade
  order and the rollback runbook.
- `tools/*/integration/contracts/platform-releases/**`: the contract tests this
  domain writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed:
  - `.github/workflows/release.yaml`. It holds this domain's `charts` and
    `charts-main` jobs beside Images' `release` and `mirror` jobs, so the two
    lanes settle it when Images drafts its charter.
  - `tools/kore/src/cli/local-chart-lock.ts`. It fetches and checks the chart
    lock, and also composes Operator portal and GitOps', App release pipeline's
    and Suborg tenancy's delivery values.
  - `tools/kore/src/platform/gated-release*`. The fail-fast check on a release
    left behind by a flag turned off belongs with the catalog engine's
    diagnosis.
  - The sizing values. They live in each component's values files under
    `infra/environments/`, which the component's own domain owns. #1597,
    #1600 and #1602 edit them.
  - `release-records.ts`, which joins this domain's `harness platform`
    commands with Evidence and activation's `harness flag` commands.
- `release-recovery.ts` straddles: the uninstall of a release that never
  deployed is the catalog engine's resume from a partial run, and the rollback
  refusal is this domain's. The ownership check reports it for the two to
  settle.

## Capability requests

Platform releases files requests against:

- **Operator portal and GitOps:** the ownership facts the refusal reads
  (`releaseOwner`, and whether `kore-config-delivery` is installed) (#1541,
  #2122).
- **Catalog engine:** threading whether delivery is installed through
  `reconcileConfiguration`, `reconcileComponent` and
  `recoverUndeployedRelease` (#2122), and applying the sizing values in the
  catalog's order ([Platform releases reach vps by a recorded rollout and roll back by revert](decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md)).
- **Host and node:** the vps measurement the sizing values come from, and the
  budget the sized platform pods are subtracted from ([One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md)).
- **Images:** the release image lock that a rollout record names beside the
  chart lock ([Managed platform images from the mirror](../images/decisions/0044-managed-platform-images-from-the-mirror.md)).
- **Factory delivery loop:** the signer guard's per-job gate that admits
  `charts-main` (#1370, closed).

The context map's row for this domain names Host and node, Operator portal and
GitOps and the catalog engine; Images and Factory delivery loop are added here,
and that follow-up is the context map's owner's.

No request is filed against Platform releases yet. Host maintenance with no
hand names this domain among those it needs, and #1655 (Data protection and
recovery) spans it and waits on its split (#2303 to #2305). Capabilities found
while drafting this charter are filed as requests against this domain:

- #2526: the owner accepted [Platform releases reach vps by a recorded rollout and roll back by revert](decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md) and [Rollback goes through the release owner and host maintenance never drains](decisions/0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md) and [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md)'s platform-pod
  memory line on 2026-11-30, including the vps lag notice threshold.
  Delivery, capability evidence and activation remain separate.
- #2527: prove and activate the platform sizing flags on vps, which the [Product Lanes Plan](../../../infra/plans/18-product-lanes.md)'s
  map lists as unfiled activation steps.

## Open questions

- **#2122 changes the catalog engine's code.** It threads a value through
  `reconcile*`, which the context map starts the catalog engine from. A pull
  request outside its product's paths is an audit finding, not a block, so the
  two lanes settle it when the catalog engine's charter is drafted.
- **Who owns `release.yaml`.** See Owned code.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[Publish signed configuration charts from main for local proofs](decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md)
(`accepted`),
[Platform releases reach vps by a recorded rollout and roll back by revert](decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md)
(`accepted`) and
[Rollback goes through the release owner and host maintenance never drains](decisions/0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md)
(`accepted`). They moved into `decisions/` here with #2427. [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md) is Host
and node's and remains `proposed` except for its platform-pod memory line,
accepted with these ADRs on 2026-11-30 under #2526.
