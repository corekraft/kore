---
status: active
summary: The capabilities Admission policy offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; the shared workload defaults wait on #2004, since "Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget" is accepted.
last-verified: 2026-12-18
capabilities:
  [
    {
      id: admission-gate,
      title: "The application admission gate, closed until bootstrap opens it for the current generation after every component is ready",
      status: decided,
      flag: none,
      flag-reason: "Older than flags: “Gate application admission on complete, fail-closed bootstrap” (2026-09-12) and “The application admission gate, closed at the end of the foundation” and “Platform readiness manifest, evidence, and the closing gate” (2026-11-08) predate “Live proof gates activation, not merge” (2026-11-11), and kore-admission-gate carries no featureFlag; the constraint ships in dryrun, so the cluster refuses nothing from it until promotion to deny",
      products: [policy, catalog-engine, golden-path, app-release],
      items: [],
      decided-by: [4, 54, 67],
      environments: {},
    },
    {
      id: audit-first-constraints,
      title: "Every Gatekeeper constraint ships in dryrun, and its suite runs offline with the pinned gator",
      status: decided,
      flag: none,
      flag-reason: "Older than flags: “Gatekeeper policy families ship in audit mode, tested with gator” (2026-11-08) predates “Live proof gates activation, not merge” (2026-11-11), and kore-policy-templates and kore-policy-constraints carry no featureFlag; dryrun reports and blocks nothing",
      products: [policy, images, mesh-security, secrets, name-serving],
      items: [],
      decided-by: [17],
      environments: {},
    },
    {
      id: constraint-promotion,
      title: "One constraint moves from dryrun to deny, and back, only from its recorded zero-violation evidence, by kore policy record, promote and rollback",
      status: decided,
      flag: none,
      flag-reason: "Older than flags: “Evidence for identity and policy enforcement” (2026-11-08) and “A repeatable constraint promotion and rollback procedure” (2026-11-09) predate “Live proof gates activation, not merge” (2026-11-11); the commands edit repository files only, and no committed constraint is promoted yet",
      products: [policy, evidence-activation, images, mesh-security, secrets],
      items: [],
      decided-by: [59, 72],
      environments: {},
    },
    {
      id: app-admission-rule,
      title: "A hosted app's own admission rule, which Admission policy writes, observes in dryrun and moves to enforce one environment at a time, by recorded capability request",
      status: decided,
      flag: app-admission-rule,
      products: [policy, ship-an-app],
      items: [],
      decided-by: [305],
      environments: {},
    },
  ]
---

# Admission policy capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## admission-gate

The gate is one Gatekeeper constraint, `KoreApplicationAdmission`, which
bootstrap writes at runtime (`tools/kore/src/platform/admission-gate.ts`). It
carries the generation, a `closed` or `open` state, the platform namespaces it
never gates and the bootstrap groups. Every bootstrap run closes it first, and
opens it for the current generation only as its last step, after
`platform status` finds every component ready in that run. `kore platform
gate-check` can only close it. The `kore app up` check reads it before anything
is verified, staged or applied.

