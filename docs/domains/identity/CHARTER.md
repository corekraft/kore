---
status: active
summary: Identity and access gives each workload a dedicated ServiceAccount that the mesh names by its SPIFFE principal, decides requests on their context in one fail-closed OPA authorizer with a tested policy bundle, and runs the platform Keycloak that operators sign in to. It also decides who may call a component, through the grants, the token checks and the identity of each workload and agent. OpenFGA stays paused until the owner ranks it.
last-verified: 2026-11-30
owns:
  [
    "apps/credential-provider/**",
    "apps/grants/**",
    "docs/domains/identity/**",
    "infra/charts/grants/**",
    "infra/charts/keycloak-operator/**",
    "infra/charts/keycloak-provider/**",
    "infra/charts/platform-keycloak/**",
    "infra/charts/opa-authorizer/**",
    "infra/policies/opa/**",
    "tools/kore/src/config/identity*",
    "tools/kore/src/config/undercurrent-access.spec.ts",
    "tools/kore/src/config/opa-authorizer*",
    "tools/kore/src/platform/identity*",
    "tools/kore/src/platform/keycloak-*",
    "tools/kore/src/platform/authorizer*",
    "tools/kore/src/platform/opa-decision-path*",
    "tools/kore/integration/config/keycloak-realm-provider.spec.ts",
    "tools/kore/integration/config/platform-keycloak-chart.spec.ts",
    "tools/kore/integration/config/platform-keycloak-gateway.spec.ts",
    "tools/kore/integration/config/opa-*",
    "tools/*/integration/contracts/identity/**",
  ]
---

# Identity and access

Identity and access decides who a request comes from and what it may do. A
workload runs under its own ServiceAccount, which the mesh names by a SPIFFE
principal, and native policy checks that principal before the platform's one
OPA authorizer decides on the request's context. People sign in to the
platform's tools through the platform's Keycloak, which is one realm, and that
realm's organizations and groups have a single owner.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

The Access and Grants work has a lane under the
[Access and Grants Plan](../../../infra/plans/26-access-and-grants.md). Identity
owns the Grants service, the token checks and the identity of each workload and
agent in that plan. OpenFGA, with its six open items, stays paused until the
owner ranks it.

## What it offers

Each line below is decided by an accepted ADR and names its capability id in
[CAPABILITIES.md](CAPABILITIES.md).

