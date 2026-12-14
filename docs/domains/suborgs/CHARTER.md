---
status: active
summary: Suborg tenancy runs the Organization and Service platform APIs that own tenant namespaces, labels them by tenant and organization, gives each tenant namespace its quota, limits and default-deny policies, and turns an owner's grant into policy. The suborg layout itself, its records, project, delivery, safe removal, teardown and declared egress wait on #2595's decision on "A suborg is the namespace, quota and trust boundary of its services".
last-verified: 2026-11-29
owns:
  [
    "docs/domains/suborgs/**",
    "infra/charts/platform-apis/Chart.yaml",
    "infra/charts/platform-apis/values.schema.json",
    "infra/charts/platform-apis/templates/appproject-rbac.yaml",
    "infra/charts/platform-apis/templates/namespace-rbac.yaml",
    "infra/charts/platform-apis/templates/organization-composition.yaml",
    "infra/charts/platform-apis/templates/organization-xrd.yaml",
    "infra/charts/platform-apis/templates/secret-store-rbac.yaml",
    "infra/charts/platform-apis/templates/service-composition.yaml",
    "infra/charts/platform-apis/templates/service-xrd.yaml",
    "infra/services/**",
    "tools/kore/src/config/organization-records*",
    "tools/kore/src/config/suborg-names*",
    "tools/kore/src/config/suborg-delivery-args*",
    "tools/kore/src/config/cross-file-check*",
    "tools/kore/src/config/cross-file-rules*",
    "tools/kore/src/config/service-registrations*",
    "tools/kore/src/config/platform-domain-suborg-network.spec.ts",
    "tools/kore/src/platform/suborg-delivery*",
    "tools/kore/src/platform/fixtures/platform-apis.*",
    "tools/kore/integration/cli-validate-cross-file.spec.ts",
    "tools/kore/integration/cli-validate-organizations.spec.ts",
    "tools/kore/integration/config/service-registrations.spec.ts",
    "tools/kore/integration/config/suborg-tenancy-flag.spec.ts",
    "tools/kore/integration/config/suborg-network-policy-flag.spec.ts",
    "tools/kore/integration/config/suborg-delivery-project-flag.spec.ts",
    "tools/kore/integration/platform/organization-service-apis*",
    "tools/kore/integration/platform/suborg-tenancy-render.spec.ts",
    "tools/kore/integration/platform/suborg-network-render.spec.ts",
    "tools/kore/integration/platform/suborg-delivery-project-*",
    "tools/kore/integration/platform/suborg-render-support.ts",
    "tools/*/integration/contracts/suborgs/**",
  ]
---

# Suborg tenancy

