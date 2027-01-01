---
status: active
summary: The shared domain terms of Operator portal and GitOps, Admission policy, Data services, Local environment and Kore CLI, each defined once here and used in the same sense by another domain. The context map links here.
last-verified: 2026-12-12
---

# Shared domain terms: Operator portal to Kore CLI

Each term below is defined once, here, and at least one domain other than the
one it comes from uses it in the same sense. The glossary of the domain each
heading names links to this file rather than repeating the definitions. The
[context map](context-map.md#shared-domain-terms) links here from its Shared
domain terms section.

## From Operator portal and GitOps

**Operator portal**:
The platform organization's Backstage, which its operators sign in to and read
through: the services, their Argo CD view and the clusters, as the operator.
_Avoid_: Developer portal, dashboard, console

**Platform organization**:
The organization the platform runs for itself. Its Backstage and Argo CD live in
it, apart from the tenant organizations' services ([Run a Backstage and an Argo CD for the platform organization's operators](portal/decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md)).
_Avoid_: Platform tenant, root tenant

**Backstage**:
The developer and operator portal the platform runs, with the Kubernetes plugin
that reads the clusters and the Argo CD view. Operator portal and GitOps runs it;
each service's entry in its catalog is a Catalog entity of that domain.
_Avoid_: Portal UI, service catalog app

**Argo CD**:
The GitOps controller that syncs an Application's chart into its namespace. The
platform runs one for the platform organization, installed in the core phase
([Deliver platform configuration through the platform Argo CD](portal/decisions/0043-platform-configuration-through-argo-cd.md)).
_Avoid_: Flux, deployer, pipeline

## From Admission policy

**Constraint**:
A Gatekeeper constraint: one instance of a template, with the objects it matches
and its enforcement action. Each family is named for the rule it checks, such as
`KoreSecrets` or `KoreMeshEnrollment`. The domain that owns the rule owns the
family ([Gatekeeper policy families ship in audit mode, tested with gator](policy/decisions/0017-gatekeeper-policy-families-audit-first.md)).
_Avoid_: Policy (when one family is meant), rule, check

**Dryrun**:
The enforcement action of a constraint that reports each violation and admits
everything. AGENTS.md calls it audit mode. Every constraint starts in dryrun, and
the admission gate does too ([Gatekeeper policy families ship in audit mode, tested with gator](policy/decisions/0017-gatekeeper-policy-families-audit-first.md), [The application admission gate, closed at the end of the foundation](policy/decisions/0054-application-admission-gate-closed-at-foundation.md)).
_Avoid_: Audit mode (in the code), warn mode, report-only

**Deny**:
The enforcement action of a constraint that refuses each violating object. A
constraint reaches it only through its promotion record ([Evidence for identity and policy enforcement](policy/decisions/0059-identity-policy-evidence.md), [A repeatable constraint promotion and rollback procedure](policy/decisions/0072-constraint-promotion-procedure.md)).
_Avoid_: Enforce, block mode, enforcing

**Admission gate**:
The one Gatekeeper constraint, `KoreApplicationAdmission`, that refuses
application workloads, PostgreSQL claims and namespace activations outside the
platform namespaces while the gate is closed or stale. Bootstrap writes it at
runtime, and it is not kept in the repository. It ships in dryrun, and only a
promotion to deny lets the cluster refuse ([Gate application admission on complete, fail-closed bootstrap](policy/decisions/0004-fail-closed-application-admission-gate.md), [The application admission gate, closed at the end of the foundation](policy/decisions/0054-application-admission-gate-closed-at-foundation.md)).
_Avoid_: Gate (alone), admission check, kill switch

**Namespace activation**:
The label `platform.kore.dev/activation-generation` that bootstrap puts on an
application namespace, naming the generation it was activated for. A label that
names another generation, or one a non-bootstrap identity sets or removes, is
refused ([The application admission gate, closed at the end of the foundation](policy/decisions/0054-application-admission-gate-closed-at-foundation.md)).
_Avoid_: Activation (alone), enablement, opt-in

**Platform namespace**:
A namespace the admission gate never gates, listed in the constraint's
parameters: the system namespaces and each catalog component's namespace.
The list leaves out the namespace of a component that sets
`applicationNamespace` to true while that component is active in the
environment. The gate is in [The application admission gate, closed at the end of the foundation](policy/decisions/0054-application-admission-gate-closed-at-foundation.md). The rule is in [A component marks its namespace as an application namespace, and one rule defines the platform namespaces](policy/decisions/0506-a-component-marks-its-namespace-as-an-application-namespace-and-one-rule-defines-the-platform-namespaces.md).
_Avoid_: Platform project, infra namespace

## From Data services

**Composition**:
The Crossplane composition that turns a claim into a composed database, its connection
Secret, its certificate and its status. Each environment has one, and each publishes
the same Secret schema and readiness contract.
_Avoid_: Template, manifest

**Database claim**:
An app's namespaced request for one PostgreSQL database, written in the application's
release. It names a connection Secret and a retention policy, and it names no provider.
_Avoid_: Database request, database resource, database object

**Reference app**:
The sample app in `apps/reference`, which shows the platform's database access: the
client, the password reference and the readiness check
([Reference app database access and schema migration](data-services/decisions/0024-reference-app-database-access.md#decision)).
_Avoid_: Demo app, example app

**Retention label**:
The `platform.kore.dev/retention` label the composition puts on the composed database's
volumes, matching the claim's retention policy. Retained-data discovery reads it
([Scope PostgreSQL API permissions, status, and retained-data discovery](data-services/decisions/0020-postgresql-api-scoped-rbac-status-and-retention.md#decision)).
_Avoid_: Retention tag, retention annotation

## From Local environment

**Local environment**:
The one k3d cluster, `kore-local`, that `kore local up` converges on a
developer's machine. It is reached through the local context and built from the
local overlay ([Run the local environment on k3d, not Minikube](local-environment/decisions/0076-k3d-replaces-minikube.md#decision)).
_Avoid_: Dev cluster, Minikube cluster

**Local overlay**:
The folder `infra/environments/local`: its environment file, the component
values and the SOPS documents the local environment reads. Its provider is `k3d`.
_Avoid_: Local config, dev values

**Profile**:
What a local environment keeps on the machine: its cluster and the state kept
for it. `kore local up` converges it from a fresh or an existing profile.
_Avoid_: Cluster state, dev state

**Host lease**:
The host file `~/.kore/locks/host-lease.lock`. `kore local up` and the live
integration specs take it before their environment lock, and `session spawn`
refuses a new writer while it is held
([Worktrees sharing a cluster share its locks, tags and forward](local-environment/decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md#decision)).
_Avoid_: Host lock, machine lock

## From Kore CLI

**Environment lock**:
The lock file a **Mutating action** holds for its environment, so mutations of
one environment run one at a time. A live holder is waited for and then named;
a lock whose owner is provably dead is recovered; a nested kore call run by the
holder passes through. Not a chart lock or the release lock, which pin
versions and digests.
_Avoid_: Mutex, lock (alone)
