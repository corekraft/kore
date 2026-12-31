---
status: active
summary: The capabilities the catalog engine offers, with its status written by harness capability status from its evidence, its flag or the reason it has none, the products it serves and its items.
last-verified: 2026-11-30
capabilities:
  [
    {
      id: catalog-install-order,
      title: Releases install in the order the catalog declares,
      status: decided,
      flag: none,
      flag-reason: "Decided 2026-09-12 before “Live proof gates activation, not merge” (2026-11-11) tied cluster-facing changes to live proof and a flag. “Declare releases, ownership, and versions in the catalog” names no feature flag and this is the existing catalog install order",
      products: [catalog-engine],
      items: [],
      decided-by: [11],
      environments: {},
    },
    {
      id: bootstrap-scope,
      title: Bootstrap installs controllers and image trust only,
      status: decided,
      flag: none,
      flag-reason: "Decided 2026-11-08 before “Live proof gates activation, not merge” (2026-11-11) tied cluster-facing changes to live proof and a flag. “Bootstrap installs controllers and image trust only” names no feature flag and this is the existing bootstrap",
      products: [catalog-engine],
      items: [],
      decided-by: [27],
      environments: {},
    },
    {
      id: readiness-checks,
      title: The readiness checks of each release drive both its wait and its status,
      status: decided,
      flag: none,
      flag-reason: "Decided 2026-11-08 before “Live proof gates activation, not merge” (2026-11-11) tied cluster-facing changes to live proof and a flag. “One set of readiness checks for waits and status” names no feature flag and the wait and status already run these checks",
      products: [catalog-engine],
      items: [],
      decided-by: [16],
      environments: {},
    },
    {
      id: readiness-manifest-gate,
      title: The admission gate opens only on a passing and recorded readiness manifest,
      status: decided,
      flag: none,
      flag-reason: "Decided 2026-11-08 before “Live proof gates activation, not merge” (2026-11-11) tied cluster-facing changes to live proof and a flag. “Platform readiness manifest, evidence, and the closing gate” names no feature flag and the admission gate it opens is Admission policy's",
      products: [catalog-engine],
      items: [],
      decided-by: [67],
      environments: {},
    },
    {
      id: fail-fast-diagnosis,
      title: A failing wait watches the component read-only and fails with its cause,
      status: decided,
      flag: none,
      flag-reason: "Decided 2026-11-08 before “Live proof gates activation, not merge” (2026-11-11) tied cluster-facing changes to live proof and a flag. “Fail-fast readiness diagnosis” names no feature flag and the watcher only reads pod state",
      products: [catalog-engine],
      items: [],
      decided-by: [35],
      environments: {},
    },
    {
      id: restart-readiness,
      title: After a cluster starts the API server and a Ready node are awaited before any apply,
      status: decided,
      flag: none,
      flag-reason: "Decided 2026-11-08 before “Live proof gates activation, not merge” (2026-11-11) tied cluster-facing changes to live proof and a flag. “Restart readiness and transient kubectl retry” names no feature flag and the wait only reads the API server and the node",
      products: [catalog-engine, local-environment],
      items: [],
      decided-by: [65],
      environments: {},
    },
    {
      id: runtime-crd-ownership,
      title: A component claims the CRD groups its controller installs at runtime and status audits them,
      status: decided,
      flag: none,
      flag-reason: "Decided 2026-11-08 before “Live proof gates activation, not merge” (2026-11-11) tied cluster-facing changes to live proof and a flag. “Own runtime-installed CRDs by API group, and audit them in status” names no feature flag and the audit only reads CRDs",
      products: [catalog-engine],
      items: [],
      decided-by: [57],
      environments: {},
    },
    {
      id: provider-owned-crd-groups,
      title: An environment declares the CRD groups its provider owns with a reason for each,
      status: decided,
      flag: none,
      flag-reason: "“Environments declare the CRD groups their provider owns” is dated 2026-11-12 after “Live proof gates activation, not merge” and names no feature flag or safety pattern. No flag is declared here and Context map follow-ups from the domain charter PRs may ask for one",
      products: [catalog-engine],
      items: [],
      decided-by: [88],
      environments: {},
    },
    {
      id: function-release,
      title: Crossplane Functions install as their own catalog release waiting on Installed and Healthy,
      status: decided,
      flag: none,
      flag-reason: "Decided 2026-11-08 before “Live proof gates activation, not merge” (2026-11-11) tied cluster-facing changes to live proof and a flag. “Crossplane Functions are their own release with readiness checks” names no feature flag and the release is the existing catalog one",
      products: [catalog-engine],
      items: [],
      decided-by: [23],
      environments: {},
    },
    {
      id: resources-only-release,
      title: A resources-only release whose claim binds later waits for hooks only and records why,
      status: decided,
      flag: none,
      flag-reason: "“Resources-only releases do not wait on claims that bind later” is dated 2026-11-12 after “Live proof gates activation, not merge” and names no feature flag or safety pattern. No flag is declared here and Context map follow-ups from the domain charter PRs may ask for one",
      products: [catalog-engine],
      items: [],
      decided-by: [86],
      environments: {},
    },
    {
      id: probe-patches,
      title: The catalog patches of a component set integer probe fields through a Helm post-renderer,
      status: decided,
      flag: none,
      flag-reason: “Declarative probe patches through a Helm post-renderer” says there is no feature flag. The patch applies on the next kore local up or kore platform up so it is not flag-gated and its live run is the proof,
      products: [catalog-engine],
      items: [],
      decided-by: [89],
      environments: {},
    },
    {
      id: render-redaction,
      title: Rendered manifests have secret-looking values redacted before they print,
      status: decided,
      flag: none,
      flag-reason: Rendering is read-only and redaction changes what a rendered manifest prints and not what a cluster runs,
      products: [catalog-engine],
      items: [],
      decided-by: [21],
      environments: {},
    },
    {
      id: partial-run-resume,
      title: A rerun after a partial run converges what is left,
      status: decided,
      flag: none,
      flag-reason: "Resume from a partial run names no flag",
      products: [catalog-engine],
      items: [],
      decided-by: [],
      environments: {},
    },
    {
      id: staged-configuration,
      title: The releases that start after the Argo CD delivery are reconciled in catalog order,
      status: decided,
      flag: none,
      flag-reason: "Staged configuration names no flag",
      products: [catalog-engine],
      items: [],
      decided-by: [],
      environments: {},
    },
    {
      id: platform-stop,
      title: Stopping the platform also stops the registry forward,
      status: decided,
      flag: none,
      flag-reason: "Platform stop names no flag",
      products: [catalog-engine],
      items: [],
      decided-by: [],
      environments: {},
    },
  ]
