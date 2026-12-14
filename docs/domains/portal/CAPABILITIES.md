---
status: active
summary: The capabilities Operator portal and GitOps offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; the operator portal, its read-only Argo CD view, the platform organization's Argo CD and the configuration phase Argo CD syncs are decided by "Deliver platform configuration through the platform Argo CD", "Run a Backstage and an Argo CD for the platform organization's operators" and "Backstage reads the Argo CD view as its own service account, gated by the operators policy", and the "Deliver platform configuration through the platform Argo CD" handover amendment is not yet a capability.
last-verified: 2026-11-30
capabilities:
  [
    {
      id: operator-backstage,
      title: The platform organization's operators read its services and clusters in one Backstage signed in through Keycloak,
      status: proven,
      flag: platform-portal,
      products: [portal, identity, name-serving, data-services],
      items: [2037, 1358],
      decided-by: [111],
      environments: { local: "idea 0075" },
    },
    {
      id: argocd-operator-view,
      title: Operators read each delivered service's Argo CD view in Backstage through a read-only account the operators' policy gates,
      status: proven,
      flag: platform-portal,
      products: [portal, app-release, golden-path, identity],
      items: [],
      decided-by: [180],
      environments: { local: "idea 0075" },
    },
    {
      id: argocd-installed-in-core,
      title: The platform organization's Argo CD is installed in the core phase as a cluster scoped release that only the operators' group may change,
      status: proven,
      flag: platform-argocd-delivery,
      products:
        [portal, catalog-engine, platform-releases, app-release, identity],
      items: [],
      decided-by: [43, 111],
      environments: { local: "idea 0047" },
    },
    {
      id: config-phase-delivered-by-argocd,
      title: Argo CD syncs the configuration phase from git by chart digest and leaves the early phases and the image policy to kore,
      status: proven,
      flag: platform-argocd-delivery,
      products:
        [
          portal,
          platform-releases,
          name-serving,
          names-certificates,
          secrets,
          mesh-security,
          data-services,
          policy,
          data-protection,
          catalog-engine,
        ],
      items: [1110, 1289, 1291, 1295],
      decided-by: [43],
      environments: { local: "idea 0047" },
    },
  ]
---

# Operator portal and GitOps capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## operator-backstage

Backstage is the platform organization's portal. The operators sign in through
the platform's Keycloak, and its Kubernetes plugin reads the clusters as the
operator, so Kubernetes RBAC applies. The chart is
`infra/charts/platform-backstage`, behind `platform-portal`.

