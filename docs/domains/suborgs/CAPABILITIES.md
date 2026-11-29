---
status: active
summary: The capabilities Suborg tenancy offers, each with its status written by harness capability status from its evidence; the Organization and Service APIs, tenant and organization labels, tenant namespace guardrails, default deny between tenant namespaces and owner grants are decided, and the suborg layout waits on #2595's decision on ADR 0165.
last-verified: 2026-11-29
capabilities:
  [
    {
      id: organization-service-apis,
      title: "Cluster-scoped Organization and Service platform APIs, one composition per environment, own tenant namespaces with no second tenancy operator",
      status: decided,
      flag: platform-organization-service-apis,
      products: [suborgs, app-release, suborg-sandbox],
      items: [1108],
      decided-by: [115, 37],
      environments: { local: "idea 0046 outcome, live run 2026-11-19 (#1108)" },
    },
    {
      id: tenant-organization-labels,
      title: "Every composed tenant namespace carries only the tenant and organization labels, and ancestry is read from the Organization resources",
      status: decided,
      flag: platform-organization-service-apis,
      products: [suborgs, suborg-sandbox],
      items: [],
      decided-by: [38],
      environments: { local: "idea 0046 outcome, live run 2026-11-19 (#1108)" },
    },
    {
      id: tenant-namespace-guardrails,
      title: "Each tenant namespace gets a required quota, a limit range, the restricted Pod Security level and the image-admission include label",
      status: decided,
      flag: suborg-tenancy,
      products: [suborgs, suborg-sandbox],
      items: [1550, 1559],
      decided-by: [37],
      environments: {},
    },
    {
      id: tenant-default-deny,
      title: "Ingress from and egress to other tenant namespaces is denied by NetworkPolicy, apart from the gateway, telemetry, probes and DNS",
      status: decided,
      flag: suborg-network-policy,
      products: [suborgs, mesh-security, suborg-sandbox],
      items: [1552, 1559],
      decided-by: [37],
      environments: {},
    },
    {
      id: owner-grants,
      title: "A service's allowFrom grant becomes an AuthorizationPolicy for the grantee's identity and a NetworkPolicy for its namespace, removed with the grant",
      status: decided,
      flag: suborg-network-policy,
      products: [suborgs, mesh-security, golden-path, suborg-sandbox],
      items: [1549, 1552],
      decided-by: [39],
      environments: {},
    },
  ]
---

# Suborg tenancy capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

