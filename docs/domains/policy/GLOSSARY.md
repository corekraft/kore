---
status: active
summary: The terms Admission policy uses in its own sense, from the application admission gate, its generation and namespace activation to Gatekeeper constraints, dryrun, promotion records, audit evidence and reviewed exemptions; shared terms link to the context map.
last-verified: 2026-11-30
---

# Admission policy glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms). From it this
domain uses the feature flag and environment flag, the flag manifest, the
safety pattern, and the app model's suborg namespace (the
[root glossary](../../../GLOSSARY.md#flags-and-production) and
[app model](../../../GLOSSARY.md#app-model)).

A word with another meaning elsewhere keeps that meaning in its own domain. This
domain's senses of _activation_ and _gate_ are the namespace label and the
admission gate below. Neither word is listed under
[Terms with two meanings](../context-map.md#terms-with-two-meanings) yet, so both
are homonym candidates under [Open questions](#open-questions).

## The gate

**Admission gate**:
The one Gatekeeper constraint, `KoreApplicationAdmission`, that refuses
application workloads, PostgreSQL claims and namespace activations outside the
platform namespaces while the gate is closed or stale. Bootstrap writes it at
runtime, and it is not kept in the repository. It ships in dryrun, and only a
promotion to deny lets the cluster refuse (ADRs 0004, 0054).
_Avoid_: Gate (alone), admission check, kill switch

**Gate state**:
Whether the admission gate is `open` for the current generation. `open` is the
only state that admits application workloads. `closed` is written at the start
of every bootstrap run, and any value other than `open` counts as closed
(ADR 0054).
_Avoid_: Status, mode

**Generation**:
The identifier `g-` and twelve hex digits of a SHA-256 over the environment name
and the catalog's components. Any change to what the catalog installs moves the
generation, so a gate or namespace activation made for an earlier one is stale
until bootstrap revalidates it (ADR 0054).
_Avoid_: Version, revision, build id

**Stale gate**:
An admission gate written for another generation than the current one. It
refuses as a closed gate does, and `kore app up` names the remedy
(ADR 0054).
_Avoid_: Old gate, expired gate

**Bootstrap group**:
The one group that may write the admission gate, activate namespaces and read the
local signing key's Secret by name. Its binding lives in the `admission-gate`
chart (ADR 0054).
_Avoid_: Admin group, platform group

**Namespace activation**:
The label `platform.kore.dev/activation-generation` that bootstrap puts on an
application namespace, naming the generation it was activated for. A label that
names another generation, or one a non-bootstrap identity sets or removes, is
refused (ADR 0054).
_Avoid_: Activation (alone), enablement, opt-in

**Platform namespace**:
A namespace the admission gate never gates: the system namespaces and each
catalog component's namespace, listed in the constraint's parameters (ADR 0054).
_Avoid_: Platform project, infra namespace

**Controller identity**:
The service account of a Kubernetes controller that the closed gate exempts so
that already-admitted workloads keep running. The exemption is by identity, never
by owner reference, which anyone can forge (ADR 0067).
_Avoid_: Controller exemption, system user

## Constraints

**Constraint**:
A Gatekeeper constraint: one instance of a template, with the objects it matches
and its enforcement action. Each family is named for the rule it checks, such as
`KoreSecrets` or `KoreMeshEnrollment`. The domain that owns the rule owns the
family (ADR 0017).
_Avoid_: Policy (when one family is meant), rule, check

**Dryrun**:
The enforcement action of a constraint that reports each violation and admits
everything. AGENTS.md calls it audit mode. Every constraint starts in dryrun, and
the admission gate does too (ADRs 0017, 0054).
_Avoid_: Audit mode (in the code), warn mode, report-only

**Deny**:
The enforcement action of a constraint that refuses each violating object. A
constraint reaches it only through its promotion record (ADRs 0059, 0072).
_Avoid_: Enforce, block mode, enforcing

**Constraint promotion**:
The change of one constraint from dryrun to deny, made by `kore policy promote`
from its promotion record and its audit evidence, never by hand. Rollback is the
reverse, and it keeps the evidence (ADR 0072).
_Avoid_: Bump, release, go-live (the root glossary's bump is an image digest move)

**Promotion record**:
The file `infra/policies/gatekeeper/promotions/<constraint>.json`, holding the
constraint's `from` action, its target action, and for each environment the
`observedAt` time and `totalViolations` count. It holds no violation message
(ADRs 0059, 0072).
_Avoid_: Promotion log, evidence file

**Audit evidence**:
The timestamp and violation count that a dryrun constraint reports for one
environment, which a promotion record keeps. Evidence older than 14 days counts
for nothing. The wider set of evidence, and the clearances and outcomes that cite
it, is Evidence and activation's (ADRs 0059, 0072).
_Avoid_: Scan result, audit report

**Exemption**:
A namespace or object a constraint family skips, recorded in the repository's
exemption list (`infra/catalog/gatekeeper-exemptions.yaml`). A constraint that
still reports violations is cleared for promotion only when each one is a reviewed
exception, recorded rather than silent (ADR 0017).
_Avoid_: Allowlist, skip, waiver

**Workload defaults**:
The shared constraint `KoreWorkloadDefaults`, which checks an app workload for two
replicas, a one-surge rolling update, a memory request equal to its limit and no
priority class. It rests on ADR 0154, which is proposed (flag
`workload-defaults-admission`).
_Avoid_: Pod defaults, workload policy

**Sync config**:
The one Gatekeeper `Config`, named `config`, that replicates the objects the
constraints read, such as HTTPRoutes, Namespaces and Organizations
(`infra/charts/kore-policy-sync`).
_Avoid_: Gatekeeper config (alone), cache

## Open questions

These go to the context map follow-up #2573. They are candidates for the map,
not owner decisions.

- **Homonym candidates.** _Activation_: Namespace activation, the label this
  domain defines, against Evidence and activation's flag activation in an
  environment. _Gate_: the admission gate, this domain's sense, against Name
  serving's Gateway, which the map lists under Terms with two meanings without
  this word. The map lists neither pair today; it either lists them or decides
  they need no entry.
- **Shared-term candidates.** _Constraint_ and _Dryrun_, defined above. Mesh and
  network security and Secrets use both in the same sense, for their `dryrun`
  constraints. The map may add them to its shared terms if it agrees.