- **Decided by**
  [Run a Backstage and an Argo CD for the platform organization's operators](decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md#decision)
  (accepted): "The platform organization gets its own Backstage and Argo CD for
  operators", and "Backstage reads clusters as the user".
- **Flag:** `platform-portal`, declared in `infra/catalog/flags.yaml` and owned
  by this domain (see [Signals and alerts](../signals-alerts/CAPABILITIES.md),
  which reads it). It is on in local and off on vps and in managed-example.
- **Products:** Operator portal and GitOps itself; Identity and access, which
  provides the sign-in (dormant); Name serving, whose shared Gateway carries the
  route; Data services, whose claim holds Backstage's database (dormant).
- **Items:** #2037 (open, `ready-for-agent`): the Backstage proxy crash-loops on
  an OIDC 503 after a Keycloak upgrade, so its wait for the Keycloak rollout is
  not yet built. #1358 (paused, a live proof): prove Backstage and Keycloak by
  name once the portal runs.
- **Environments:** local, on the same flag as
  [idea 0075](../../ideas/0075-a-service-alert-reaches-the-platform-contact-point-live-in-l.md),
  which records the flag already on in local. Off on vps.

## argocd-operator-view

Backstage shows each delivered service's Argo CD Applications and workloads. It
reads them with its own service account, whose ClusterRole gets and lists
Applications and Deployments and nothing else, and the permission policy allows
only members of `platform-operators` to ask.

- **Decided by**
  [Backstage reads the Argo CD view as its own service account, gated by the operators policy](decisions/0180-backstage-reads-the-argo-cd-view-as-its-own-service-account-gated-by-the-operators-policy.md#decision)
  (accepted): "The Kubernetes plugin reads with Backstage's own service account",
  and "Who may ask is decided by Backstage's permission policy". It refines
  [Run a Backstage and an Argo CD for the platform organization's operators](decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md).
- **Flag:** `platform-portal`, the same flag as `operator-backstage`, because the
  view rides the Backstage release.
- **Products:** Operator portal and GitOps itself; App release pipeline, whose
  delivered Applications the view lists (the delivered workloads carry
  `app.kubernetes.io/part-of=<service>`); Golden-path app kit, whose services
  are the entities; Identity and access, which provides the operators' group
  (dormant).
- **Items:** none open. The Backstage OpenFGA backing of the permission policy
  is #1142, an Identity and access item, paused, and is not this capability's.
- **Environments:** local, on the flag as above. Off on vps.

## argocd-installed-in-core

`kore` installs the platform organization's Argo CD in the core phase, as a
cluster-scoped release with its own AppProject. Its catalog entry names the
flag `platform-argocd-delivery`, and only the platform operators' Keycloak group
may change it.

- **Decided by**
  [Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md#decision)
  (accepted): "The platform Argo CD is a core release", and "only the platform
  operators' Keycloak group may change it". Also
  [Run a Backstage and an Argo CD for the platform organization's operators](decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md#decision)
  (accepted): the platform organization gets its own Argo CD.
- **Flag:** `platform-argocd-delivery`, declared in `infra/catalog/flags.yaml`.
  App release pipeline names it for service delivery; which domain owns the flag
  is an open question in the charter. It is on in local and off on vps and in
  managed-example.
- **Products:** Operator portal and GitOps itself; Catalog engine, which orders
  the install and its readiness; Platform releases, whose Helm rollback refusal
  reads Argo CD's ownership (#1541, #2122); App release pipeline, whose
  ApplicationSet runs in this Argo CD; Identity and access, whose operators'
  group may change it (dormant).
- **Items:** none open with a shape label. The live proof that turned the flag on
  in local is #1110, closed.
- **Environments:** local, from the confirmed live run recorded on
  [idea 0047](../../ideas/0047-platform-argocd-delivery-works-live-in-local.md)
  (2026-11-19). Local evidence counts no higher than `built` ([Local proof clears a flag for every non-local environment](../evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)). Off on
  vps and in managed-example.

## config-phase-delivered-by-argocd

Argo CD owns each release in the configuration phase. Its published chart is
synced by digest, and `kore` creates the Application and never runs Helm on the
release. The releases are `opa-authorizer`, `kore-postgresql-api`,
`kore-policy-templates`, `kore-policy-constraints`, `kore-local-tls` and
`kore-platform-config`. The image policy and the early phases stay with `kore`.

- **Decided by**
  [Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md#decision)
  (accepted): "Argo CD owns the configuration phase", "Except the image policy",
  "One owner, declared in the catalog", and "Published charts are immutable".
- **Flag:** `platform-argocd-delivery`, the same flag as `argocd-installed-in-core`.
- **Products:** Operator portal and GitOps itself; Platform releases, whose
  rollback refusal reads which releases Argo CD owns (#1541, #2122); Name
  serving, whose gateway templates ride `kore-platform-config`; Names and
  certificates, whose
  `kore-local-tls` is handed over; Secrets, whose secret store renders in the
  chart; Mesh and network security, whose mesh policy renders in it; Data
  services, whose PostgreSQL API is one of the releases; Admission policy, whose
  two policy releases are; Data protection and recovery, whose backup facts
  render in it; Catalog engine, which orders the releases.
- **Items:** #1110 (the live run, closed), #1289 (`oci://` Applications accepted
  by Argo CD, closed), #1291 (repairing a failed delivery on an existing profile,
  closed) and #1295 (the namespace must exist before an Argo CD-delivered release,
  closed). None carries a shape label, so the status run counts no implementation
  item for it.
- **Environments:** local, from the same live run as `argocd-installed-in-core`,
  [idea 0047](../../ideas/0047-platform-argocd-delivery-works-live-in-local.md).
  Off on vps and in managed-example.

## Not yet a capability

These rest on decisions that are not accepted, so they are not on the list above.
A capability enters this list only once an accepted ADR or a closed decision item
decides it ([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md), Refinements of 2026-11-29).

- **Per-tenant Backstage and Argo CD** ([Run one Backstage and one Argo CD per tenant](decisions/0041-backstage-and-argo-cd-per-tenant.md),
  `proposed`). Its per-tenant clauses are Then.
- **The configuration handover's mechanics**, the amendment to [Deliver platform configuration through the platform Argo CD](decisions/0043-platform-configuration-through-argo-cd.md): digest
  pinned `oci://` Applications, the handover that prunes nothing and the registry
  credential as a repo-creds template. The amendment is written as `proposed`
  until the #1110 live run passes, and #1110 is closed; the acceptance is an open
  question in the charter.
- **Backstage's actions backend** (#1176, paused). It would be a capability
  request, not a capability here.