---

# Catalog engine capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

None of the fifteen has a flag. Nine were decided before
[Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md)
(2026-11-11) and name no feature flag. [Declarative probe patches through a Helm post-renderer](decisions/0089-declarative-probe-patches-through-a-helm-post-renderer.md) says outright that it is not
flag-gated. Two more, [Resources-only releases do not wait on claims that bind later](decisions/0086-resources-only-releases-do-not-wait-on-claims-that-bind-later.md) and [Environments declare the CRD groups their provider owns](decisions/0088-provider-owned-crd-groups.md), are dated 2026-11-12, after
[Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md), and name no feature flag or safety pattern. No flag is declared for
them, and the charter's open questions ask [Context map follow-ups from the domain charter PRs](https://github.com/corekraft/kore/issues/2573)
whether one should be. The last three have no deciding ADR and
name no flag. None has a `shape:impl` item, so the status command
counts none as `built` yet.

## catalog-install-order

The engine installs each enabled release in the order `components.yaml`
declares, derived from the file and never written by hand.

- **Decided by** [Declare releases, ownership, and versions in the catalog](decisions/0011-catalog-owned-releases-and-versions.md#decision)
  (accepted).
- **Flag:** none. See the reason in the front matter.
- **Products:** the catalog engine. Platform releases' request to apply the
  sizing values in this order ([Platform releases reach vps by a recorded rollout and roll back by revert](../platform-releases/decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md)) is an open request, not a decision. The
  charter lists it under capability requests, and it is not seeded here.
- **Items:** none filed.
- **Environments:** none; a `flag: none` capability has no activation.

## bootstrap-scope

`kore platform bootstrap` installs the controllers and image trust, and the
configuration-phase releases come after it.

- **Decided by** [Bootstrap installs controllers and image trust only](decisions/0027-bootstrap-installs-controllers-and-image-trust-only.md#decision)
  (accepted).
- **Flag:** none.
- **Products:** the catalog engine.
- **Items:** none filed.
- **Environments:** none.

## readiness-checks

Every release declares at least one readiness check. The wait and `status`
read the same checks. The `readiness-argocd*` check that judges an Argo CD
Application's health is Operator portal's
[Deliver platform configuration through the platform Argo CD](../portal/decisions/0043-platform-configuration-through-argo-cd.md#decision)
and is not seeded as a capability here.

- **Decided by** [One set of readiness checks for waits and status](decisions/0016-release-readiness-checks-drive-wait-and-status.md#decision)
  (accepted).
- **Flag:** none.
- **Products:** the catalog engine.
- **Items:** none filed.
- **Environments:** none.

## readiness-manifest-gate

The versioned readiness manifest in `infra/catalog/readiness.yaml` runs in one
evaluation and is recorded as evidence before the admission gate opens.
`platform gate-check` can only close the admission gate.

- **Decided by** [Platform readiness manifest, evidence, and the closing gate](decisions/0067-platform-readiness-manifest-and-evidence.md#decision)
  (accepted).
- **Flag:** none.
- **Products:** the catalog engine.
- **Items:** none filed.
- **Environments:** none.

## fail-fast-diagnosis

While a component installs or its readiness is awaited, a read-only watcher on
its namespace fails the wait with the cause it finds, never with a bare timeout.

- **Decided by** [Fail-fast readiness diagnosis](decisions/0035-fail-fast-readiness-diagnosis.md#decision)
  (accepted).
- **Flag:** none.
- **Products:** the catalog engine.
- **Items:** none filed.
- **Environments:** none.

## restart-readiness

After k3d starts a cluster, the engine waits, bounded, for the API server's
`/readyz` and a Ready node before any apply. The bounded retry of mutating
kubectl commands that the same ADR decides is the CLI's, and is not claimed
here.

- **Decided by** [Restart readiness and transient kubectl retry](decisions/0065-restart-readiness-and-transient-kubectl-retry.md#decision)
  (accepted).
- **Flag:** none.
- **Products:** the catalog engine, and Local environment, which files its
  request against this engine in the context map's Who asks whom.
- **Items:** none filed.
- **Environments:** none.

## runtime-crd-ownership

A catalog component names the API groups whose CRDs its controller installs at
runtime (`ownsCRDGroups`). Validation rejects overlapping groups offline, and
`kore platform status` reports cluster CRDs that no component names.

- **Decided by** [Own runtime-installed CRDs by API group, and audit them in status](decisions/0057-runtime-crd-ownership.md#decision)
  (accepted).
- **Flag:** none.
- **Products:** the catalog engine.
- **Items:** none filed.
- **Environments:** none.

## provider-owned-crd-groups

An environment overlay declares `providerOwnedCRDGroups`, each group with a
reason. `crd-ownership` lists CRDs in those groups as provider-owned, not as
unowned.

- **Decided by** [Environments declare the CRD groups their provider owns](decisions/0088-provider-owned-crd-groups.md#decision)
  (accepted).
- **Flag:** none. See the reason in the front matter.
- **Products:** the catalog engine.
- **Items:** none filed.
- **Environments:** none.

## function-release

Crossplane composition Functions are their own catalog release, between
crossplane and the PostgreSQL API. A function readiness kind waits for each to
be Installed and Healthy.

- **Decided by** [Crossplane Functions are their own release with readiness checks](decisions/0023-crossplane-functions-own-release-and-readiness.md#decision)
  (accepted).
- **Flag:** none.
- **Products:** the catalog engine.
- **Items:** none filed.
- **Environments:** none.

## resources-only-release

A resources-only release that holds a `WaitForFirstConsumer` claim sets Helm's
wait off, so Helm does not wait for the bind. The consumer's own readiness
check proves the volume, and the reason is recorded.

- **Decided by** [Resources-only releases do not wait on claims that bind later](decisions/0086-resources-only-releases-do-not-wait-on-claims-that-bind-later.md#decision)
  (accepted).
- **Flag:** none. See the reason in the front matter.
- **Products:** the catalog engine.
- **Items:** none filed.
- **Environments:** none.

## probe-patches

A component's catalog patches set integer probe fields that its chart gives no
value for. A repository-kept Helm post-renderer applies them, so render and
upgrade show the same output.

- **Decided by** [Declarative probe patches through a Helm post-renderer](decisions/0089-declarative-probe-patches-through-a-helm-post-renderer.md#decision)
  (accepted).
- **Flag:** none. The ADR says there is no feature flag, and the patch applies
  on the next `kore local up` or `kore platform up`.
- **Products:** the catalog engine.
- **Items:** none filed.
- **Environments:** none.

## render-redaction

What the engine renders for a cluster has its secret-looking values removed
before the rendered manifest is printed or written to disk.

- **Decided by** [Render for portability and redact rendered output](decisions/0021-render-redaction-and-portability-rendering.md#decision)
  (accepted). The portability check that ADR also refines is the Kore CLI's
  capability, and is not claimed here.
- **Flag:** none. See the reason in the front matter.
- **Products:** the catalog engine.
- **Items:** none filed.
- **Environments:** none.

## partial-run-resume

A rerun after a partial run converges what is left.

- **Decided by** no ADR. The rule is
  [AGENTS.md](../../principles/safety/README.md)'s, Every operation is safe to
  retry. The recovery decision behind a resume is
  [Release-only `app up` and verified cleanup before resume](decisions/0063-lifecycle-resume-and-release-only-app-up.md),
  which the charter links and does not claim; its code is Platform releases'.
- **Flag:** none. See the reason in the front matter.
- **Products:** the catalog engine.
- **Items:** none filed.
- **Environments:** none.

## staged-configuration

`reconcileConfiguration` reconciles the releases that start after the Argo CD
delivery.

- **Decided by** no accepted ADR. Its header cites
  [Run a Keycloak for the platform organization's operators](../identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md),
  which decides a different thing.
- **Flag:** none. See the reason in the front matter.
- **Products:** the catalog engine.
- **Items:** none filed.
- **Environments:** none.

## platform-stop

`platformStop` in `platform/lifecycle*` stops the registry forward.

- **Decided by** no accepted ADR.
- **Flag:** none. See the reason in the front matter.
- **Products:** the catalog engine.
- **Items:** none filed.
- **Environments:** none.

## Capability requests

The two capability requests Platform releases has filed against this domain
([Refuse the Argo CD rollback only once kore-config-delivery is installed](https://github.com/corekraft/kore/issues/2122) and the sizing order) are undecided and are not listed as capabilities.

## Open questions

Whether any of the fifteen needs a flag, and whether the three with no deciding
ADR need one, are for [Context map follow-ups from the domain charter PRs](https://github.com/corekraft/kore/issues/2573).