The five below are decided by accepted ADRs. The suborg layout rests on ADR
0165, which is `proposed`, so it is listed under
[Not yet a capability](#not-yet-a-capability) until #2595 decides it. The
built items (#1549, #1550, #1552) carry no `shape:impl` label, and the status
command counts only `shape:impl` items toward `built`.

## organization-service-apis

`Organization` and `Service` are Crossplane v2 composite resources in the
`platform.kore.dev` group, at `v1alpha1`, with `scope: Cluster`, because their
compositions create cluster-scoped `Namespace` objects. The `platform-apis`
chart installs both XRDs and one composition per environment. These APIs own
tenant namespaces, RBAC and quotas; no Capsule or other tenancy operator is
installed. Creating either object needs cluster-scoped rights, so tenants reach
them through delivery, never directly.

- **Decided by**
  [ADR 0115](../../decisions/0115-scope-the-organization-and-service-platform-apis-to-the-cluster.md#decision)
  and
  [ADR 0037](../../decisions/0037-tenant-isolation-by-namespace.md#decision)
  (accepted).
- **Flag:** `platform-organization-service-apis`. With it off the chart is not
  installed.
- **Products:** Suborg tenancy itself; App release pipeline, whose records
  Application applies the Service objects; A suborg is a safe sandbox.
- **Items:** #1108 (closed: the local live run).
- **Environments:** local, from idea 0046's confirmed outcome: XRDs
  established, a Service Ready and its namespace labelled.

## tenant-organization-labels

Each namespace the APIs compose carries `platform.kore.dev/tenant`, the stable
identifier of the tenant root, and `platform.kore.dev/organization`, that of
the owning organization. Both are DNS-label safe and at most 63 characters.
Nothing parses ancestry from a label: the controller reads it from the
`Organization` resources. Moving an organization relabels only its own
namespaces.

- **Decided by**
  [ADR 0038](../../decisions/0038-organization-hierarchy-depth-and-labels.md#decision)
  (accepted).
- **Flag:** `platform-organization-service-apis`.
- **Products:** Suborg tenancy itself; A suborg is a safe sandbox, whose proof
  selects namespaces by these labels.
- **Items:** none open.
- **Environments:** local, from idea 0046's confirmed outcome, which read the
  labels `organization=platform` and `tenant=platform`.

## tenant-namespace-guardrails

Each tenant namespace is composed with a ResourceQuota (requests for cpu and
memory, storage and pods) and a LimitRange derived from it. The quota has no
default, so the XRD refuses an `Organization` without one. The namespace
also gets `pod-security.kubernetes.io/enforce: restricted` and the
`policy.sigstore.dev/include` label, so image admission covers it. The
Organization composition is the one owner of the namespace and every label
on it.

- **Decided by**
  [ADR 0037](../../decisions/0037-tenant-isolation-by-namespace.md#decision)
  (accepted): each namespace gets quotas and limit ranges, Gatekeeper
  constraints and the restricted Pod Security level. That the namespace is
  per suborg is ADR 0165's (`proposed`).
- **Flag:** `suborg-tenancy` (requires `platform-organization-service-apis`,
  `platform-argocd-delivery` and `platform-portal`). With it off the Service
  composition still creates its `<service>--<environment>` namespaces, with
  only the two labels.
- **Products:** Suborg tenancy itself; A suborg is a safe sandbox, which proves
  a workload over the quota is refused.
- **Items:** #1550 (closed, built it), #1559 (the live proof, Suborg
  sandbox's).
- **Environments:** none activated.

## tenant-default-deny

Two NetworkPolicies in each tenant namespace. Ingress admits only pods of the
same namespace, the shared gateway, platform telemetry, kubelet probes and DNS
on port 53; a grant opens more. Egress reaches the same namespace, DNS, and
open internet addresses outside the pod range, the service range and any
recorded API address. So other tenants, platform namespaces and the Kubernetes
API are denied. The ranges come from the environment, and the chart refuses to
render without the service range.

- **Decided by**
  [ADR 0037](../../decisions/0037-tenant-isolation-by-namespace.md#decision)
  (accepted): traffic between tenants is denied by default. Open internet
  egress as the v1 default is the owner's, recorded in ADR 0165.
- **Flag:** `suborg-network-policy` (requires `suborg-tenancy`).
- **Products:** Suborg tenancy itself; Mesh and network security, whose mesh
  carries the identities the policies sit beside; A suborg is a safe sandbox,
  which proves a pod in one suborg cannot reach another's.
- **Items:** #1552 (closed, built it), #1559.
- **Environments:** none activated.

## owner-grants

A service's spec lists grantees in `allowFrom`, each `<suborg>/<service>`.
For each grantee in another tenant namespace, the Service composition makes an
Istio AuthorizationPolicy in the owner's namespace. The policy admits the
grantee's identity (`cluster.local/ns/<suborg>/sa/<service>`) beside the
owner's own namespace, platform telemetry and the shared gateway. It also
makes a NetworkPolicy that opens the owner's pods to the grantee's namespace
only. A grant inside the same namespace adds nothing. Removing a grant removes
its rules at the next sync. `kore validate` refuses a grant that names no
service of the environment, or names the service itself.

- **Decided by**
  [ADR 0039](../../decisions/0039-service-sharing-by-owner-grant.md#decision)
  (accepted), whose first use is the `allowFrom` list (its Acceptance, 2026-11-20).
- **Flag:** `suborg-network-policy`. The validation of grants runs with
  `kore validate` whatever the flag.
- **Products:** Suborg tenancy itself; Mesh and network security, which
  carries the identity a grant names; the Golden-path app kit, whose services
  declare grants; A suborg is a safe sandbox, which proves no reach without a
  grant.
- **Items:** #1549 (closed, the cross-file grant rules), #1552 (closed, the
  policies).
- **Environments:** none activated.

## Not yet a capability

These capabilities rest on
[ADR 0165](../../decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md),
which is `proposed`. A capability enters the list above only once an accepted
ADR or a closed `shape:decision` item decides it. #2595 asks for that
decision. Once it closes, each entry below is added with its `decided-by`, and
the status command writes its rung.

- **`suborg-records`**: a suborg is an `Organization` one level below the
  tenant root `platform`, written as
  `infra/environments/<env>/organizations/<suborg>.json`. Its name is a DNS
  label of at most 54 characters with no `--`, not a platform namespace, and
  not `kube-*`, `kore-*`, `default`, `internal`, `www` or `reference`. Its
  quota is required. The cross-file rules check that each service names a
  declared suborg, that its requests fit the suborg's quota, and that the
  suborg quotas together fit the environment's capacity. No flag: additive
  record fields and `kore validate` need none. Products: suborgs,
  suborg-sandbox, host-node. Items: #1547, #1549 (closed).
- **`suborg-namespace`**: one namespace per suborg, named exactly like it, and
  the Service composition creates none. Flag `suborg-tenancy`. Products:
  suborgs, suborg-sandbox, app-release. Items: #1550 (closed), #1559.
- **`suborg-delivery-project`**: one Argo CD AppProject per suborg. Its only
  destination is the suborg's namespace, its only source the Kore repository,
  and its cluster resource allow-list is empty. Flag
  `suborg-delivery-project`. Products: suborgs, app-release, portal,
  suborg-sandbox. Items: #1553 (closed), #1559.
- **`suborg-delivery`**: a records Application applies each environment's
  records, and the workload ApplicationSet deploys into the suborg's namespace
  under its project, with no namespace creation. Flag `suborg-tenancy`.
  Products: suborgs, app-release, ship-an-app. Items: #1554.
- **`safe-suborg-removal`**: deleting a record prunes only its workloads. A
  suborg that still holds services or data cannot be removed, by validation
  and by a guard in the cluster. Flag `suborg-tenancy`. Products: suborgs,
  data-protection. Items: #1557.
- **`sandbox-teardown`**: one change removes a suborg with every record of
  its services. Its workloads, quota, namespace, project and store go with it,
  and a read-only check names anything left behind. Flag `suborg-tenancy`.
  Products: suborgs, suborg-sandbox. Items: #1582.
- **`declared-egress`**: an app declares the destinations it may reach, and
  the platform enforces the list; an app that declares none keeps open
  egress. Its own ADR comes first. A new flag. Products: suborgs,
  mesh-security. Items: #1583.

The per-suborg secret store is Secrets' (`suborg-secret-store`), and suborg
image admission is Images' (`suborg-image-policy`).