- **Each workload is identified by its own ServiceAccount**
  (`workload-principals`). Every workload uses a dedicated ServiceAccount.
  Istio turns it into the SPIFFE principal
  `spiffe://<trust-domain>/ns/<namespace>/sa/<service-account>` and enforces
  mutual TLS, and native Istio ALLOW and DENY policies decide the common rules,
  with default deny and an explicit allow
  ([Derive identity from ServiceAccounts and layer authorization](decisions/0007-workload-identity-and-layered-authorization.md#decision)).
  The native ALLOW checks the calling workload's principal before the OPA check
  runs, and direct Pod-IP access that bypasses the waypoint is rejected
  ([Enforce workload identity natively before OPA](decisions/0014-native-identity-before-opa.md#decision)).
  The rule that names a route's caller is rendered by the chart that renders
  the route; this domain owns the principal's form
  (`tools/kore/src/config/identity.ts`).
- **One contextual authorizer for request-level decisions**
  (`contextual-authorizer`). A platform-operated OPA-Envoy service, the
  `opa-authorizer` in `opa-system`, decides on request context through an
  Istio CUSTOM policy, and it does so with no sidecar
  ([Derive identity from ServiceAccounts and layer authorization](decisions/0007-workload-identity-and-layered-authorization.md#decision)).
  It decides only on request context: a caller-supplied `x-kore-role` header
  grants nothing ([Enforce workload identity natively before OPA](decisions/0014-native-identity-before-opa.md#decision)).
  The Rego it runs is a tested bundle that its chart carries, copied byte for
  byte and loaded with `opa --bundle`
  ([Deploy the tested OPA bundle from the chart](decisions/0018-opa-bundle-chart-single-source.md#decision)).
  A request with no authenticated principal is denied, so a missing
  `x-forwarded-client-cert` annotation fails closed
  ([Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](decisions/0066-opa-receives-peer-identity-via-xfcc.md#decision)).
- **Operators sign in through the platform's own Keycloak**
  (`operator-sign-in`). The platform organization runs a Keycloak for its
  operators, with one realm, `platform`. Each sub-organization is a nested
  group in that realm, and tokens carry the user's groups
  ([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md#decision)).
  The Organization API and a Crossplane Keycloak provider own the realm's
  organizations and groups, so membership has one owner. Backstage, Argo CD
  and Grafana sign users in through OIDC against this one issuer and scope
  access by the groups claim
  ([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md#decision)).

- **Each component states its access as a reach and a caller**
  (`access-field`). A component states whether it is reached internally or
  publicly, and which caller may reach it: a user, a system, an agent or none.
  Kore derives the listeners, identity clients, token checks and scopes from that
  statement
  ([Each component states its access as a reach and a caller](../../decisions/0307-each-component-states-its-access-as-a-reach-and-a-caller.md#decision)).
- **The Grants service keeps grant requests, grants and approval policies behind
  one API** (`grants-service`). A caller states its grant request in its own
  record, and a provider states its approval policy in its own record. Each grant
  decision lives in the Grants service, not in git
  ([Grant decisions live in the Grants service and the record holds only the request and the policy](decisions/0308-grant-decisions-live-in-the-grants-service-and-the-record-holds-only-the-request-and-the-policy.md#decision)).
- **Workloads and agents prove who they are with short-lived tokens**
  (`workload-and-agent-tokens`). A workload named by a SPIFFE ID exchanges its
  platform identity for a short-lived access token, with no stored client secret.
  Each agent role has its own identity, and an agent acts for a person only by
  token exchange with one recorded exception, [Lanes gives tickets under a consent of the signed-in person](decisions/0437-lanes-gives-tickets-under-a-consent-of-the-signed-in-person.md)
  ([Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](decisions/0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md#decision);
  [Agents have their own identity for each role and act for a person only by token exchange](decisions/0310-agents-have-their-own-identity-for-each-role-and-act-for-a-person-only-by-token-exchange.md#decision)).

### Not yet a capability

Each one takes its record once an accepted ADR or a closed decision item decides
it ([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29).

- **Relationship-based authorization for Backstage and the organization tree
  (OpenFGA, #1138 to #1143).** Backstage's permission policy and an
  organization admin's view of their own tree, decided from tuples derived from
  the Organization resources. #1138 writes the ADR that would decide it, and
  #1139 to #1143 build and prove it, all paused under `horizon:then`. No
  accepted ADR decides it yet, so it is not a capability. It takes its record
  when #1138 is decided.
- **Per-tenant Keycloak and tenants' brokered logins**
  ([Give each tenant its own Keycloak with groups mirroring organizations](decisions/0040-keycloak-human-identity.md), `proposed`). Each
  tenant root would get its own realm, its own issuer and its own brokered
  identity providers. [Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md) keeps those clauses in the Then horizon, and [Give each tenant its own Keycloak with groups mirroring organizations](decisions/0040-keycloak-human-identity.md)
  is not accepted, so none of it is a capability. It takes its record when
  [Give each tenant its own Keycloak with groups mirroring organizations](decisions/0040-keycloak-human-identity.md) is accepted.

## What it does not offer

Each line below is "not today". Each one restates an accepted rule and cites
it, or it would come as a filed capability request.

- **Editing a realm's organizations or groups in the Keycloak console.** Not
  offered: the Organization API and the Keycloak provider own them, so membership
  has one owner ([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md#decision);
  [AGENTS.md](../../principles/platform/README.md), One owner per resource).
- **Trust in any identity issuer but the platform's.** Not offered: the
  platform's tools trust only this one issuer
  ([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md#decision)).
- **Access granted by a caller's own header, or to a request with no
  principal.** Not offered: a caller-supplied `x-kore-role` header grants nothing
  ([Enforce workload identity natively before OPA](decisions/0014-native-identity-before-opa.md#decision)), and a
  request with no authenticated principal is denied
  ([Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](decisions/0066-opa-receives-peer-identity-via-xfcc.md#decision)).
- **OPA issuing identities, or running as an injected sidecar.** Not offered:
  OPA is not an identity issuer, and the authorizer is a platform-operated
  service, not a sidecar
  ([Derive identity from ServiceAccounts and layer authorization](decisions/0007-workload-identity-and-layered-authorization.md#decision)).
- **Serving the policy bundle over HTTP or OCI.** Not offered today: no bundle
  server is deployed, and a served, signed bundle is a later option once release
  automation exists. It would come as a filed capability request
  ([Deploy the tested OPA bundle from the chart](decisions/0018-opa-bundle-chart-single-source.md#decision)).
- **Realm deletion as a side effect of removing the Keycloak chart.** Not
  offered: the realm's management policies leave out Delete, so uninstalling the
  chart deletes the Organization but keeps the realm and its users
  ([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md),
  Refinement 2026-11-20).

## Next to other domains

- **Mesh and network security** owns the mutual TLS, the SPIFFE identity on the
  wire, STRICT peer authentication, the `kore-system` default deny in
  `mesh-policy.yaml`, and the istiod values that name the authorizer as an
  extension provider. This domain owns the policies that decide by principal and
  the authorizer ([Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](decisions/0066-opa-receives-peer-identity-via-xfcc.md#decision);
  [mesh charter](../mesh-security/CHARTER.md)). The peer identity this domain
  consumes is Mesh's, and [Mesh's glossary](../mesh-security/GLOSSARY.md) defines
  it. The map's row for this domain files its request against Mesh; the request
  is already met by `ambient-mesh-mtls`, which Mesh offers, so none is open.
- **Operator portal and GitOps** owns Backstage and Argo CD, which show the
  operators what they may see. They read operator sign-in from this domain
  ([Backstage reads the Argo CD view as its own service account, gated by the operators policy](../portal/decisions/0180-backstage-reads-the-argo-cd-view-as-its-own-service-account-gated-by-the-operators-policy.md);
  the map's row `portal | identity`). Portal also owns `kore-platform-config`,
  including the wildcard certificate template that renders Keycloak's
  certificate. Identity provides the sign-in and the realm; Portal decides what
  operators may do with them.
- **Golden-path app kit** uses this domain's sign-in in its signed-in BFF (its
  row files #1841 against this domain). The golden-path sign-in checks
  (`golden-path-signin*`, `signin-program*`, `signin-token-*`) stay with the kit
  (see [Open questions](#open-questions) for `signin-check*`).
- **Suborg tenancy** owns the Organization composition that the platform
  organization's realm step sits in. Its charter names this domain for the realm
  step ([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md#decision))
  and for the workload identity a grant names
  ([Derive identity from ServiceAccounts and layer authorization](decisions/0007-workload-identity-and-layered-authorization.md#decision)).
- **Data services** owns the PostgreSQL platform API that claims the Keycloak
  database ([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md#decision));
  this domain's `database.yaml` template is a claim against it.
- **Name serving** owns the Gateway the Keycloak route attaches to and its
  listeners. **Names and certificates** owns the platform name Keycloak is served
  by.
- **Admission policy** owns the Gatekeeper constraints and their suites. The OPA
  bundle and its authorizer are this domain's; the workload-identity constraint
  family is an open question below. [Evidence for identity and policy enforcement](../policy/decisions/0059-identity-policy-evidence.md), which the map gives to Admission
  policy, records that a missing decision denies and how the bundle's staleness
  is handled; its OPA bundle part is this domain's, by the
  [policy charter](../policy/CHARTER.md#next-to-other-domains).
- **Catalog engine** owns the release order and the readiness engine. The
  `keycloak-operator`, `keycloak-provider` and `kore-platform-keycloak` releases
  are catalogued behind `platform-portal`, and the `opa-authorizer` release has no
  flag. This domain's charts declare what those releases need, and the engine
  reads it.
- **Images** owns the digests these charts run, by signed digest, never by tag
  ([Platform principles](../../principles/platform/README.md), Deploy often from one trusted release).
- **Access and Grants requests to four domains.** Identity files requests to
  [Suborg tenancy](../suborgs/CHARTER.md), [Name serving](../name-serving/CHARTER.md),
  [Mesh and network security](../mesh-security/CHARTER.md) and the
  [Golden-path app kit](../golden-path/CHARTER.md), and Identity writes the
  contract test for each request. Suborg tenancy gets the record field and its
  rules. Name serving gets the reach and the token check at the ingress Gateways.
  Mesh and network security gets the token check at the waypoint. The Golden-path
  app kit gets the projected ServiceAccount token.

## Invariants

- **A workload's principal is its ServiceAccount.** Each workload runs under a
  dedicated ServiceAccount, and Istio derives its SPIFFE principal from it
  ([Derive identity from ServiceAccounts and layer authorization](decisions/0007-workload-identity-and-layered-authorization.md#decision)).
- **Native policy checks the caller before OPA decides.** The native ALLOW
  checks the principal, and direct Pod-IP access that bypasses the waypoint is
  rejected ([Enforce workload identity natively before OPA](decisions/0014-native-identity-before-opa.md#decision)).
- **OPA decides on request context only.** A caller-supplied `x-kore-role` header
  grants nothing ([Enforce workload identity natively before OPA](decisions/0014-native-identity-before-opa.md#decision)).
- **OPA is not an identity issuer and runs without sidecars**
  ([Derive identity from ServiceAccounts and layer authorization](decisions/0007-workload-identity-and-layered-authorization.md#decision)).
- **A request with no authenticated principal is denied.** A missing annotation
  fails closed ([Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](decisions/0066-opa-receives-peer-identity-via-xfcc.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Fail closed).
- **An invalid bundle never serves.** An invalid bundle, or one outside its
  manifest roots, fails to load, so the authorizer never becomes ready and the
  provider stays `failOpen: false`
  ([Deploy the tested OPA bundle from the chart](decisions/0018-opa-bundle-chart-single-source.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Fail closed).
- **The chart's bundle is the tested bundle.** A spec compares the chart's copy
  with `infra/policies/opa/bundles/v1` byte for byte and fails on drift; a changed
  bundle rolls the pods ([Deploy the tested OPA bundle from the chart](decisions/0018-opa-bundle-chart-single-source.md#decision)).
- **Decision logs erase credentials.** The masking policy erases credential
  headers and bodies before any log is exported
  ([Deploy the tested OPA bundle from the chart](decisions/0018-opa-bundle-chart-single-source.md#decision)).
- **The authorizer and the Keycloak charts are pinned.** Bundles, charts and
  providers use exact versions ([Platform principles](../../principles/platform/README.md), Pin
  everything).
- **Only the Organization API writes realm membership.** Each sub-organization is
  one realm group, and tokens carry the user's groups
  ([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md#decision);
  [AGENTS.md](../../principles/platform/README.md), One owner per resource).
- **The platform's tools trust one issuer and scope access by groups.** Backstage,
  Argo CD and Grafana sign users in against the platform realm, and access is
  scoped by the groups claim ([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md#decision)).
- **The Keycloak release is ready only when its platform Organization reads
  Ready.** A missing or failing realm ends the wait with the reason named
  ([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md),
  Refinement 2026-11-20).
- **The Backstage client's secret never touches git.** The client reads its
  secret by reference from a Secret that kore streams
  ([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md),
  Refinement 2026-11-22; [AGENTS.md](../../principles/platform/README.md), Secrets live only in the secrets store).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them. Most
start from the context map's Code line for this domain. Some go beyond that
line: the `config/identity*` glob is wider than the map's `identity.ts`, and the
`config/opa-authorizer*` glob, the four `tools/kore/integration/config/` specs and
the `tools/*/integration/contracts/identity/**` folder are not in the map's Code
line at all. Each is listed below with its reason.

- `docs/domains/identity/**`: this charter, its capabilities, its glossary and,
  once they move, its decisions (#2440).
- The three Keycloak charts: `infra/charts/keycloak-operator/**` (the operator and
  its CRDs), `infra/charts/keycloak-provider/**` (the Crossplane Keycloak
  provider) and `infra/charts/platform-keycloak/**` (the platform realm, its
  `platform` Organization claim, its database claim and its route).
- The authorizer: `infra/charts/opa-authorizer/**` (the chart and its bundle copy)
  and `infra/policies/opa/**` (the bundle, its manifest and its specs).
- The Go and TypeScript modules the map names: `tools/kore/src/config/identity*`
  and `tools/kore/src/config/opa-authorizer*` (the chart's spec);
  `tools/kore/src/platform/identity*`, `keycloak-*`, `authorizer*` and
  `opa-decision-path*`.
- The integration specs that test the charts above, in `tools/kore/integration/config/`:
  `keycloak-realm-provider.spec.ts`, `platform-keycloak-chart.spec.ts`,
  `platform-keycloak-gateway.spec.ts` and the `opa-*` specs.
- `tools/*/integration/contracts/identity/**`: the contract tests this domain
  writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed:
  - `infra/environments/common/values/keycloak-operator.yaml`,
    `infra/environments/common/values/keycloak-provider.yaml`,
    `infra/environments/vps/values/mirror/keycloak-operator.yaml`,
    `infra/environments/vps/values/mirror/keycloak-provider.yaml`,
    `infra/environments/vps/values/mirror/opa-authorizer.yaml`, and the same three
    files under `infra/environments/managed-example/values/mirror/`: the map's
    Code line does not name environment values, so they are an open question below.
  - `infra/charts/platform-config/templates/mesh-policy.yaml` and
    `infra/environments/common/values/istiod.yaml`: Mesh and network security's.
  - The rest of `infra/charts/platform-config/**`, which Operator portal's charter
    owns in part, and `infra/charts/platform-apis/**` with the route policies the
    service composition renders: Operator portal, Suborg tenancy and App release.
  - `infra/policies/gatekeeper/**`, including any workload-identity constraint:
    Admission policy's; see Open questions.
  - `tools/kore/src/platform/golden-path-signin*` and the other `signin-*` modules
    except `signin-check*`, and `tools/kore/src/testing/signin-program*` and
    `signin-token-*`: the golden-path kit's. `signin-check*` is an open question.
  - `tools/kore/src/platform/readiness*`, `tools/kore/src/config/platform-keycloak-wait*`
    and `keycloak-operator-probe*`: the catalog engine's readiness and wait modules;
    see Open questions.
  - `docs/decisions/**`: the platform's, until the ADRs move (#2440).

## Capability requests

Identity files these requests: [Capability request: the Undercurrent record on vps states public-user](https://github.com/corekraft/kore/issues/6912); [Capability request: the record rules check access behind service-access-field](https://github.com/corekraft/kore/issues/6908); [Capability request: the record rules check scopes and grants behind service-token-checks](https://github.com/corekraft/kore/issues/6921); [Capability request: the Service record takes scopes and grants behind service-token-checks](https://github.com/corekraft/kore/issues/6918); [Capability request: a route states the scopes that a token needs behind service-token-checks](https://github.com/corekraft/kore/issues/6926); [Capability request: the Service record takes access on frontend and bff behind service-access-field](https://github.com/corekraft/kore/issues/6907); [Capability request: the workload projects a ServiceAccount token for the token exchange behind service-token-checks](https://github.com/corekraft/kore/issues/6930); [Capability request: a service with the reach public needs the external Gateway behind service-access-field](https://github.com/corekraft/kore/issues/6910); [Capability request: give Admission policy a read-only list of the namespaces that one app owns](https://github.com/corekraft/kore/issues/6756); [Capability request: the Kotlin BFF template uses Flyway, squawk, Hikari settings, Kotest and Kotlin linters](https://github.com/corekraft/kore/issues/3765); [Capability request: rename registration to attachment in the service record reader where the code makes an attachment](https://github.com/corekraft/kore/issues/6983); [Capability request: the catalog ships a KEDA release behind autoscaling-keda for golden-path BFF scaling](https://github.com/corekraft/kore/issues/4966); [Capability request: the external gateway serves the applied revision as one response header, behind applied-revision-header](https://github.com/corekraft/kore/issues/6249); [Capability request: name the live check and the idea record that prove suborg-tenancy in one local run](https://github.com/corekraft/kore/issues/6720); [Capability request (Mesh security): a per-namespace mesh default-deny AuthorizationPolicy for suborg namespaces (from #1246)](https://github.com/corekraft/kore/issues/2944); [Capability request: both ingress Gateways check the issuer, the audience and the expiry of a token behind service-token-checks](https://github.com/corekraft/kore/issues/6925); [Capability request: the static frontend template uses React, TypeScript, TanStack Query and ESLint with SonarJS and De Morgan rules](https://github.com/corekraft/kore/issues/3859); [Capability request: a golden-path service hosts its static frontend outside the cluster, its BFF at api.&lt;service host&gt;](https://github.com/corekraft/kore/issues/2621); [Capability request: the waypoint of a suborg checks the issuer, the audience and the scope of a token behind service-token-checks](https://github.com/corekraft/kore/issues/6928). Each request asks another domain for a capability that this domain needs, and
Identity writes the contract test for each one. OpenFGA, with its six open items,
is this domain's own work.

## Open questions

These go to [#2573](https://github.com/corekraft/kore/issues/2573), the context
map follow-up. None is claimed here, so the ownership check reports each path as
unowned until #2573 places it.

- **Environment values for the identity charts.** The map's Code line names the
  charts, not their environment overlays. `infra/environments/common/values/keycloak-operator.yaml`,
  `keycloak-provider.yaml`, and the `vps` and `managed-example` mirror files
  `keycloak-operator.yaml`, `keycloak-provider.yaml` and `opa-authorizer.yaml` are
  the values of this domain's charts. The Operator portal charter claims its own
  chart's overlays, so the same rule would give these to this domain. #2573 decides.
- **`signin-check*` in `tools/kore/src/testing/`.** The golden-path charter says
  the Backstage sign-in check is Identity's ([Run a Backstage and an Argo CD for the platform organization's operators](../portal/decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md) and [Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md)). The context
  map's Code line puts `signin-*` with the golden-path kit. The two disagree, so
  this charter claims neither side.
- **`readiness-organization*` in `tools/kore/src/platform/`.** The Suborg tenancy
  charter says it is Identity's ([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md)). The map gives `readiness*` to the
  catalog engine. Settled by [#2573](https://github.com/corekraft/kore/issues/2573):
  the catalog engine owns it, not Identity.
- **The workload-identity constraint.** The Admission policy charter names the
  workload-identity rule ([Derive identity from ServiceAccounts and layer authorization](decisions/0007-workload-identity-and-layered-authorization.md)) as this domain's, but the Gatekeeper folder is
  not in this domain's Code line, so this charter claims no constraint. The
  `KoreWorkloadIdentity` family is unowned until #2573 places it.
- **Config and integration modules that wait on or probe Keycloak.** The files
  `tools/kore/src/config/keycloak-operator-probe*`, `platform-keycloak-wait*`,
  `platform-keycloak-host*`, the `tools/kore/integration/config/platform-keycloak-wait*`
  specs and `tools/kore/integration/config/workload-principals.spec.ts` test a
  readiness wait, a probe or the principal rule. The map names none of them for
  this domain. #2573 places them.
- **The homonym "identity".** The map's Terms with two meanings list Identity for
  Mesh and network security (peer identity) and for Data protection (drill-only
  identity). This domain uses the bare word for a person's or workload's
  authenticated identity, which the map does not list. The glossary defines
  **Principal** and does not define the bare word. #2573 decides whether the map
  lists this sense as a third meaning.
- **Homonyms the map does not list.** "Issuer" is Names and certificates' term for
  a cert-manager issuer, and this domain's prose uses "issuer" for an OIDC issuer.
  "Group" is the Factory delivery loop's session group, and this domain's realm group and
  Admission policy's bootstrap group are other senses. None is claimed as listed.
  #2573 decides whether to list them as pairs.
- **The Keycloak database claim.** Data services owns the PostgreSQL platform API
  that claims the Keycloak database
  ([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md#decision)),
  and this domain's `database.yaml` is a claim against it. The map's row for this
  domain files only mesh-security ([Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](decisions/0066-opa-receives-peer-identity-via-xfcc.md)), while golden-path's row lists
  data-services ([Reference app database access and schema migration](../data-services/decisions/0024-reference-app-database-access.md)) for a like use. Data services' section does not name
  the Keycloak claim. #2573 decides whether this domain's row gains a
  data-services request.
- **A label the map does not list.** `product-identity` is on #2440, the ADR
  move, as the other domains' move tickets are on theirs. The map's row lists only
  #1138 to #1143, so #2573 decides whether the row lists the move.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[Derive identity from ServiceAccounts and layer authorization](decisions/0007-workload-identity-and-layered-authorization.md),
[Enforce workload identity natively before OPA](decisions/0014-native-identity-before-opa.md),
[Deploy the tested OPA bundle from the chart](decisions/0018-opa-bundle-chart-single-source.md),
[Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](decisions/0066-opa-receives-peer-identity-via-xfcc.md) and
[Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md),
all `accepted`. [Give each tenant its own Keycloak with groups mirroring organizations](decisions/0040-keycloak-human-identity.md) is
classified here and is `proposed`: its per-tenant clauses are not a capability
until it is accepted. [Evidence for identity and policy enforcement](../policy/decisions/0059-identity-policy-evidence.md)
is classified to Admission policy, and its OPA bundle part is this domain's, as
the [policy charter](../policy/CHARTER.md#next-to-other-domains) records. They
move into `decisions/` here with #2440.

Access and Grants adds four accepted ADRs. The first is a platform decision,
classified to Platform, that this domain relies on:
[Each component states its access as a reach and a caller](../../decisions/0307-each-component-states-its-access-as-a-reach-and-a-caller.md).
The other three are this domain's decisions:
[Grant decisions live in the Grants service and the record holds only the request and the policy](decisions/0308-grant-decisions-live-in-the-grants-service-and-the-record-holds-only-the-request-and-the-policy.md),
[Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](decisions/0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md), and
[Agents have their own identity for each role and act for a person only by token exchange](decisions/0310-agents-have-their-own-identity-for-each-role-and-act-for-a-person-only-by-token-exchange.md).
