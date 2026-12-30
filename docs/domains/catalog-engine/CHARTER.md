---
status: active
summary: The catalog engine converges an environment from the catalog: it installs each release in the catalog's order and phase, waits on the readiness checks that also drive status, diagnoses a failure fast and names its cause, renders and redacts what it applies, and resumes a partial run; the release recovery code stays with Platform releases.
last-verified: 2026-11-30
owns:
  [
    "docs/domains/catalog-engine/**",
    "infra/catalog/components.yaml",
    "infra/catalog/readiness.yaml",
    "infra/helm-plugins/kore-patch/**",
    "tools/kore/src/platform/bootstrap*",
    "tools/kore/src/platform/fail-fast*",
    "tools/kore/src/platform/reconcile.ts",
    "tools/kore/src/platform/reconcile.spec.ts",
    "tools/kore/src/platform/reconcile-class-change.spec.ts",
    "tools/kore/src/platform/reconcile-[!t]*",
    "tools/kore/src/platform/readiness.ts",
    "tools/kore/src/platform/readiness.spec.ts",
    "tools/kore/src/platform/readiness-argocd*",
    "tools/kore/src/platform/readiness-certificate*",
    "tools/kore/src/platform/readiness-client*",
    "tools/kore/src/platform/readiness-custom*",
    "tools/kore/src/platform/readiness-daemonset*",
    "tools/kore/src/platform/readiness-existence*",
    "tools/kore/src/platform/readiness-gate.ts",
    "tools/kore/src/platform/readiness-gate.spec.ts",
    "tools/kore/src/platform/readiness-gated.spec.ts",
    "tools/kore/src/platform/readiness-issuer*",
    "tools/kore/src/platform/readiness-manifest*",
    "tools/kore/src/platform/readiness-poll*",
    "tools/kore/src/platform/readiness-restart*",
    "tools/kore/src/platform/readiness-support*",
    "tools/kore/src/platform/readiness-webhook*",
    "tools/kore/src/platform/readiness-xrd*",
    "tools/kore/src/platform/readiness-[!go]*",
    "tools/kore/src/platform/readiness-organization*",
    "tools/kore/src/platform/gated-release*",
    "tools/kore/src/platform/render*",
    "tools/kore/src/platform/up.ts",
    "tools/kore/src/platform/up.spec.ts",
    "tools/kore/src/platform/up-finish.ts",
    "tools/kore/src/platform/up-pull-secrets.spec.ts",
    "tools/kore/src/platform/status.ts",
    "tools/kore/src/platform/status.spec.ts",
    "tools/kore/src/platform/lifecycle*",
    "tools/kore/src/platform/patches*",
    "tools/kore/src/platform/apiserver-ready*",
    "tools/kore/src/platform/staged-configuration*",
    "tools/kore/src/platform/crd-ownership-*",
    "tools/kore/src/platform/helm.ts",
    "tools/kore/src/platform/helm.spec.ts",
    "tools/kore/src/platform/helm-support.ts",
    "tools/kore/src/config/order*",
    "tools/kore/src/config/readiness*",
    "tools/kore/src/config/component-values*",
    "tools/kore/src/config/crd-ownership*",
    "tools/kore/src/config/patch-validation*",
    "tools/kore/src/cluster/readiness.ts",
    "tools/kore/integration/platform/readiness*",
    "tools/kore/integration/platform/platform.readiness-[!a]*",
    "tools/kore/integration/platform/platform.readiness.spec.ts",
    "tools/kore/integration/platform/render*",
  ]
---

# Catalog engine

Kore converges an environment from its catalog. The catalog engine is the
domain that runs that convergence: it installs each release in the order and
phase the catalog declares, waits on the readiness checks that also report
status, fails fast with the cause when a release does not come up, renders what
it applies with secrets redacted, and resumes a partial run. What a release
contains is its own domain's; how the catalog is installed is this one's.

It is a dormant domain: it has accepted ADRs and owned code but no item in the
owner's map (its items are none), so it has no lane until the owner ranks it or
one of its items ([Dormant domains](../dormant-domains.md)).

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

Each offer below is decided by an accepted ADR, or by an AGENTS.md rule where
the bullet says so. The capability entries in [CAPABILITIES.md](CAPABILITIES.md)
name each one. The three built offers have no accepted ADR.

