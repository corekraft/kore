---
status: active
summary: The capabilities Identity and access offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; the workload principal, the contextual authorizer and the operator sign-in are decided, and OpenFGA and per-tenant Keycloak wait on their decisions.
last-verified: 2026-11-30
capabilities:
  [
    {
      id: workload-principals,
      title: "Each workload runs under its own ServiceAccount, which the mesh names by its SPIFFE principal and native policy checks before OPA decides",
      status: decided,
      flag: none,
      flag-reason: "Istio derives the principal from the ServiceAccount a workload runs under, and the platform has no feature flag for that derivation (“Derive identity from ServiceAccounts and layer authorization”); the per-service ServiceAccount that the golden-path kit renders is behind its own flag and is not this capability",
      products: [identity],
      items: [],
      decided-by: [7, 14],
      environments: {},
    },
    {
      id: contextual-authorizer,
      title: "One platform-operated OPA authorizer decides protected requests on their context, denies a missing decision and loads a tested policy bundle",
      status: decided,
      flag: none,
      flag-reason: "The authorizer is a configuration-phase release with no feature flag in the catalog, and its fail-closed behaviour is proven offline and live (“Evidence for identity and policy enforcement”); the route policies that send traffic to it are rendered by the charts that render those routes",
      products: [identity],
      items: [],
      decided-by: [7, 14, 18, 59, 66],
      environments: {},
    },
    {
      id: operator-sign-in,
      title: "Platform operators sign in to the platform's tools through one Keycloak realm whose groups mirror the organizations",
      status: live,
      flag: platform-portal,
      products: [identity, portal, golden-path],
      items: [],
      decided-by: [113],
      environments: {},
    },
    {
      id: access-field,
      title: "Each component states its access as a reach and a caller, and Kore derives its listeners, identity clients, token checks and scopes from that statement",
      status: decided,
      flag: none,
      flag-reason: "No feature flag for this decision is in the catalog yet, so no release is gated on one; the change that builds it names its flag",
      products: [identity],
      items: [],
      decided-by: [307],
      environments: {},
    },
    {
      id: grants-service,
      title: "The Grants service keeps every grant request, grant and approval policy behind one API, and the record holds only the request and the policy",
      status: decided,
      flag: none,
      flag-reason: "No feature flag for this decision is in the catalog yet, so no release is gated on one; the change that builds it names its flag",
      products: [identity],
      items: [],
      decided-by: [308],
      environments: {},
    },
    {
      id: workload-and-agent-tokens,
      title: "Workloads and agents prove who they are with their platform identity and get short-lived tokens with no stored secret",
      status: decided,
      flag: none,
      flag-reason: "No feature flag for this decision is in the catalog yet, so no release is gated on one; the change that builds it names its flag",
      products: [identity],
      items: [],
      decided-by: [309, 310],
      environments: {},
    },
  ]
---

# Identity and access capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## workload-principals

