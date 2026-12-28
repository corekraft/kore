---
status: active
summary: Admission policy holds the application admission gate, which stays closed until bootstrap opens it for the current generation after every component is ready, the Gatekeeper engine that ships every constraint in dryrun, the one procedure that promotes a constraint to deny from recorded zero-violation evidence, the shared workload defaults, and the admission rules that a hosted app or another product asks for by a recorded request. Admission policy owns the constraint and the rule of such a request. The asking domain keeps its decision and its ADR. Without a recorded request, Admission policy never owns another domain's constraint, rule or ADR. The gate-check command only closes the gate.
last-verified: 2026-12-19
owns:
  [
    "docs/domains/policy/**",
    "infra/policies/gatekeeper/promotions/**",
    "infra/policies/gatekeeper/templates/koreapplicationadmission.yaml",
    "infra/policies/gatekeeper/tests/applicationadmission.yaml",
    "infra/policies/gatekeeper/tests/constraints/applicationadmission-*.yaml",
    "infra/policies/gatekeeper/tests/objects/gate-*.yaml",
    "infra/policies/gatekeeper/tests/workloaddefaults.yaml",
    "infra/policies/gatekeeper/tests/objects/wd-*.yaml",
    "infra/policies/gatekeeper/tests/templates/koreapprule*.yaml",
    "infra/policies/gatekeeper/tests/apprule*.yaml",
    "infra/policies/gatekeeper/tests/constraints/apprule-*.yaml",
    "infra/policies/gatekeeper/tests/objects/ar-*.yaml",
    "infra/policies/gatekeeper/tests/templates/korebackupwatcherjob*.yaml",
    "infra/policies/gatekeeper/tests/backupwatcherjob*.yaml",
    "infra/policies/gatekeeper/tests/constraints/backupwatcherjob-*.yaml",
    "infra/policies/gatekeeper/tests/objects/bw-*.yaml",
    "tools/kore/integration/config/backupwatcherjob-overlay.spec.ts",
    "infra/policies/gatekeeper-backup-watcher/**",
    "tools/kore/integration/config/backupwatcherjob-install.spec.ts",
    "tools/kore/integration/contracts/policy/**",
    "infra/charts/admission-gate/**",
    "infra/charts/kore-policy-sync/**",
    "infra/charts/kore-workload-defaults/**",
    "infra/charts/kore-workload-defaults-templates/**",
    "infra/catalog/gatekeeper-exemptions.yaml",
    "tools/kore/src/cli/commands-policy*",
    "tools/kore/src/config/policy-*.ts",
    "tools/kore/src/config/exemption-*.ts",
    "tools/kore/src/platform/admission-gate*",
    "tools/kore/src/platform/admission-probe*",
    "tools/kore/src/platform/gatekeeper-admission*",
    "tools/kore/src/platform/gate-*",
    "tools/kore/src/platform/gate.live.spec.ts",
    "tools/kore/src/platform/policy-promotion*",
    "tools/kore/integration/cli-policy.spec.ts",
    "tools/kore/integration/config/admission-gate-chart.spec.ts",
    "tools/kore/integration/config/config-policy-promotion*.spec.ts",
    "tools/kore/integration/platform/admission-gate*.spec.ts",
    "tools/kore/integration/platform/admission-gate-support.ts",
    "tools/kore/integration/platform/admission-probe*.spec.ts",
    "tools/kore/integration/platform/gate-proof-access.spec.ts",
  ]
---

# Admission policy

A workload runs on the platform only once the platform has proved it is ready
to admit it. Admission policy is the domain that decides that. It holds the
application admission gate, which stays closed until bootstrap opens it for the
current generation. It holds the Gatekeeper engine that ships every constraint
in dryrun, so that a new rule observes before it refuses. It holds the one
procedure that moves a constraint from dryrun to deny, from recorded evidence,
and the shared workload defaults that app workloads are checked against.