- **The catalog, installed in order.** `kore platform up` installs each enabled
  release in the order and phase that `components.yaml` declares; the order is
  derived from it, never written by hand
  ([Declare releases, ownership, and versions in the catalog](decisions/0011-catalog-owned-releases-and-versions.md#decision)).
  Bootstrap installs the controllers and image trust only, and the
  configuration-phase releases come after it
  ([Bootstrap installs controllers and image trust only](decisions/0027-bootstrap-installs-controllers-and-image-trust-only.md#decision)).
- **Readiness checks that wait and report.** Every release declares at least
  one readiness check, and the wait and `status` read the same checks
  ([One set of readiness checks for waits and status](decisions/0016-release-readiness-checks-drive-wait-and-status.md#decision)).
  The engine owns the versioned readiness manifest in
  `infra/catalog/readiness.yaml` and the evidence it records when it passes.
  Admission policy owns the admission gate, which opens on that evidence
  ([Platform readiness manifest, evidence, and the closing gate](decisions/0067-platform-readiness-manifest-and-evidence.md#decision)).
  A `readiness-argocd*` check judges each Argo CD-owned Application's health
  before the admission gate opens
  ([Operator portal and GitOps charter](../portal/CHARTER.md);
  [Deliver platform configuration through the platform Argo CD](../portal/decisions/0043-platform-configuration-through-argo-cd.md#decision)).
- **Fail-fast diagnosis.** A watcher runs beside each wait and reads pod state
  read-only, so a failed release names its cause
  ([Fail-fast readiness diagnosis](decisions/0035-fail-fast-readiness-diagnosis.md#decision)).
- **Restart readiness.** After a cluster restart, the engine waits for the API
  server and a Ready node before it applies anything
  ([Restart readiness and transient kubectl retry](decisions/0065-restart-readiness-and-transient-kubectl-retry.md#decision)).
- **Runtime CRD ownership.** A component claims the CRD groups its controllers
  install at runtime, by API group, and status audits them
  ([Own runtime-installed CRDs by API group, and audit them in status](decisions/0057-runtime-crd-ownership.md#decision)). An
  environment declares the groups its provider owns, each with a reason
  ([Environments declare the CRD groups their provider owns](decisions/0088-provider-owned-crd-groups.md#decision)).
- **Crossplane Functions as their own release**, with their own readiness
  checks ([Crossplane Functions are their own release with readiness checks](decisions/0023-crossplane-functions-own-release-and-readiness.md#decision)).
- **Resources-only releases.** A release whose claims bind later waits for
  hooks only, and the reason is recorded
  ([Resources-only releases do not wait on claims that bind later](decisions/0086-resources-only-releases-do-not-wait-on-claims-that-bind-later.md#decision)).
- **Declarative probe patches.** A component may set probe fields on a target
  through a Helm post-renderer, each patch with a reason
  ([Declarative probe patches through a Helm post-renderer](decisions/0089-declarative-probe-patches-through-a-helm-post-renderer.md#decision)).
- **Rendering with redaction.** What the engine renders for a cluster has its
  secret-looking values redacted before it is printed
  ([Render for portability and redact rendered output](decisions/0021-render-redaction-and-portability-rendering.md#decision)).
- **Resume from a partial run.** A rerun converges what is left
  ([Safety principles](../../principles/safety/README.md), Every operation is safe to retry). The
  recovery decision behind a resume is linked under Decisions, not claimed here.

### Built, with no accepted ADR

Built, and grounded in a module's own code or in AGENTS.md rules rather than an
accepted ADR. Each is a capability in [CAPABILITIES.md](CAPABILITIES.md), held as decided until an accepted ADR settles it
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)):

- **Staged configuration.** `reconcileConfiguration` reconciles the enabled
  releases that start after the Argo CD delivery, in catalog order
  (`platform/staged-configuration*`). Its header cites
  [Run a Keycloak for the platform organization's operators](../identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md),
  which decides a different thing. An open question.
- **Platform stop.** `platformStop` in `platform/lifecycle*` stops the registry
  forward. No accepted ADR names it. An open question.

## What it does not offer

- **Its own reconciliation.** The engine calls Helm, kubectl and the
  controllers and waits on what they report; it does not take over their
  reconciliation ([Give each upstream tool one responsibility](../../decisions/0002-tool-responsibility-boundaries.md#decision)).
- **A release with no readiness check.** The schema and the validation both
  reject an empty list ([One set of readiness checks for waits and status](decisions/0016-release-readiness-checks-drive-wait-and-status.md#decision)).
- **An admission gate opened before the readiness manifest passes.** Admission stays closed
  until every prerequisite proves ready
  ([Platform readiness manifest, evidence, and the closing gate](decisions/0067-platform-readiness-manifest-and-evidence.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Fail closed).
- **Acting on the current kube context.** Every kubectl and Helm call names the
  overlay's configured context.
- **The rollback decision.** Which release rolls back, and who owns that
  rollback, are Platform releases'
  ([Platform releases reach vps by a recorded rollout and roll back by revert](../platform-releases/decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md),
  [Rollback goes through the release owner and host maintenance never drains](../platform-releases/decisions/0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md)).
- **Argo CD's own sync.** The engine waits on Argo CD's health and never runs
  Argo CD ([Deliver platform configuration through the platform Argo CD](../portal/decisions/0043-platform-configuration-through-argo-cd.md#decision)).

## Next to other domains

- **Platform releases** decides the sizing values, the one rollback owner per
  release, and the chart and release locks. The engine applies what it decides,
  and `reconcile.ts` calls that domain's recovery for a canceled upgrade
  ([Platform releases charter](../platform-releases/CHARTER.md)). Its
  `release-recovery.ts` is that domain's code; see Decisions for [Release-only `app up` and verified cleanup before resume](decisions/0063-lifecycle-resume-and-release-only-app-up.md).
- **Kore CLI** owns the command table, validation before a mutation, the
  environment lock, the journal and the injectable runner. The engine runs inside
  them. The bounded retry of transient kubectl mutations that [Restart readiness and transient kubectl retry](decisions/0065-restart-readiness-and-transient-kubectl-retry.md) decides
  runs in the CLI's runner (`runtime/retry*`)
  ([CLI charter](../cli/CHARTER.md)).
- **Admission policy** owns the admission gate, its constraints and its probes.
  The readiness manifest and its evidence are the engine's, and the admission
  gate opens on that evidence ([context map](../context-map.md)).
- **Operator portal and GitOps** runs Argo CD and owns its configuration; the
  `readiness-argocd*` check that judges its health is the engine's.
- **Names and certificates** owns the certificate and issuer rules; the checks
  that judge them, `readiness-certificate*` and `readiness-issuer*`, are the
  engine's ([Names and certificates charter](../names-certificates/CHARTER.md)).
- **Name serving** owns `readiness-gateway*` and its Gateway and route checks.
  The engine does not claim them.
- **Secrets** owns `readiness-openbao*`, and `reconcile-token-version.spec.ts`
  in the engine's `reconcile*` family. The engine does not claim them.
- **Host and node** owns each overlay's `nodeCount` and the node's capacity
  budget. The engine reads neither as its own.
- **Mesh and network security** owns the mesh's configuration. The engine
  installs the mesh's releases in the catalog's order
  ([Mesh and network security charter](../mesh-security/CHARTER.md)).
- **Identity and access** and **Platform releases** name engine-side modules
  outside the Code line; see the open questions.

## Invariants

- **The catalog is the desired state, and its order is derived.** Releases
  install in the order `components.yaml` declares
  ([Declare releases, ownership, and versions in the catalog](decisions/0011-catalog-owned-releases-and-versions.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Each app requests its desired state from its own
  repository).
- **One set of readiness checks waits and reports.** Every component declares
  at least one check, and the wait and status read the same set
  ([One set of readiness checks for waits and status](decisions/0016-release-readiness-checks-drive-wait-and-status.md#decision)).
- **The readiness manifest records evidence only when it passes.** Every
  prerequisite must prove ready in one evaluation before the engine records the
  manifest's evidence, and the admission gate that Admission policy owns stays
  closed without that record
  ([Platform readiness manifest, evidence, and the closing gate](decisions/0067-platform-readiness-manifest-and-evidence.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Fail closed).
- **A failure fails fast and names its cause.** The watcher fails the wait with
  the cause it finds, never with a bare timeout
  ([Fail-fast readiness diagnosis](decisions/0035-fail-fast-readiness-diagnosis.md#decision);
  [AGENTS.md](../../principles/platform/README.md), It just works).
- **The engine coordinates and never reimplements.** It calls the upstream
  tools and waits on their readiness
  ([Give each upstream tool one responsibility](../../decisions/0002-tool-responsibility-boundaries.md#decision)).
- **Bootstrap installs controllers and image trust only**
  ([Bootstrap installs controllers and image trust only](decisions/0027-bootstrap-installs-controllers-and-image-trust-only.md#decision)).
- **A runtime CRD group has one owner.** The component that claims a group is
  the one status audits for it
  ([Own runtime-installed CRDs by API group, and audit them in status](decisions/0057-runtime-crd-ownership.md#decision);
  [AGENTS.md](../../principles/platform/README.md), One owner per resource).
- **Every mutation names its environment and configured context.** No kubectl or
  Helm call falls back to the current context.
- **The catalog is validated before any release is installed.** A failure is
  deterministic and comes before any mutation.
- **Rendered output is redacted.** Secret-looking values are removed before the
  engine prints a rendered manifest
  ([Render for portability and redact rendered output](decisions/0021-render-redaction-and-portability-rendering.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Secrets live only in the secrets store).
- **Restart readiness precedes every apply**
  ([Restart readiness and transient kubectl retry](decisions/0065-restart-readiness-and-transient-kubectl-retry.md#decision)).
- **A resources-only release waits for hooks only, and records why**
  ([Resources-only releases do not wait on claims that bind later](decisions/0086-resources-only-releases-do-not-wait-on-claims-that-bind-later.md#decision)).
- **A probe patch sets probe fields only, each with a reason**
  ([Declarative probe patches through a Helm post-renderer](decisions/0089-declarative-probe-patches-through-a-helm-post-renderer.md#decision)).
- **An environment's provider-owned CRD groups carry a reason each**
  ([Environments declare the CRD groups their provider owns](decisions/0088-provider-owned-crd-groups.md#decision)).
- **A rerun is safe and resumes what is left**
  ([Safety principles](../../principles/safety/README.md), Every operation is safe to retry).
  The CLI's lock serializes mutations per environment
  ([The Kore CLI's built mechanics are decided as capabilities](../cli/decisions/0238-the-kore-cli-s-built-mechanics-are-decided-as-capabilities.md#decision)).
- **Side effects run through one injectable runner.** The engine is testable
  without a cluster.

## Owned code

The `owns:` globs above are the claim; the ownership check reads them. They
start from the context map's Code line for the catalog engine. Where the Code
line's `readiness*` or `reconcile*` would reach a file another domain claims,
the globs list the engine's files by name.

- `infra/catalog/components.yaml` and `infra/catalog/readiness.yaml`: the
  catalog's release declarations and the readiness manifest. The other catalog
  files stay unclaimed; see the open questions.
- `infra/helm-plugins/kore-patch/**`: the Helm post-renderer that applies probe
  patches ([Declarative probe patches through a Helm post-renderer](decisions/0089-declarative-probe-patches-through-a-helm-post-renderer.md)).
- `tools/kore/src/platform/`: the engine's modules. `bootstrap*`, `fail-fast*`,
  `render*`, `lifecycle*`, `patches*`, `apiserver-ready*`,
  `staged-configuration*` and `crd-ownership-*` are claimed by prefix, and so
  are `up.ts`, `status.ts`, `helm.ts`, `helm.spec.ts` and `helm-support.ts`,
  each with its spec. `reconcile.ts` and two of its specs are claimed by name,
  because `reconcile*` would take in `reconcile-token-version.spec.ts`, which
  Secrets owns. `readiness*` is listed file by file, because it would take in
  `readiness-gateway*` (Name serving), `readiness-openbao*` (Secrets) and
  `readiness-organization*`, which this charter claims
  ([Context map follow-ups from the domain charter PRs](https://github.com/corekraft/kore/issues/2573)).
- `tools/kore/src/config/`: `order*`, `readiness*` (the readiness loader and its
  fixtures), `component-values*`, `crd-ownership*` and `patch-validation*`.
- `tools/kore/src/cluster/readiness.ts`: the wait for the API server and a Ready
  node after a restart ([Restart readiness and transient kubectl retry](decisions/0065-restart-readiness-and-transient-kubectl-retry.md)).

Claimed by this charter as settled by [Context map follow-ups from the domain charter PRs](https://github.com/corekraft/kore/issues/2573):
`gated-release*`, and the integration specs for the engine's modules, which the
Code line does not name.

Not claimed: `capacity-status*` (Host and node's), `release-recovery*` (Platform
releases) and the domain-specific `helm-*` argument modules. The `helm-*`
disposition is an open question.

## Capability requests

Filed against it, by [Platform releases](../platform-releases/CHARTER.md). Both
are open requests, not decisions, so neither is a capability here:

- Threading whether delivery is installed through `reconcileConfiguration`,
  `reconcileComponent` and `recoverUndeployedRelease` ([Refuse the Argo CD rollback only once kore-config-delivery is installed](https://github.com/corekraft/kore/issues/2122)).
- Applying the sizing values in the catalog's order (cited to [Platform releases reach vps by a recorded rollout and roll back by revert](../platform-releases/decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md)). An open
  request.

Filed by this domain: none. The open questions below are for [Context map follow-ups from the domain charter PRs](https://github.com/corekraft/kore/issues/2573) to settle
before any request is filed.

## Decisions

This domain's ADRs, all `accepted` and homed here in
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[Declare releases, ownership, and versions in the catalog](decisions/0011-catalog-owned-releases-and-versions.md),
[One set of readiness checks for waits and status](decisions/0016-release-readiness-checks-drive-wait-and-status.md),
[Render for portability and redact rendered output](decisions/0021-render-redaction-and-portability-rendering.md),
[Crossplane Functions are their own release with readiness checks](decisions/0023-crossplane-functions-own-release-and-readiness.md),
[Bootstrap installs controllers and image trust only](decisions/0027-bootstrap-installs-controllers-and-image-trust-only.md),
[Fail-fast readiness diagnosis](decisions/0035-fail-fast-readiness-diagnosis.md),
[Own runtime-installed CRDs by API group, and audit them in status](decisions/0057-runtime-crd-ownership.md),
[Restart readiness and transient kubectl retry](decisions/0065-restart-readiness-and-transient-kubectl-retry.md),
[Platform readiness manifest, evidence, and the closing gate](decisions/0067-platform-readiness-manifest-and-evidence.md),
[Resources-only releases do not wait on claims that bind later](decisions/0086-resources-only-releases-do-not-wait-on-claims-that-bind-later.md),
[Environments declare the CRD groups their provider owns](decisions/0088-provider-owned-crd-groups.md) and
[Declarative probe patches through a Helm post-renderer](decisions/0089-declarative-probe-patches-through-a-helm-post-renderer.md).
They move into this folder with [Move ADRs: Catalog engine (catalog-engine)](https://github.com/corekraft/kore/issues/2442); the links above change with the move.

Two decisions this domain leans on are not its own:

- [Release-only `app up` and verified cleanup before resume](decisions/0063-lifecycle-resume-and-release-only-app-up.md),
  homed here and linked, not claimed. Its code, `release-recovery.ts`, is
  Platform releases' and is not claimed here. This charter links the decision
  and claims no file for it, as the CLI charter does for [Restart readiness and transient kubectl retry](decisions/0065-restart-readiness-and-transient-kubectl-retry.md)'s retry.
- [Give each upstream tool one responsibility](../../decisions/0002-tool-responsibility-boundaries.md), platform-wide.

[Resources-only releases do not wait on claims that bind later](decisions/0086-resources-only-releases-do-not-wait-on-claims-that-bind-later.md) and [Environments declare the CRD groups their provider owns](decisions/0088-provider-owned-crd-groups.md) are dated 2026-11-12, after
[Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md)
(2026-11-11), and name no feature flag or safety pattern. This charter declares no
flag for them; their capability entries say so. See the open questions.

## Open questions

For [Context map follow-ups from the domain charter PRs](https://github.com/corekraft/kore/issues/2573) to settle. None of
these blocks this draft; each is left as drafted.

- **`readiness-organization*` and `gated-release*`.** Settled by
  [Context map follow-ups from the domain charter PRs](https://github.com/corekraft/kore/issues/2573): this charter claims
  both.
- **`capacity-status*`.** Host and node says something about it; it is
  unclaimed here.
- **Catalog files no charter owns.** `infra/catalog/versions.yaml`,
  `infra/catalog/seeds.yaml`, `infra/catalog/schemas/components.schema.json`,
  `infra/catalog/schemas/readiness.schema.json` and
  `infra/apis/crossplane-functions/functions.yaml` are not on the Code line and
  are unclaimed.
- **Engine-side modules named outside the Code line.** Identity's charter names
  `config/platform-keycloak-wait*` and `config/keycloak-operator-probe*` as the
  engine's readiness and wait modules. Secrets' charter names
  `platform/fingerprint-runtime.spec.ts` as testing the engine's fingerprint.
  Operator portal's charter names `integration/platform/platform.argocd-admission.spec.ts`.
  None is on the Code line, so none is claimed here.
- **Built with no ADR.** `staged-configuration*` cites [Run a Keycloak for the platform organization's operators](../identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md) in its header,
  which decides a different thing. `platformStop` in `lifecycle*` has no
  accepted ADR. Both are claimed, because the Code line names them.
- **Homonyms and shared terms the context map does not list.** Each needs a
  glossary entry in the glossary slice, with the map's rule applied:
  - **Catalog** (the repository's `infra/catalog` and this domain), and
    **catalog entity**, which the map gives to Operator portal's Backstage entry
    for a service.
  - **Configuration phase** ([Bootstrap installs controllers and image trust only](decisions/0027-bootstrap-installs-controllers-and-image-trust-only.md)'s `configuration` phase).
  - **Generation**: the `platform.kore.dev/activation-generation` label that
    bootstrap writes.
  - **Flag manifest** (`infra/catalog/flags.yaml` and `config/flag-manifest`),
    and whether it is the readiness manifest (`infra/catalog/readiness.yaml`,
    [Platform readiness manifest, evidence, and the closing gate](decisions/0067-platform-readiness-manifest-and-evidence.md)). The readiness manifest is one more sense of the map's listed
    Manifest term, an addition to that entry, not a new homonym.
  - **Claim**: a component's claim on CRD groups ([Own runtime-installed CRDs by API group, and audit them in status](decisions/0057-runtime-crd-ownership.md)), [Resources-only releases do not wait on claims that bind later](decisions/0086-resources-only-releases-do-not-wait-on-claims-that-bind-later.md)'s claims
    that bind later, and the map's shared term **Database claim**, the likeliest
    clash.
  - **Resume**: the engine's resume ([Release-only `app up` and verified cleanup before resume](decisions/0063-lifecycle-resume-and-release-only-app-up.md)) and the CLI's interrupted
    operation in the journal.
  - **Owner**: the one owner per resource (AGENTS.md) and the `releaseOwner`
    fact that Platform releases reads.
  - **Release**: a catalog component, and a platform release, which is a tag
    ([Platform releases charter](../platform-releases/CHARTER.md)).
- **[Resources-only releases do not wait on claims that bind later](decisions/0086-resources-only-releases-do-not-wait-on-claims-that-bind-later.md) and [Environments declare the CRD groups their provider owns](decisions/0088-provider-owned-crd-groups.md) and a flag.** [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md) requires every change to declare a
  safety pattern. Both ADRs are dated after it and name none. Drafted: no
  declaration here, and the capability entries give the reason. [Context map follow-ups from the domain charter PRs](https://github.com/corekraft/kore/issues/2573) may ask
  for one.
- **[Print the failing pod logs before a failed platform release rolls back](https://github.com/corekraft/kore/issues/1701) and the map's Items entry.** [Print the failing pod logs before a failed platform release rolls back](https://github.com/corekraft/kore/issues/1701) carries `product-catalog-engine`.
  Its diagnosis is [Fail-fast readiness diagnosis](decisions/0035-fail-fast-readiness-diagnosis.md)'s, and the rollback path it touches is Platform
  releases'. The label stays. The map's Items entry for this domain is "none", so
  the map's owner should reconcile it.

## Review

Challenger sign-off: pending