Each workload runs under a dedicated ServiceAccount. Istio turns that account
into a SPIFFE principal, `spiffe://<trust-domain>/ns/<namespace>/sa/<service-account>`,
and enforces mutual TLS. Native Istio ALLOW and DENY policies check the calling
workload's principal before the OPA check runs, with default deny
([Derive identity from ServiceAccounts and layer authorization](decisions/0007-workload-identity-and-layered-authorization.md#decision),
[Enforce workload identity natively before OPA](decisions/0014-native-identity-before-opa.md#decision)).

- **Decided by**
  [Derive identity from ServiceAccounts and layer authorization](decisions/0007-workload-identity-and-layered-authorization.md#decision)
  (accepted): "Derive identity from ServiceAccounts and layer authorization";
  [Enforce workload identity natively before OPA](decisions/0014-native-identity-before-opa.md#decision)
  (accepted): "Enforce workload identity natively before OPA".
- **Flag:** none. Istio derives the principal from the ServiceAccount, and the
  platform has no flag for that derivation. The per-service ServiceAccount that
  the golden-path kit renders is behind `golden-path-service-identity`, which is
  not this capability.
- **Products:** Identity and access.
- **Items:** none.
- **Environments:** none recorded.

## contextual-authorizer

The `opa-authorizer` is a platform-operated OPA-Envoy service in `opa-system`,
not an injected sidecar. It decides on request context through an Istio CUSTOM
policy and reads the authenticated principal from the `x-forwarded-client-cert`
header. It loads the tested bundle that its chart carries, and a missing
decision denies
([Derive identity from ServiceAccounts and layer authorization](decisions/0007-workload-identity-and-layered-authorization.md#decision),
[Enforce workload identity natively before OPA](decisions/0014-native-identity-before-opa.md#decision),
[Deploy the tested OPA bundle from the chart](decisions/0018-opa-bundle-chart-single-source.md#decision),
[Evidence for identity and policy enforcement](../policy/decisions/0059-identity-policy-evidence.md#decision),
[Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](decisions/0066-opa-receives-peer-identity-via-xfcc.md#decision)).

- **Decided by**
  [Derive identity from ServiceAccounts and layer authorization](decisions/0007-workload-identity-and-layered-authorization.md#decision)
  (accepted): the layered decision, with the OPA-Envoy service and fail closed;
  [Enforce workload identity natively before OPA](decisions/0014-native-identity-before-opa.md#decision)
  (accepted): OPA decides only on request context;
  [Deploy the tested OPA bundle from the chart](decisions/0018-opa-bundle-chart-single-source.md#decision)
  (accepted): the chart carries the tested bundle;
  [Evidence for identity and policy enforcement](../policy/decisions/0059-identity-policy-evidence.md#decision)
  (accepted): the OPA bundle failure and staleness semantics, which are this
  domain's part of that ADR;
  [Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](decisions/0066-opa-receives-peer-identity-via-xfcc.md#decision)
  (accepted): the authenticated principal reaches OPA through XFCC.
- **Flag:** none. The `opa-authorizer` release is in the configuration phase
  with no feature flag in the catalog, and its fail-closed behaviour is proven
  offline and live
  ([Evidence for identity and policy enforcement](../policy/decisions/0059-identity-policy-evidence.md#decision)).
- **Products:** Identity and access.
- **Items:** none.
- **Environments:** none recorded.

## operator-sign-in

The platform organization's operators sign in through its own Keycloak, in one
realm, `platform`. Each sub-organization is a nested realm group, and tokens
carry the user's groups. The Organization API and a Crossplane Keycloak provider
own the realm's organizations and groups, and Backstage, Argo CD and Grafana
trust only this one issuer
([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md#decision)).

- **Decided by**
  [Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md#decision)
  (accepted): "Run a Keycloak for the platform organization's operators", with
  its refinements of 2026-11-20, 2026-11-22 and 2026-11-23.
- **Flag:** `platform-portal`. The `keycloak-operator`, `keycloak-provider` and
  `kore-platform-keycloak` releases are catalogued behind it
  (`infra/catalog/components.yaml`), and the same flag guards
  [operator-backstage](../portal/CAPABILITIES.md) in Operator portal and GitOps.
- **Products:** Identity and access; Operator portal and GitOps, which files its
  sign-in request against this domain
  ([Backstage reads the Argo CD view as its own service account, gated by the operators policy](../portal/decisions/0180-backstage-reads-the-argo-cd-view-as-its-own-service-account-gated-by-the-operators-policy.md));
  Golden-path app kit, whose signed-in BFF files its request here (#1841).
- **Items:** none. The live proof [Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md) names, issue 1111, is closed.
- **Environments:** none recorded for this capability. The flag's own local
  activation is the one Operator portal and GitOps records.

## Not yet a capability

Each one takes its record once an accepted ADR or a closed decision item decides
it ([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29).

- **Relationship-based authorization for Backstage and the organization tree
  (OpenFGA, #1138 to #1143, paused).** #1138 writes the ADR that would decide
  it; #1139 pins and tests OpenFGA in CI; #1140 derives the tuples from the
  Organization resources; #1141 adds the service behind a flag, off; #1142 backs
  the Backstage permission policy with it; #1143 proves an organization admin
  sees only their own tree, live, once. No accepted ADR decides it, so none is
  listed as a capability.
- **Per-tenant Keycloak and tenants' brokered logins**
  ([Give each tenant its own Keycloak with groups mirroring organizations](decisions/0040-keycloak-human-identity.md), `proposed`): each tenant root would get its own Keycloak, realm and
  issuer. [Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md) keeps those clauses in the Then horizon. It takes its record
  when [Give each tenant its own Keycloak with groups mirroring organizations](decisions/0040-keycloak-human-identity.md) is accepted.