Many teams' services share one cluster, and a team that cannot trust another
must not reach its workloads, read its Secrets or starve it of capacity
([Isolate tenants by namespace in one shared cluster](decisions/0037-tenant-isolation-by-namespace.md#context)).
Suborg tenancy is the domain that separates them. It runs the `Organization`
and `Service` platform APIs, which own every tenant namespace: its labels, its
quota and limits, the policies that deny traffic from other tenants and the
grants that open it. The unit of isolation is the suborg, an organization one
level below the tenant root, once its ADR is decided.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

Decided by accepted ADRs, each with its capability id:

- **The Organization and Service platform APIs**
  (`organization-service-apis`). Two cluster-scoped Crossplane v2 composite
  resources in `platform.kore.dev`, with one composition per environment, own
  tenant namespaces; no second tenancy operator such as Capsule is installed.
  They are on in local, behind `platform-organization-service-apis`
  ([Scope the Organization and Service platform APIs to the cluster](decisions/0115-scope-the-organization-and-service-platform-apis-to-the-cluster.md#decision),
  [Isolate tenants by namespace in one shared cluster](decisions/0037-tenant-isolation-by-namespace.md#decision)).
- **Tenant and organization labels** (`tenant-organization-labels`). Every
  namespace the APIs compose carries exactly two identity labels,
  `platform.kore.dev/tenant` and `platform.kore.dev/organization`. Each value
  is a label-safe identifier, and ancestry is read from the `Organization`
  resources, never parsed from a label
  ([Cap organization depth at four and label namespaces by tenant and organization](decisions/0038-organization-hierarchy-depth-and-labels.md#decision)).
- **Tenant namespace guardrails** (`tenant-namespace-guardrails`). Each tenant
  namespace gets a ResourceQuota and a LimitRange, the restricted Pod Security
  level and the image-admission include label. The quota has no default, so no
  unbounded tenant namespace exists ([Isolate tenants by namespace in one shared cluster](decisions/0037-tenant-isolation-by-namespace.md)). Built behind `suborg-tenancy`,
  off everywhere.
- **Default deny between tenant namespaces** (`tenant-default-deny`).
  Ingress from another tenant namespace is denied, except from the shared
  gateway, platform telemetry, probes and DNS. Egress to other tenant
  namespaces, platform namespaces and the Kubernetes API is denied ([Isolate tenants by namespace in one shared cluster](decisions/0037-tenant-isolation-by-namespace.md)).
  Built behind `suborg-network-policy`, off everywhere.
- **Sharing by owner grant** (`owner-grants`). A service's `allowFrom` lists
  the services it admits. Each grant across tenant namespaces becomes an Istio
  AuthorizationPolicy that names the grantee's workload identity, plus a
  NetworkPolicy that opens the owner's pods to the grantee's namespace only.
  Removing the grant removes both. `kore validate` refuses a grant that names
  no service of the environment, or names the service itself
  ([Share services by owner grant](decisions/0039-service-sharing-by-owner-grant.md#decision)).
  Built behind `suborg-network-policy`.

Decided only in [A suborg is the namespace, quota and trust boundary of its services](decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md),
which is `accepted` (2026-11-30, #2595), the six suborg layout capabilities
are decided and listed in [CAPABILITIES.md](CAPABILITIES.md). Declared egress
is not yet a capability: [A suborg is the namespace, quota and trust boundary of its services](decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md) defers it to its own ADR (#1583). Much of
it is built behind `suborg-tenancy` and its dependent flags, all off in every
overlay, and [CAPABILITIES.md](CAPABILITIES.md#not-yet-a-capability) lists
what is still not a capability.

- **Suborg records.** A suborg is an `Organization` one level below the
  tenant root `platform`, written as `infra/environments/<env>/organizations/<suborg>.json`.
  `kore validate` checks its name, parent and quota, and the cross-file rules
  check that each service names a declared suborg, that its requests fit that
  quota, and that the suborg quotas together fit the environment's capacity
  (#1547, #1549).
- **One namespace per suborg.** The Organization composition owns a namespace
  named exactly like the suborg and every label on it. The Service composition
  then creates no namespace (#1550).
- **An Argo CD project per suborg.** Its only destination is the suborg's
  namespace, its only source the Kore repository, and it allows no
  cluster-scoped kind (#1553), behind `suborg-delivery-project`.
- **Delivery into the suborg.** Services are delivered from each environment's
  records into their suborg's namespace and project (#1554).
- **Safe removal and a clean teardown.** Deleting a record prunes only its
  workloads, and removing a suborg that still holds services or data is
  refused (#1557). A sandbox suborg is torn down whole, and a check names
  anything left behind (#1582).
- **Declared egress.** An app declares the destinations it may reach, and
  the platform enforces the list (#1583, which writes its own ADR first).

## What it does not offer

- **A tenant's own CRDs or cluster-scoped rights.** Tenants reach
  capabilities only through platform APIs
  ([Isolate tenants by namespace in one shared cluster](decisions/0037-tenant-isolation-by-namespace.md#consequences)).
  A dedicated tier, a vCluster per tenant, is not offered today; it would come
  as a filed capability request, with its own ADR when a tenant first needs it
  ([Isolate tenants by namespace in one shared cluster](decisions/0037-tenant-isolation-by-namespace.md)).
- **A second tenancy operator.** Not offered: the platform APIs own tenant
  namespaces, RBAC and quotas, and a second operator would give them two
  owners ([Isolate tenants by namespace in one shared cluster](decisions/0037-tenant-isolation-by-namespace.md#decision);
  [AGENTS.md](../../principles/platform/README.md), One owner per resource).
- **A grant across tenants made by a tenant.** Not offered: only an operator
  grants access to a service or data in another tenant
  ([Share services by owner grant](decisions/0039-service-sharing-by-owner-grant.md#decision)).
  v1 has one tenant, so no cross-tenant grant exists yet.
- **Organizations nested below the first level.** Not offered today; deeper
  nesting would come as a filed capability request. [Cap organization depth at four and label namespaces by tenant and organization](decisions/0038-organization-hierarchy-depth-and-labels.md) allows four levels
  below the tenant root, while the `Organization` XRD and `kore validate`
  accept only a parent of `platform`. [A suborg is the namespace, quota and trust boundary of its services](decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md) (accepted) keeps v1 at
  that one level.
- **A parent blocking grants in its subtree.** Not offered today; it would
  come as a filed capability request. [Share services by owner grant](decisions/0039-service-sharing-by-owner-grant.md) lets a parent forbid grants
  below it, and with one level below the root no parent but `platform`
  exists to set it.
- **Grants shown in the portal.** Not offered today; it would come as a
  filed capability request against Operator portal and GitOps, which runs
  Backstage. [Share services by owner grant](decisions/0039-service-sharing-by-owner-grant.md) has the portal show grants on both services.
- **A mesh default-deny AuthorizationPolicy per namespace.** Not offered
  today; it would come as a filed capability request. Tenant namespaces are
  kept apart by NetworkPolicy, and an AuthorizationPolicy is composed only for
  a grant. #1246 and #1247 (paused) planned the mesh deny behind
  `tenant-network-isolation`, which `suborg-network-policy` has since
  overtaken.
- **Egress restricted by name.** Not offered today; it would come as a filed
  capability request. Open internet egress is the v1 default, and #1583 first
  writes the ADR that picks how a declared list is enforced.
- **Data removal.** Not offered: removing a database or retained volume stays
  the existing data-removal command, with its consent and second opt-in
  ([Separate claims from workloads and retain data by default](../../decisions/0003-separate-claims-and-retain-data.md#decision);
  [AGENTS.md](../../principles/safety/README.md), Destruction requires consent, data
  destruction requires more).

## Next to other domains

- **Mesh and network security** owns what the ambient label means, the mTLS
  and the identity on the wire, and the rule that audits enrollment
  ([Application namespaces are created and enrolled by `kore app up`](../mesh-security/decisions/0025-application-namespace-ambient-enrollment.md)).
  This domain owns the composition that puts the label on a tenant namespace,
  the NetworkPolicies and the grant policies. Declared egress (#1583) files a
  request against it only if its ADR picks the mesh.
- **Identity and access** owns the platform Keycloak and the realm step in the
  Organization composition. The catalog engine owns the readiness check
  `platform/readiness-organization*` ([Run a Keycloak for the platform organization's operators](../identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md), settled by
  [#2573](https://github.com/corekraft/kore/issues/2573)). Identity and access
  owns the workload identity a grant names
  ([Derive identity from ServiceAccounts and layer authorization](../identity/decisions/0007-workload-identity-and-layered-authorization.md)).
  This domain owns the composition the realm step sits in.
- **Secrets** owns the per-suborg store's contract: its name, the namespace
  it serves and the source it reads ([a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on](../secrets/decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md), `proposed`). This domain
  composes the store and its source namespace, and owns the RBAC that lets
  Crossplane manage them (`secret-store-rbac.yaml`). It also owns the suborg
  name rules, including the 51-character cap that holds while the store is on
  ([a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on](../secrets/decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md); `organization-records-secret-store.spec.ts`). The store's specs
  are Secrets'.
- **Name serving** owns the suborg ListenerSet's RBAC
  (`suborg-listener-set-rbac.yaml`) and its render spec, the default host rule
  and the hostname constraint. This domain's Organization composition renders
  the ListenerSet (#1634), and it carries the `sandbox` field Name serving asks
  for (#1673).
- **Images** owns application image admission. That covers the
  `suborg-image-policy` flag, its policy and specs
  ([Namespaces delivered from git are enrolled in image admission by their creator](../images/decisions/0181-namespaces-delivered-from-git-are-enrolled-in-image-admission-by-their-creator.md),
  [an application image is bound to its record by one enforce policy per record over its release digests](../images/decisions/0185-an-application-image-is-bound-to-its-record-by-one-enforce-policy-per-record-over-its-release-digests.md), `proposed`). This domain sets the include label on each namespace
  it creates, as [Namespaces delivered from git are enrolled in image admission by their creator](../images/decisions/0181-namespaces-delivered-from-git-are-enrolled-in-image-admission-by-their-creator.md) has the creator do.
- **App release pipeline** owns the golden-path delivery chart, including the
  records Application (`service-records.yaml`) and the ApplicationSet. #1554
  changes that ApplicationSet to deliver into the suborg.
- **Host and node** owns the node's capacity budget that the suborg quotas
  must fit, and its sizing judge (`config/app-sizing*`, `config/quantity*`,
  `config/capacity-fit*`, [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md), `proposed`). This domain owns the quota
  field and the cross-file rule that calls the judge.
- **Operator portal and GitOps** runs Argo CD, whose AppProjects this domain
  composes per suborg, and Backstage, where grants would show.
- **Admission policy** owns the Gatekeeper engine and the constraints that
  cover every namespace ([Gatekeeper policy families ship in audit mode, tested with gator](../policy/decisions/0017-gatekeeper-policy-families-audit-first.md)). Each domain owns its own constraints; this
  domain has none yet.
- **Data protection and recovery** owns backups and restores of retained
  data. This domain only refuses to remove a suborg that still holds any.
- **A suborg is a safe sandbox** proves two suborgs isolated in network,
  secrets and images, and the clean teardown, on vps (#1559, #1603). It files
  requests against this domain.

## Invariants

- **One owner per tenant namespace.** The platform APIs alone create a tenant
  namespace and its labels, quota and policies. No second operator, Argo CD or
  service creates them
  ([Platform principles](../../principles/platform/README.md), One owner per resource;
  [Isolate tenants by namespace in one shared cluster](decisions/0037-tenant-isolation-by-namespace.md#decision)).
- **Default deny between tenants.** Once `suborg-network-policy` is on, a
  tenant namespace admits no traffic from another unless a grant opens it, and
  revoking the grant closes it again. Until then v1 has one tenant, and
  #1559's negative test comes before the flag turns on
  ([Isolate tenants by namespace in one shared cluster](decisions/0037-tenant-isolation-by-namespace.md#decision),
  [Share services by owner grant](decisions/0039-service-sharing-by-owner-grant.md#consequences)).
- **Every exception is a recorded grant by the owner.** A grant names the
  grantee service and is written by the owning service. A parent cannot force
  one, and no tenant grants into another tenant
  ([Share services by owner grant](decisions/0039-service-sharing-by-owner-grant.md#decision)).
- **No tenant reaches cluster scope.** Tenant objects stay namespaced, and
  only platform operators hold the cluster-scoped rights the APIs need
  ([Isolate tenants by namespace in one shared cluster](decisions/0037-tenant-isolation-by-namespace.md#consequences);
  [Scope the Organization and Service platform APIs to the cluster](decisions/0115-scope-the-organization-and-service-platform-apis-to-the-cluster.md#consequences)).
- **Two labels, never a path.** A namespace carries the tenant and
  organization identifiers, each a DNS label of at most 63 characters, and
  ancestry is resolved from the model
  ([Cap organization depth at four and label namespaces by tenant and organization](decisions/0038-organization-hierarchy-depth-and-labels.md#decision)).
- **No second tenant before the negative test.** A test that proves one tenant
  can neither reach nor list another's workloads passes before a second tenant
  is admitted
  ([Isolate tenants by namespace in one shared cluster](decisions/0037-tenant-isolation-by-namespace.md#consequences)).
- **Data outlives its workloads.** Removing a service or a tenant never removes
  retained data; that takes the explicit command and its second opt-in
  ([Separate claims from workloads and retain data by default](../../decisions/0003-separate-claims-and-retain-data.md#decision);
  [AGENTS.md](../../principles/safety/README.md), Destruction requires consent, data
  destruction requires more).
- **Records are validated before any apply.** `kore validate` refuses a bad
  record, a grant to no service or a quota that does not fit, before anything
  touches a cluster
  ([Safety principles](../../principles/safety/README.md), Validate before touching a
  cluster).
- **Desired state is in git.** Organization and Service records live in the
  repository and are applied from it
  ([Platform principles](../../principles/platform/README.md), Each app requests its desired state from its own
  repository).
- **Applications use open standards.** A tenant namespace, its quota and its
  grants say nothing about k3d or a cloud
  ([Platform principles](../../principles/platform/README.md), Applications use
  open standards).
- **Dark until proven.** The tenancy layout and each guardrail ship behind
  flags off in every overlay, and each turns on only through
  `harness flag activate` after a recorded live-run outcome
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them. The
context map gives this domain no code line, so they start from the files whose
headers cite this domain's ADRs.

- `infra/charts/platform-apis/`: the chart, its schema, both XRDs, both
  compositions and the RBAC that lets Crossplane manage what they compose.
  `suborg-listener-set-rbac.yaml` is Name serving's.
- `infra/services/`: the legacy Service registrations, which the Service XRD
  accepts until [An app is a service with a two-file record in Kore and its source in its own repository](../../decisions/0166-an-app-is-a-service-with-a-two-file-record-in-kore-and-its-source-in-its-own-repository.md)'s contract step drops them.
- `tools/kore/src/config/`: the suborg records and their checks
  (`organization-records*`, `suborg-names*`), the cross-file rules
  (`cross-file-*`), the suborg project's arguments (`suborg-delivery-args*`),
  the registrations reader (`service-registrations*`) and the suborg network
  arguments' spec. The same code domain holds many domains' modules, so the
  ownership check already reports it as a straddle.
- `tools/kore/src/platform/`: the suborg project's Helm step
  (`suborg-delivery*`) and the chart's fixtures.
- The integration specs for each of these, the shared suborg render helper
  (`suborg-render-support.ts`), and
  `tools/*/integration/contracts/suborgs/**`, the contract tests this domain
  writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed: `suborg-listener-set-rbac.yaml` and its spec (Name serving's);
  the suborg secret store's specs (Secrets'); the `suborg-image-policy` specs
  and fixture (Images'); `platform/readiness-organization*` (the catalog
  engine's, [#2573](https://github.com/corekraft/kore/issues/2573));
  `config/app-sizing*`, `config/quantity*` and
  `config/capacity-fit*` ([One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md)'s sizing judge); the records Application
  in the golden-path delivery chart (App release pipeline's);
  `infra/environments/*/services/**`, the app records of [An app is a service with a two-file record in Kore and its source in its own repository](../../decisions/0166-an-app-is-a-service-with-a-two-file-record-in-kore-and-its-source-in-its-own-repository.md), which binds
  several domains; and `infra/catalog/flags.yaml`.

## Capability requests

Suborg tenancy asks:

- **Secrets:** the per-suborg store ([Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](../secrets/decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md), built in #1555).
- **Name serving:** the suborg ListenerSet's template and RBAC (#1634).
- **Images:** admission of application images in suborg namespaces ([Namespaces delivered from git are enrolled in image admission by their creator](../images/decisions/0181-namespaces-delivered-from-git-are-enrolled-in-image-admission-by-their-creator.md)).
- **Mesh and network security:** declared egress, if its ADR picks the mesh
  (#1583).

Filed while drafting this charter:

- #2595 (`shape:decision`): accepted [A suborg is the namespace, quota and trust boundary of its services](decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md) (2026-11-30), so the six
  suborg layout capabilities are decided.

Requests filed against this domain come from Name serving (#1634, the
`sandbox` field of #1673) and A suborg is a safe sandbox.

## Open questions

- **Do the paused `tenant-network-isolation` tickets close?** #1240, #1241,
  #1246, #1247 and #1248 planned isolation per service namespace, behind
  their own flag. `suborg-network-policy` (#1552) has since built the
  NetworkPolicy part per suborg, and #1559 proves it. Closing them would drop
  filed items, so it is listed on #2306, not decided here.
- **Who owns `service-registrations*`?** It reads the Service registrations
  this domain's XRD accepts ([Scope the Organization and Service platform APIs to the cluster](decisions/0115-scope-the-organization-and-service-platform-apis-to-the-cluster.md)). It also feeds Signals and alerts'
  service dashboards ([Give the platform organization default dashboards, notify-only alerts and default retention](../signals-alerts/decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md)) and follows [An app is a service with a two-file record in Kore and its source in its own repository](../../decisions/0166-an-app-is-a-service-with-a-two-file-record-in-kore-and-its-source-in-its-own-repository.md)'s record move. This
  charter claims it. Signals and alerts or App release pipeline may claim it
  instead; the lanes settle it, and it asks no owner decision.
- **Who owns the sizing judge?** `config/app-sizing*` and `config/quantity*`
  cite [A suborg is the namespace, quota and trust boundary of its services](decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md) beside [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md), and this charter leaves them to the domain
  that owns [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md)'s budget, Host and node. The two lanes settle it, and it
  asks no owner decision.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[Isolate tenants by namespace in one shared cluster](decisions/0037-tenant-isolation-by-namespace.md),
[Cap organization depth at four and label namespaces by tenant and organization](decisions/0038-organization-hierarchy-depth-and-labels.md),
[Share services by owner grant](decisions/0039-service-sharing-by-owner-grant.md) and
[Scope the Organization and Service platform APIs to the cluster](decisions/0115-scope-the-organization-and-service-platform-apis-to-the-cluster.md)
(`accepted`), and
[A suborg is the namespace, quota and trust boundary of its services](decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md)
(`accepted`). They move into `decisions/` here with #2434.
