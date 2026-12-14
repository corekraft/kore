---
status: active
summary: Operator portal and GitOps runs the platform organization's operator portal, Backstage, which reads the clusters as the operator and shows each delivered service's Argo CD view through a read-only account the operators' policy gates, and it runs the Argo CD that owns the configuration phase and syncs each configuration chart from git by digest. The early phases and the image policy stay with kore. It never runs a Gateway, a listener, a certificate, a policy or an image signature.
last-verified: 2026-11-30
owns:
  [
    "docs/domains/portal/**",
    "images/backstage/**",
    "infra/charts/platform-backstage/**",
    "infra/charts/platform-config-delivery/**",
    "infra/charts/platform-config/Chart.yaml",
    "infra/charts/platform-config/values.yaml",
    "infra/charts/platform-config/templates/backup-facts.yaml",
    "infra/charts/platform-config/templates/namespaces.yaml",
    "infra/charts/platform-config/templates/secret-store.yaml",
    "infra/environments/common/values/argocd.yaml",
    "infra/environments/common/values/platform-backstage.yaml",
    "infra/environments/vps/values/mirror/argocd.yaml",
    "infra/environments/vps/values/mirror/platform-backstage.yaml",
    "infra/environments/vps/values/platform-config.yaml",
    "infra/environments/managed-example/values/mirror/argocd.yaml",
    "infra/environments/managed-example/values/mirror/platform-backstage.yaml",
    "infra/environments/managed-example/values/platform-config.yaml",
    "tools/kore/src/platform/backstage-*",
    "tools/kore/src/platform/portal-secrets*",
    "tools/kore/integration/config/backstage-dockerfile.spec.ts",
    "tools/kore/integration/config/backstage-image-lock.spec.ts",
    "tools/kore/integration/config/platform-backstage-*",
    "tools/kore/integration/config/platform-config-delivery-chart*",
    "tools/kore/integration/config/platform-config-delivery-project*",
    "tools/kore/integration/config/platform-config-delivery-schema*",
    "tools/kore/integration/config/platform-config-delivery-values*",
    "tools/kore/integration/config/platform-portal-flag.spec.ts",
    "tools/kore/integration/config/portal-chart-values.spec.ts",
    "tools/kore/integration/platform/portal-host-rendering.spec.ts",
    "tools/*/integration/contracts/portal/**",
  ]
---

# Operator portal and GitOps

An operator looks at the platform's services in one place, and Argo CD takes
the platform's own configuration from git. Operator portal and GitOps is the
domain that runs both for the platform organization: Backstage, which the
operators sign in to and read through, and the Argo CD that owns the
configuration phase and syncs each configuration chart by its digest. It
decides which of those two tools runs, who may ask them and how a chart reaches
the cluster. It does not decide what a configuration chart declares. Each
release's content belongs to the domain whose behaviour it carries.

It is a dormant domain: it has accepted ADRs and owned code but no item in the
owner's map beyond #2037 and #1358, so it has no lane until the owner ranks it
or one of its items ([Dormant domains](../dormant-domains.md)).

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