It does not hold the rules its constraints check. Each domain's constraints are
that domain's, and this charter says where the line falls
([Next to other domains](#next-to-other-domains)). Admission policy holds one
more kind of rule as its own resource. That kind is the admission rule that a
hosted app asks for through a recorded capability request. The app writes no
rule.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).
The domain is dormant: it has no lane until owner-main starts one. Until then
its items wait like any unranked item.

## What it offers

- **The application admission gate** (capability `admission-gate`). The gate is
  one Gatekeeper constraint, `KoreApplicationAdmission`, which bootstrap writes
  at runtime rather than keeping in the repository. It names Pods, Deployments,
  StatefulSets, DaemonSets, Jobs, CronJobs, ReplicaSets, ReplicationControllers
  and PostgreSQL claims outside the platform namespaces, and namespace
  activations; while the gate is closed or stale (another generation), it is the
  rule that refuses them. Every bootstrap run closes the gate first and opens it
  for the current generation only as its last step, after every component reads
  ready in that same run. `kore platform gate-check` can only close it. The
  `kore app up` check reads the gate before it verifies, stages or applies
  anything. Today the constraint ships in dryrun, like its siblings, so the
  cluster refuses nothing from it yet; promotion to deny waits for a live run
  that admits an application
  ([The application admission gate, closed at the end of the foundation](decisions/0054-application-admission-gate-closed-at-foundation.md#decision)).
  Decided by
  [Gate application admission on complete, fail-closed bootstrap](decisions/0004-fail-closed-application-admission-gate.md#decision),
  [The application admission gate, closed at the end of the foundation](decisions/0054-application-admission-gate-closed-at-foundation.md#decision)
  and
  [Platform readiness manifest, evidence, and the closing gate](../catalog-engine/decisions/0067-platform-readiness-manifest-and-evidence.md#decision).
  The chart `admission-gate` binds only the bootstrap group to the gate's
  writes, to the namespace activation label and to a read of the local signing
  key's Secret by name; the key itself is Images'.
- **Every constraint starts in dryrun** (capability `audit-first-constraints`).
  Every Gatekeeper constraint in the repository ships with
  `enforcementAction: dryrun`, so it reports violations and admits everything.
  The catalog installs the templates, then the constraints, as two manifests
  (`kore-policy-templates`, then `kore-policy-constraints`). Each family's suite
  runs offline with the pinned `gator`, in `mise run test-gatekeeper` and in CI.
  Decided by
  [Gatekeeper policy families ship in audit mode, tested with gator](decisions/0017-gatekeeper-policy-families-audit-first.md#decision).
- **Constraint promotion and rollback from recorded audit evidence**
  (capability `constraint-promotion`). `kore policy record` keeps one
  constraint's audit timestamp and violation count per environment in its
  promotion record. `kore policy promote` changes exactly one constraint from
  dryrun to its recorded target, and refuses with no record, no evidence for the
  environment, any violation, or evidence older than 14 days.
  `kore policy rollback` returns it to dryrun and keeps its evidence.
  `kore validate` applies the same checks. The commands call no cluster; the change is a pull request.
  Where Argo CD owns the constraint, a new platform chart lock lets `kore platform up` move its digest, and Argo CD applies it. Decided by
  [Evidence for identity and policy enforcement](decisions/0059-identity-policy-evidence.md#decision) and
  [A repeatable constraint promotion and rollback procedure](decisions/0072-constraint-promotion-procedure.md#decision).
  No committed constraint is promoted yet, and the opt-in live round trip
  (`test:live:policy`) has not run ([A repeatable constraint promotion and rollback procedure](decisions/0072-constraint-promotion-procedure.md#consequences)).
- **A hosted app** asks Admission policy for its own admission rule through a
  recorded capability request. Admission policy proves the rule offline with
  gator. Admission policy observes the rule first. The rule then moves to
  enforce one environment at a time, and each move is a git change that Argo CD
  syncs. Decided by
  [A hosted app asks Admission policy for its own admission rule](decisions/0305-a-hosted-app-asks-admission-policy-for-its-own-admission-rule.md).

### Not yet a capability

- **The shared workload defaults** (`kore-workload-defaults`, flag
  `workload-defaults-admission`, in dryrun). The constraint checks an app
  workload for two replicas, a rolling update of one surge pod with no
  unavailable pod, a memory request equal to its limit and no priority class
  ([Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md),
  accepted 2026-12-02; [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md)).
  [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md) is accepted, so the decision no longer waits. The constraint is not
  yet a capability: its PodDisruptionBudget rule and its autoscaled-replica rule
  are #2004, which must land before the constraint can be promoted
  ([A repeatable constraint promotion and rollback procedure](decisions/0072-constraint-promotion-procedure.md#decision)).
  Products once decided: golden-path, name-serving, data-services, host-node and
  policy.

## What it does not offer

Each line below is "not today". Each one restates an accepted rule and cites it,
or it would come as a filed capability request.

- **Opening or closing the gate, or writing a namespace activation label, from
  an identity outside the bootstrap group.** Not offered: developers cannot
  change the gate, the namespace activation, the admission policy or a
  deployment identity ([Gate application admission on complete, fail-closed bootstrap](decisions/0004-fail-closed-application-admission-gate.md#decision);
  [The application admission gate, closed at the end of the foundation](decisions/0054-application-admission-gate-closed-at-foundation.md#decision),
  Who may write).
- **Exempting a Pod from a closed gate by its owner reference.** Not offered:
  the closed gate spares the cluster's own controllers by identity, never by
  owner reference, which anyone can forge
  ([Platform readiness manifest, evidence, and the closing gate](../catalog-engine/decisions/0067-platform-readiness-manifest-and-evidence.md#decision)).
- **Promoting a constraint without its own evidence.** Not offered: a promotion
  needs a record, zero violations and evidence no older than 14 days for the
  environment it is validated in, and a constraint with no enforcement action is
  refused, not warned ([Evidence for identity and policy enforcement](decisions/0059-identity-policy-evidence.md#decision);
  [A repeatable constraint promotion and rollback procedure](decisions/0072-constraint-promotion-procedure.md#decision)).
- **Promoting the application gate to deny before its live proof.** Not offered
  yet: the gate goes to deny only after the gate-open step has run live and
  admitted an application ([The application admission gate, closed at the end of the foundation](decisions/0054-application-admission-gate-closed-at-foundation.md#decision);
  [Platform readiness manifest, evidence, and the closing gate](../catalog-engine/decisions/0067-platform-readiness-manifest-and-evidence.md#decision),
  Promotion stays separate).
- **Violation messages in a promotion record or in the repository.** Not
  offered: a record keeps the audit timestamp and the violation count only
  ([A repeatable constraint promotion and rollback procedure](decisions/0072-constraint-promotion-procedure.md#decision)).
- **A `kore policy` command that changes the cluster.** Not offered: the
  commands run no `kubectl`, `helm` or cluster call
  ([A repeatable constraint promotion and rollback procedure](decisions/0072-constraint-promotion-procedure.md#decision)).
- **An exemption that is not reviewed.** Not offered: each exemption from a
  constraint with violations is recorded as a reviewed exception
  ([Gatekeeper policy families ship in audit mode, tested with gator](decisions/0017-gatekeeper-policy-families-audit-first.md#decision)).
- **Collecting audit evidence by a command.** Not offered yet: evidence is
  entered from `kubectl get` output today, and [Evidence for identity and policy enforcement](decisions/0059-identity-policy-evidence.md) names a collection
  command "a later option". It would come as a filed capability request
  ([Evidence for identity and policy enforcement](decisions/0059-identity-policy-evidence.md#consequences)).

## Next to other domains

- **Images** owns image admission: the `KoreImageDigest` constraint, the
  `image-policy` chart, and the signer trust that each environment's image
  authority renders ([Trust images by release-automation signature, not by registry](../images/decisions/0005-release-automation-signed-image-trust.md), [The image trust authority](../images/decisions/0028-image-trust-authority.md), [Application namespace image admission](../images/decisions/0032-application-namespace-image-admission.md), [Require digest-pinned images and read the smoke token from the cluster](../images/decisions/0073-digest-required-admission.md), [Namespaces delivered from git are enrolled in image admission by their creator](../images/decisions/0181-namespaces-delivered-from-git-are-enrolled-in-image-admission-by-their-creator.md) and [an application image is bound to its record by one enforce policy per record over its release digests](../images/decisions/0185-an-application-image-is-bound-to-its-record-by-one-enforce-policy-per-record-over-its-release-digests.md); the signer part
  of [Evidence for identity and policy enforcement](decisions/0059-identity-policy-evidence.md#decision) is
  Images'). [Evidence for identity and policy enforcement](decisions/0059-identity-policy-evidence.md)'s OPA part is Identity and access'.
- **Name serving** owns the hostname constraint (#1642), its
  `kore-hostname-ownership*` charts and its tests. The `kore-policy-sync` chart
  here replicates five kinds. HTTPRoutes, Namespaces and Organizations are what
  that constraint reads ([Bring organization domains by delegation, with one platform default zone each](../names-certificates/decisions/0042-organization-domains-by-delegation.md#decision)).
  PodDisruptionBudgets and HorizontalPodAutoscalers are what the workload-defaults
  constraint reads. The chart is gated by `policy-inventory`.
- **Mesh and network security** owns the `KoreMeshEnrollment` constraint, and
  **Secrets** owns `KoreSecrets`, with their `mesh-*` and `sec-*` test objects.
- **Evidence and activation** owns clearances and outcomes, including the
  evidence a promotion reads. This domain owns only the promotion procedure
  ([Evidence for identity and policy enforcement](decisions/0059-identity-policy-evidence.md) and [A repeatable constraint promotion and rollback procedure](decisions/0072-constraint-promotion-procedure.md)).
- **Catalog engine** owns the readiness manifest that decides when the gate
  opens, the bootstrap run around it, `kore platform status` and the
  `kore-policy-templates` and `kore-policy-constraints` components in
  `infra/catalog/components.yaml`. The rerun rule is the catalog engine's: a
  rerun of bootstrap changes nothing, and a first run from an existing profile
  converges ([Platform readiness manifest, evidence, and the closing gate](../catalog-engine/decisions/0067-platform-readiness-manifest-and-evidence.md#decision);
  [AGENTS.md](../../principles/safety/README.md), Every operation is safe to retry). [Platform readiness manifest, evidence, and the closing gate](../catalog-engine/decisions/0067-platform-readiness-manifest-and-evidence.md) is
  the catalog engine's by classification; this charter cites it only for the
  gate's closing, the controller exemption and the evidence the gate writes.
- **Identity and access** (dormant) owns OPA, `infra/policies/opa/**`, and the
  workload-identity rule ([Derive identity from ServiceAccounts and layer authorization](../identity/decisions/0007-workload-identity-and-layered-authorization.md)).
- **Golden-path app kit** and **App release pipeline** own the workload charts
  and the delivery whose workloads the gate admits or refuses. **Host and node**
  owns the node capacity that [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md)'s defaults assume.

## Invariants

- **The gate starts closed on every bootstrap run.** It opens only for the
  current generation, and only after every component reads ready in that run.
  While it is closed or stale, `kore app up` refuses the application mutations
  it covers; the cluster refuses them too once the constraint is promoted to
  deny ([The application admission gate, closed at the end of the foundation](decisions/0054-application-admission-gate-closed-at-foundation.md#decision);
  [Gate application admission on complete, fail-closed bootstrap](decisions/0004-fail-closed-application-admission-gate.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Fail closed).
- **Only the bootstrap group writes the gate.** The gate and the namespace
  activation label have one writer, the bootstrap group, and a non-bootstrap
  identity can set neither
  ([The application admission gate, closed at the end of the foundation](decisions/0054-application-admission-gate-closed-at-foundation.md#decision);
  [AGENTS.md](../../principles/platform/README.md), One owner per resource).
- **Gate-check only closes.** Re-evaluating the readiness manifest can close the
  gate and record closed evidence; it never opens the gate
  ([Platform readiness manifest, evidence, and the closing gate](../catalog-engine/decisions/0067-platform-readiness-manifest-and-evidence.md#decision)).
- **The closed gate exempts the cluster's own controllers by identity, never by
  owner reference** ([Platform readiness manifest, evidence, and the closing gate](../catalog-engine/decisions/0067-platform-readiness-manifest-and-evidence.md#decision)).
- **New constraints start in dryrun, the gate included.** A constraint leaves
  dryrun only through its own promotion record
  ([Gatekeeper policy families ship in audit mode, tested with gator](decisions/0017-gatekeeper-policy-families-audit-first.md#decision);
  [Evidence for identity and policy enforcement](decisions/0059-identity-policy-evidence.md#decision);
  [AGENTS.md](../../principles/platform/README.md), A change activates in stages, each on proof).
- **A promotion needs clean, recent evidence.** Zero violations and evidence no
  older than 14 days, for the environment it is validated in
  ([Evidence for identity and policy enforcement](decisions/0059-identity-policy-evidence.md#decision);
  [A repeatable constraint promotion and rollback procedure](decisions/0072-constraint-promotion-procedure.md#decision)).
- **Promotion and rollback change files, never a cluster.** They name their
  environment, and they change exactly one constraint
  ([A repeatable constraint promotion and rollback procedure](decisions/0072-constraint-promotion-procedure.md#decision);
  [AGENTS.md](../../principles/safety/README.md), Every mutation names its environment).
- **A promotion record holds no violation message.** It keeps the audit
  timestamp and the violation count only
  ([A repeatable constraint promotion and rollback procedure](decisions/0072-constraint-promotion-procedure.md#decision)).
- **A reviewed exception is recorded.** Every exemption from a violation is an
  entry in the exemption list, never a silent skip
  ([Gatekeeper policy families ship in audit mode, tested with gator](decisions/0017-gatekeeper-policy-families-audit-first.md#decision)).
- **The application gate goes to deny only after its live proof.** A live run
  must admit an application first
  ([The application admission gate, closed at the end of the foundation](decisions/0054-application-admission-gate-closed-at-foundation.md#decision);
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision),
  accepted: live proof gates a flag's turning on, not a merge).
- **Policies have tests beside them, and the pinned tools run them.** Each
  family's suite runs offline with the pinned `gator`; live round trips are
  opt-in ([Gatekeeper policy families ship in audit mode, tested with gator](decisions/0017-gatekeeper-policy-families-audit-first.md#decision);
  [Platform principles](../../principles/platform/README.md), Pin everything).
- **Gatekeeper down: Kore will refuse application changes.** The target is that the Gatekeeper webhook sets `failurePolicy` to `Fail` for application namespaces only, and that platform namespaces never reach the webhook. When Gatekeeper is down, Kore will refuse application creates, updates and namespace activations, and running pods will keep serving. Owner-main decided this on 2026-12-17 (issue 6301); the owner approved this charter line the same day. [Application admission fails closed during a Gatekeeper outage](decisions/0300-application-admission-fails-closed-during-a-gatekeeper-outage.md) records it. The repository does not set it yet.

## Owned code

The `owns:` globs above are the claim; the ownership check reads them.

- `docs/domains/policy/**`: this charter, its capabilities, its glossary and,
  once they move, its decisions (#2438).
- The gate: `infra/policies/gatekeeper/templates/koreapplicationadmission.yaml`,
  its suite (`tests/applicationadmission.yaml`,
  `tests/constraints/applicationadmission-*.yaml`, `tests/objects/gate-*.yaml`)
  and `infra/charts/admission-gate/**`, whose RBAC binds only the bootstrap
  group.
- The workload defaults: `infra/charts/kore-workload-defaults/**`,
  `infra/charts/kore-workload-defaults-templates/**`, and their suite
  (`tests/workloaddefaults.yaml`, `tests/objects/wd-*.yaml`).
- `infra/policies/gatekeeper/promotions/**`: the promotion records
  ([Evidence for identity and policy enforcement](decisions/0059-identity-policy-evidence.md); none is committed yet).
- `infra/charts/kore-policy-sync/**`: the one Gatekeeper `Config`, named
  `config`, that replicates what the constraints read. Its hostname entries are
  Name serving's rule; the replication is here.
- `infra/catalog/gatekeeper-exemptions.yaml`: the exemption list. The map names
  this file for this domain, though it sits beside the catalog engine's
  components.
- `tools/kore/src/cli/commands-policy*`, `tools/kore/src/config/policy-*.ts` and
  `exemption-*.ts`: `kore policy`, the policy checks `kore validate` runs and the
  exemption checks.
- `tools/kore/src/platform/`: `admission-gate*`, `admission-probe*`,
  `gatekeeper-admission*`, `gate-*` (the gate's proof, its access and its live
  support), `gate.live.spec.ts`, and `policy-promotion*` with its live spec.
- The integration specs named in `owns:`: `cli-policy.spec.ts`,
  `config/admission-gate-chart.spec.ts`, `config/config-policy-promotion*.spec.ts`,
  `platform/admission-gate*`, `platform/admission-probe*` and
  `platform/gate-proof-access.spec.ts`.
- Not claimed:
  - The constraints and suites of the other domains inside
    `infra/policies/gatekeeper/`: `koresecrets*` and `sec-*` (Secrets);
    `koremeshenrollment*` and `mesh-*` (Mesh and network security);
    `hostnameownership*` and `host-*` (Name serving); `koreimagedigest*` and
    `img-*` (Images, whose charter is not merged yet).
  - `infra/charts/image-policy/**` (Images) and `infra/charts/kore-hostname-ownership*/**`
    (Name serving).
  - The families no charter or map row names: `KoreContainerSecurity`,
    `KoreRBAC`, `KoreRetention`, `KoreWorkloadIdentity` and the PVC ownership
    suite. See [Open questions](#open-questions).
  - `infra/policies/opa/**` (Identity and access) and `infra/charts/opa-authorizer/**`.
  - `tools/kore/src/platform/readiness*`, `status*` and `bootstrap*`, and the
    `commands-infra.ts` wiring of `platform gate-check` (the catalog engine's).
  - `tools/kore/src/app/**`: the `kore app up` code reads the gate, and no merged
    charter claims it yet.
  - `skills/add-policy/`, the developer skill for OPA and Gatekeeper policy.

## Capability requests

Admission policy files no request yet, and the context map's who-asks-whom
table names no request against it. Drafting found no capability another domain
must build here. Its one open item, #2004, is its own work and needs no request.

## Open questions

- **Who owns `KoreContainerSecurity`, `KoreRBAC`, `KoreRetention`,
  `KoreWorkloadIdentity` and the PVC ownership suite?** The context map says
  each domain owns its own constraints, and it names an owner for some of them
  only. This charter claims none of these families, so they stay unowned (the
  ownership check summarises them) until the domain whose rule each one checks
  settles it. The lanes settle it when that charter is drafted; no owner
  decision is asked.
- **Does `kore-policy-sync` keep its `policy-inventory` gate?** [Gatekeeper: the workload-defaults constraint audits the PodDisruptionBudget and the autoscaled replica count](https://github.com/corekraft/kore/issues/2004)
  asks that the PodDisruptionBudget rule not be gated on
  `platform-hostname-ownership`, and that one `Config` carry both needs.
  `platform-hostname-ownership` stays Name serving's; the chart's shape follows
  that issue.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[Gate application admission on complete, fail-closed bootstrap](decisions/0004-fail-closed-application-admission-gate.md),
[Gatekeeper policy families ship in audit mode, tested with gator](decisions/0017-gatekeeper-policy-families-audit-first.md),
[The application admission gate, closed at the end of the foundation](decisions/0054-application-admission-gate-closed-at-foundation.md),
[Evidence for identity and policy enforcement](decisions/0059-identity-policy-evidence.md) (classified to this
domain, `home: policy`; its signer and OPA parts are Images' and Identity and
access' by reading the ADR, and the classification does not split it) and
[A repeatable constraint promotion and rollback procedure](decisions/0072-constraint-promotion-procedure.md), all
`accepted`. They move into `decisions/` here with #2438. [Platform readiness manifest, evidence, and the closing gate](../catalog-engine/decisions/0067-platform-readiness-manifest-and-evidence.md) is the catalog
engine's by classification and is cited above. [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md), which binds the workload
defaults with five domains, is platform-wide and accepted on 2026-12-02.