- **Decided by**
  [Gate application admission on complete, fail-closed bootstrap](decisions/0004-fail-closed-application-admission-gate.md#decision)
  (accepted): "The application admission gate is platform-owned, generation-specific
  readiness state. Only bootstrap automation opens it";
  [The application admission gate, closed at the end of the foundation](decisions/0054-application-admission-gate-closed-at-foundation.md#decision)
  (accepted): "Closed first, opened only when ready"; and
  [Platform readiness manifest, evidence, and the closing gate](../catalog-engine/decisions/0067-platform-readiness-manifest-and-evidence.md#decision)
  (accepted, the catalog engine's by classification): "Closing, never opening".
- **Flag:** none. It is older than flags, and the `kore-admission-gate` chart has
  no feature flag. The constraint ships in dryrun, so the cluster refuses nothing
  from it until promotion to deny; that promotion waits for a live run that
  admits an application ([The application admission gate, closed at the end of the foundation](decisions/0054-application-admission-gate-closed-at-foundation.md#decision)).
- **Products:** Admission policy itself; the catalog engine, whose readiness
  opens it; the golden-path app kit and App release pipeline, whose workloads
  and namespaces it admits or refuses.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## audit-first-constraints

Every constraint in the repository, and the gate itself, starts with
`enforcementAction: dryrun`. The catalog installs the templates first
(`kore-policy-templates`), then the constraints (`kore-policy-constraints`), and
each family's suite runs offline in `mise run test-gatekeeper` with the pinned
`gator`.

- **Decided by**
  [Gatekeeper policy families ship in audit mode, tested with gator](decisions/0017-gatekeeper-policy-families-audit-first.md#decision)
  (accepted): "Every constraint is `dryrun` with the same minimal system-namespace
  exemptions", and "Suites run offline with `gator verify`".
- **Flag:** none. It is older than flags, and the two catalog components carry no
  feature flag. Dryrun reports violations and admits everything.
- **Products:** Admission policy itself; Images, whose image-digest constraint is
  dryrun; Mesh and network security, whose `KoreMeshEnrollment` is dryrun; Secrets,
  whose `KoreSecrets` is dryrun; Name serving, whose hostname constraint is dryrun
  in its chart.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## constraint-promotion

`kore policy record` writes a constraint's audit timestamp and violation count
for one environment into `infra/policies/gatekeeper/promotions/<constraint>.json`.
`kore policy promote` changes exactly one constraint from dryrun to its recorded
target, and refuses with no record, no evidence for the environment, any
violation, or evidence older than 14 days. `kore policy rollback` returns it to
dryrun and keeps its evidence. `kore validate` applies the same checks
(`tools/kore/src/config/policy-promotion.ts`). The commands call no cluster.

- **Decided by**
  [Evidence for identity and policy enforcement](decisions/0059-identity-policy-evidence.md#decision)
  (accepted): "A constraint leaves dryrun only through its own promotion record";
  [A repeatable constraint promotion and rollback procedure](decisions/0072-constraint-promotion-procedure.md#decision)
  (accepted): "One constraint is promoted from dryrun to deny, or rolled back, by
  `kore policy record|promote|rollback`".
- **Flag:** none. It is older than flags. The commands edit repository files. Where Argo CD owns the constraint, a new
  platform chart lock lets `kore platform up` move its digest, and Argo CD applies the change. No committed constraint is promoted yet,
  and the opt-in live round trip (`test:live:policy`) has not run
  ([A repeatable constraint promotion and rollback procedure](decisions/0072-constraint-promotion-procedure.md#consequences)).
- **Products:** Admission policy itself; Evidence and activation, whose evidence a
  promotion reads; Images, Mesh and network security and Secrets, whose constraints
  the procedure moves.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## app-admission-rule

A hosted app can ask Admission policy for its own admission rule. It makes the
request as a recorded capability request. The app writes no rule. Admission
policy writes each rule, and it proves the rule offline with gator before any
cluster sees it.

Enforcement stays dryrun. Each new rule starts in observe, which is the dryrun
enforcement action. A rule moves to enforce only on its own recorded proof, and
only one environment at a time, in the order local, nonprod, then prod. Each
move is a git change. It reaches the cluster in two hops: kore platform up
writes the pin, then Argo CD syncs it.

The first write in nonprod and in prod needs the approval of owner-main on the
pin pull request. Each move to enforce needs the same approval. It also needs a
live revert round trip on local, and the three checks. No first write in
nonprod or prod happens before a git path can remove the rule. See
[A git path removes one constraint object on kore-nonprod and kore-prod while Argo CD prune stays off](https://github.com/corekraft/kore/issues/6746).

- **Decided by**
  [A hosted app asks Admission policy for its own admission rule](decisions/0305-a-hosted-app-asks-admission-policy-for-its-own-admission-rule.md#decision)
  (accepted): "A hosted app may add its own admission rule. It asks Admission
  policy for the rule through a recorded capability request. The app writes no
  rule."
- **Flag:** `app-admission-rule`. The repository has no flag record of that name
  yet, so no environment has the rule.
- **Products:** Admission policy itself; Ship an app, whose workloads the rule
  checks.
- **Items:** none open.
- **Environments:** none activated; it has no flag record yet.
- **Approval path:** the decision brief
  [Decision: Should a hosted app add its own admission rule, observe it and move it to enforce? If yes, which route writes the rule: the Kore API, the Kore repository, or a recorded capability request to Admission policy?](https://github.com/corekraft/kore/issues/6622)

## Not yet a capability

These are built or planned but rest on an ADR that is not yet decided. A
capability enters this list only once an accepted ADR or a closed `shape:decision`
item decides it ([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29).

- **The shared workload defaults** (`kore-workload-defaults`, flag
  `workload-defaults-admission`, in dryrun). It rests on
  [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md),
  which was accepted on 2026-12-02. The constraint checks two replicas, a one-surge rolling
  update, a memory request equal to its limit and no priority class. Items: #2004
  (the PodDisruptionBudget and the autoscaled replica count, `shape:impl`), which
  must land before the constraint can be promoted.

## Open questions

- **Ship an app may file a capability request against policy.** The context
  map's Needs for Ship an app from push to flag-on omit this domain, so no
  request is filed today. If that product's contract needs a change to the
  admission gate or to a constraint, it files a capability request against
  Admission policy, which then waits as an unranked request until the owner
  ranks this domain or the request
  ([Dormant domains](../dormant-domains.md)).