- **The platform organization's operator portal** (capability
  `operator-backstage`). One Backstage, for the platform organization's
  operators, signed in through the platform's Keycloak. Its Kubernetes plugin
  reads the clusters as the operator, so Kubernetes RBAC applies to what it
  shows. It runs behind `platform-portal`, on in local and off on vps and in
  managed-example. Decided by
  [Run a Backstage and an Argo CD for the platform organization's operators](decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md#decision)
  (accepted).
- **The Argo CD view of each delivered service** (capability
  `argocd-operator-view`). Backstage shows each delivered service's Argo CD
  Applications and workloads, read with a read-only service account, and the
  operators' permission policy decides who may ask. The delivered Services'
  Applications and workloads carry `app.kubernetes.io/part-of=<service>`, the
  label the entity's selector uses. Decided by
  [Backstage reads the Argo CD view as its own service account, gated by the operators policy](decisions/0180-backstage-reads-the-argo-cd-view-as-its-own-service-account-gated-by-the-operators-policy.md#decision)
  (accepted), which refines [Run a Backstage and an Argo CD for the platform organization's operators](decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md). It rides `platform-portal`.
- **The platform organization's Argo CD** (capability
  `argocd-installed-in-core`). `kore` installs it in the core phase, cluster
  scoped and in its own AppProject, behind `platform-argocd-delivery`, and only
  the platform operators' Keycloak group may change it. Decided by
  [Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md#decision)
  (accepted) and by
  [Run a Backstage and an Argo CD for the platform organization's operators](decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md#decision)
  (accepted), which gives the platform organization its own Argo CD.
- **The configuration phase, synced from git by digest** (capability
  `config-phase-delivered-by-argocd`). Argo CD owns each release in the
  configuration phase: `opa-authorizer`, `kore-postgresql-api`,
  `kore-policy-templates`, `kore-policy-constraints`, `kore-local-tls` and
  `kore-platform-config`. Each one is synced from its published chart by that
  chart's digest, and kore creates its Application and never runs Helm on it.
  Decided by
  [Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md#decision)
  (accepted). It rides `platform-argocd-delivery`.

### Waiting on "Run one Backstage and one Argo CD per tenant" and the "Deliver platform configuration through the platform Argo CD" handover amendment

Two pieces of this domain rest on decisions that are not yet accepted, so they
are not capabilities. A capability enters `CAPABILITIES.md` only once an
accepted ADR or a closed decision item decides it ([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md), Refinements of
2026-11-29).

- **Per-tenant Backstage and Argo CD**
  ([Run one Backstage and one Argo CD per tenant](decisions/0041-backstage-and-argo-cd-per-tenant.md),
  `proposed`). Each tenant root would get its own Backstage and namespace-scoped
  Argo CD. [Run one Backstage and one Argo CD per tenant](decisions/0041-backstage-and-argo-cd-per-tenant.md) keeps those clauses in Then, so they are not offered here.
- **The configuration handover's mechanics**
  ([Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md#amendment-the-handover-from-helm-to-argo-cd),
  its amendment). The amendment's digest-pinned `oci://` Applications, the
  handover that deletes nothing (`prune: false`, no finalizer) and the registry
  credential as an Argo CD repo-creds template are written as proposed. The
  amendment says it is not accepted until the #1110 live run passes; #1110 and
  its fixes #1289, #1291 and #1295 are closed. Whether the amendment is now
  accepted is an open question below. This charter counts only [Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md)'s
  decision bullets.

## What it does not offer

Each line below is "not today". Each would come as a filed capability request,
unless it restates a rule cited beside it.

- **Per-tenant Backstage or Argo CD.** Not offered: [Run one Backstage and one Argo CD per tenant](decisions/0041-backstage-and-argo-cd-per-tenant.md)'s per-tenant
  clauses stay in Then, and [Run one Backstage and one Argo CD per tenant](decisions/0041-backstage-and-argo-cd-per-tenant.md) is `proposed`. A tenant's own portal would
  come as a filed capability request once the owner ranks it
  ([Run one Backstage and one Argo CD per tenant](decisions/0041-backstage-and-argo-cd-per-tenant.md#decision)).
- **Backstage writing to a cluster.** Not offered today: [Run a Backstage and an Argo CD for the platform organization's operators](decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md) decides that
  Backstage reads clusters as the user. A write path would come as a filed
  request; the paused spec for an actions backend, #1176, is one place it would
  start.
- **Argo CD owning the early phases or the image policy.** Restates a decided
  rule: bootstrap, core and observability stay Helm releases under `kore`, and
  `kore-image-policy` stays with `kore`, so the tool that deploys cannot change
  which signatures are trusted
  ([Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md#decision);
  [The image trust authority](../images/decisions/0028-image-trust-authority.md#decision)).
- **Argo CD syncing a configuration chart by tag or version.** Restates a
  decided rule: a published chart is immutable, and Argo CD deploys only the
  digest `kore` recorded and signed
  ([Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Deploy often from one trusted release).
- **Operators outside the platform operators' group.** Restates a decided rule:
  Backstage's permission policy allows only members of `platform-operators` and
  denies a request with no identity
  ([Backstage reads the Argo CD view as its own service account, gated by the operators policy](decisions/0180-backstage-reads-the-argo-cd-view-as-its-own-service-account-gated-by-the-operators-policy.md#decision)).
- **Argo CD or Backstage holding a plaintext secret.** Restates a rule:
  every secret value lives only in the secrets store
  ([Platform principles](../../principles/platform/README.md), Secrets live only in the secrets store).
- **Rolling back an Argo CD-owned release through Helm.** Not offered: the
  refusal of that rollback belongs to Platform releases (#1541, #2122), which
  owns the rule. This domain runs the Argo CD that owns the release, and it
  does not decide a rollback
  ([context map](../context-map.md#products-and-items)).

## Next to other domains

- **App release pipeline** owns the golden-path delivery chart and the
  ApplicationSet that generates each service's Application, and the
  `service-delivery-by-digest` capability. Its rule that every delivered workload
  runs a signed digest is its own
  ([App release pipeline charter](../app-release/CHARTER.md), "Deploy by signed
  digest"). This domain runs the Argo CD those Applications live in, which syncs
  them from git by digest, and image admission still decides what runs
  ([Run a Backstage and an Argo CD for the platform organization's operators](decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md#decision);
  [Gate application admission on complete, fail-closed bootstrap](../policy/decisions/0004-fail-closed-application-admission-gate.md#decision)).
  Its watch on an Application's health (#1577) reads this domain's Argo CD.
- **Platform releases** owns the rule that an Argo CD-owned release never rolls
  back through Helm (#1541, #2122), the chart-lock modules `chart-lock-fetch*`
  and `chart-lock-drift*`, and the platform pods' sizing (#1600). Its charter
  claims each in its `owns:` and its rules
  ([Platform releases charter](../platform-releases/CHARTER.md), "One rollback
  owner per release" and "Every platform pod sized from the measurement").
- **Catalog engine** owns the `readiness*` family, including
  `readiness-argocd*`, and the catalog's `components.yaml`, where the `argocd`,
  Backstage and config-delivery releases are declared. Admission waits on Argo
  CD health: `kore platform up` waits for each Argo CD-owned Application to be
  synced and healthy before the admission gate opens, so admission stays closed
  until every prerequisite is ready
  ([Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md#decision);
  [Gate application admission on complete, fail-closed bootstrap](../policy/decisions/0004-fail-closed-application-admission-gate.md#decision)).
  `readiness-argocd*` judges that health.
- **Name serving** owns the gateway templates in `kore-platform-config`
  (`gateway*.yaml`), the shared Gateway, and every route. Backstage's route
  (`platform-backstage` `route.yaml`) is this domain's, and it attaches to Name
  serving's shared Gateway.
- **Names and certificates** owns the platform wildcard certificate in
  `kore-platform-config` (`wildcard-certificate.yaml`), and the `kore-local-ca`
  ConfigMap Backstage mounts ([Pods resolve platform names through the bundled DNS and trust the local CA from a ConfigMap](../names-certificates/decisions/0135-pods-resolve-platform-names-through-the-bundled-dns-and-trust-the-local-ca-from-a-configmap.md)).
- **Secrets** owns the store's contract and its token source. This domain owns
  the `secret-store.yaml` template that renders the platform's secret store, and
  `portal-secrets*`.
- **Data protection and recovery** owns the facts `backup-facts.yaml` renders
  (`config/backup-facts*`). This domain owns the template.
- **Mesh and network security** owns `mesh-policy.yaml` in the same chart.
- **Identity and access** provides the operators' sign-in and the
  `platform-operators` group Backstage and Argo CD read ([Run a Keycloak for the platform organization's operators](../identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md) and [Backstage reads the Argo CD view as its own service account, gated by the operators policy](decisions/0180-backstage-reads-the-argo-cd-view-as-its-own-service-account-gated-by-the-operators-policy.md)).
  Its OpenFGA backing of the Backstage permission policy is #1142, paused.
- **Data services** provides the PostgreSQL claim Backstage's database rides
  (`platform-backstage` `database.yaml`).
- **Signals and alerts** uses `platform-portal` for its notify-only path. This
  domain owns the flag; Signals and alerts owns what the path does.
- **Images** builds, signs and locks the Backstage image by digest; this domain
  owns the image's source (`images/backstage/**`) and the chart that runs it.
- **Local environment** runs `kore local up`, which turns these flags on in
  local.

## Invariants

- **Argo CD owns the configuration phase, and kore owns the early phases.** The
  bootstrap, core and observability releases stay Helm releases under `kore`.
  For an Argo CD-owned release, `kore` creates the Application from the catalog
  and never runs Helm on it
  ([Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md#decision);
  [AGENTS.md](../../principles/platform/README.md), One owner per resource).
- **The image policy stays with `kore`.** The tool that deploys does not change
  which signatures are trusted
  ([Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md#decision);
  [The image trust authority](../images/decisions/0028-image-trust-authority.md#decision)).
- **A configuration chart is synced by its recorded digest.** Published charts
  are immutable, `kore` records and signs each chart's digest, and Argo CD
  deploys only what was built from the repository
  ([Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Deploy often from one trusted release).
- **Backstage reads clusters as the user.** Its Kubernetes plugin uses the
  operator's OIDC token, so Kubernetes RBAC applies
  ([Run a Backstage and an Argo CD for the platform organization's operators](decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md#decision)).
- **The Argo CD view is read-only and gated by the operators' policy.** The
  service account's ClusterRole gets and lists Argo CD Applications and
  Deployments, with no wildcard. Only platform operators may ask, and a request
  with no identity is denied
  ([Backstage reads the Argo CD view as its own service account, gated by the operators policy](decisions/0180-backstage-reads-the-argo-cd-view-as-its-own-service-account-gated-by-the-operators-policy.md#decision)).
- **Only the platform operators' group may change Argo CD.** Its Keycloak group
  is the one that may change the platform Argo CD
  ([Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md#decision)).
- **Secrets live only in the secrets store.** Credentials reach Argo CD and
  Backstage through the cluster, and nothing here writes a credential to a file
  or to git
  ([Platform principles](../../principles/platform/README.md), Secrets live only in the secrets store).
- **Changes behind a flag go live only by activation.** Both flags this domain
  reads, `platform-portal` and `platform-argocd-delivery`, are off wherever no
  recorded outcome turns them on, and only `harness flag activate` turns one on,
  after a recorded live outcome for that flag and environment
  ([Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).
- **Every mutation names its environment and context.** `kore` applies the Argo
  CD install and each Application to the configured context of the named
  environment, never the current one
  ([Safety principles](../../principles/safety/README.md), Read-only by default, explicit to
  mutate).
- **Pinned versions.** Argo CD, Backstage and the charts they run use exact
  versions from `infra/catalog/versions.yaml` and the catalog's pins
  ([Platform principles](../../principles/platform/README.md), Pin everything).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them. Each
glob is one the map's code line gives this domain, or a file the map and the
other charters leave to it. Matching has no negation, so where another charter
holds part of a tree, this charter lists its own files one by one.

- `infra/charts/platform-backstage/**`: the Backstage release, its database
  claim, route, RBAC and OIDC client.
- `infra/charts/platform-config-delivery/**`: the AppProject and the Argo CD
  Applications that hand the configuration phase to Argo CD.
- `infra/charts/platform-config/`: `Chart.yaml`, `values.yaml`, and the
  `namespaces.yaml`, `secret-store.yaml` and `backup-facts.yaml` templates. The
  chart's gateway templates, mesh policy, wildcard certificate and shared
  helpers are not claimed here (see below).
- The overlay values, named file by file so none reaches
  `infra/environments/local/**`, which the context map gives Local environment:
  `argocd.yaml` and `platform-backstage.yaml` in `common`, and their `mirror`
  copies in `vps` and `managed-example`; and `platform-config.yaml` in `vps` and
  `managed-example`.
- `images/backstage/**`: the Backstage image's source and build.
- `tools/kore/src/platform/backstage-*` and `portal-secrets*`: the Backstage
  OIDC and the portal's secret handling.
- The integration specs named in `owns:` for Backstage, the config-delivery
  charts, the portal flag and the portal's chart values, and
  `tools/*/integration/contracts/portal/**`, the contract tests this domain
  writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed:
  - `tools/kore/integration/config/platform-argocd-delivery-flag.spec.ts` and
    `tools/kore/integration/platform/argocd-release-render.spec.ts`: they wait on
    the owner of `platform-argocd-delivery` (see open questions).
  - `infra/environments/local/**`: Local environment's, including its
    `platform-config.yaml`.
  - `infra/charts/platform-config/templates/gateway*.yaml`: Name serving's.
  - `infra/charts/platform-config/templates/mesh-policy.yaml`: Mesh and network
    security's.
  - `infra/charts/platform-config/templates/wildcard-certificate.yaml`: Names and
    certificates'.
  - `infra/charts/platform-config/templates/_helpers.tpl`: shared; most of it is
    Name serving's gateway helpers. See open questions.
  - `infra/charts/golden-path-delivery/**`: App release pipeline's.
  - `tools/kore/src/platform/readiness-argocd*` and
    `platform.argocd-admission.spec.ts`: the catalog engine's `readiness*` family.
  - `platform-config-delivery-role-split.spec.ts`: Database change safety's.
  - `tools/kore/src/platform/chart-delivery.ts`: unclaimed, and it composes
    values for every delivered release; see open questions.
- Straddling: each file below sits in a tree the context map starts another
  domain from. Each is a carve-out to settle as a follow-up on this charter's
  pull request:
  - `infra/charts/platform-config/values.yaml` and the vps and managed-example
    `platform-config.yaml` overlays hold the values of every template in
    `kore-platform-config`, the gateway and mesh values included.
  - `infra/charts/platform-config/templates/namespaces.yaml` labels the
    `kore-system` namespace the shared Gateway reads (`platform.kore.dev/shared-gateway`).
    The label is rendered here; the listener that reads it is Name serving's.

## Capability requests

Operator portal and GitOps files requests against:

- **Identity and access:** the operators' sign-in and the `platform-operators`
  group ([Run a Keycloak for the platform organization's operators](../identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md) and [Backstage reads the Argo CD view as its own service account, gated by the operators policy](decisions/0180-backstage-reads-the-argo-cd-view-as-its-own-service-account-gated-by-the-operators-policy.md)). The map's row is `portal | identity (ADR 0180)`.
  The OpenFGA backing of the Backstage permission policy is #1142, paused.

Requests filed against Operator portal and GitOps, per the context map and the
open issues:

- **Platform releases:** the Helm rollback refusal for an Argo CD-owned release
  (#1541, #2122). The rule is Platform releases' and reads this domain's Argo CD.
- **App release pipeline:** the delivery pass watches an Application and reverts
  an unhealthy bump (#1577). It reads this domain's Argo CD.

No new request was found while drafting this charter: the rows above are the
map's, and each is already a filed issue or a map row.

## Open questions

- **Is [Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md)'s handover amendment accepted now?** The amendment is written as
  `proposed` until the #1110 live run passes. #1110 and its fixes are closed. An
  owner or an ADR record decides whether the amendment's `oci://` Applications,
  the handover that prunes nothing and the repo-creds template are accepted. This
  charter counts only the decision bullets.
- **Who owns `platform-argocd-delivery`?** The flag is declared in
  `infra/catalog/flags.yaml`. App release pipeline's charter names it for service
  delivery, and this charter names it for the Argo CD install and the
  configuration handover. Neither charter says which domain owns the flag. This
  charter does not claim the catalog entry, nor the flag's integration spec or
  the Argo CD render spec.
- **Which homonym pairs go on the context map's list (#2573)?** Four words this
  glossary uses in its own sense also mean something else in another glossary or
  charter, and none is on the context map's homonym list yet. The candidates, each
  with its two senses:
  - _application_: an Argo CD Application here, not the **App record** of the app
    model ([GLOSSARY.md](GLOSSARY.md), the opening paragraph).
  - _operator_: a platform operator here, not a Kubernetes operator
    ([GLOSSARY.md](GLOSSARY.md), the opening paragraph).
  - _catalog_: Backstage's catalog, where each service is a **Catalog entity**
    ([GLOSSARY.md](GLOSSARY.md)), and the catalog engine's catalog,
    `components.yaml` and `readiness.yaml`, in the next-to lines above.
  - _configuration handover_: the move of a configuration release to Argo CD
    ([GLOSSARY.md](GLOSSARY.md)), not the Factory glossary's **Handover**, which
    passes a case between sessions.
    Nothing is merged or filed here. #2573 decides which pairs the context map lists.
- **Who owns the shared files no charter claims?** `infra/charts/platform-config/templates/_helpers.tpl`
  holds the gateway helpers (Name serving's) beside the namespace and secret
  helpers this domain renders. `tools/kore/src/platform/chart-delivery.ts`
  composes the values of every delivered release, the handover among them.
  `infra/catalog/flags.yaml` is no charter's. Each is unclaimed, so the ownership
  check warns about it. The owner decides whether any of them moves here.
- **Does [Run one Backstage and one Argo CD per tenant](decisions/0041-backstage-and-argo-cd-per-tenant.md) stay proposed?** Its per-tenant clauses are Then. This charter
  names it as evidence and offers nothing from it.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md),
[Run a Backstage and an Argo CD for the platform organization's operators](decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md)
and
[Backstage reads the Argo CD view as its own service account, gated by the operators policy](decisions/0180-backstage-reads-the-argo-cd-view-as-its-own-service-account-gated-by-the-operators-policy.md)
(`accepted`), and
[Run one Backstage and one Argo CD per tenant](decisions/0041-backstage-and-argo-cd-per-tenant.md) (`proposed`).
They stay where they are until
[#2436](https://github.com/corekraft/kore/issues/2436) moves them into
`decisions/` here, so the links above name their current paths.

[Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md)'s amendment on the handover is not a separate decision here: it is
written as `proposed` in that ADR, and its acceptance is the open question above.

## Challenger sign-off

Pending. The lead runs the challenger from another product once this pull
request is green, and the sign-off is recorded on the pull request.
