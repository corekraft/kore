---
status: active
summary: The terms Identity and access uses in its own sense, from the principal a workload is known by to the realm group a Keycloak token carries; the peer identity and the platform operator are linked to the domains that define them, and the bare word identity is not defined here.
last-verified: 2026-11-30
---

# Identity and access glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms): from it this
domain uses the delivery loop terms (ADR, safety pattern) and the flag terms
(feature flag, environment flag). A word with another meaning elsewhere is
listed as a pair under
[Terms with two meanings](../terms-with-two-meanings.md), or is an
open question in the [charter](CHARTER.md#open-questions). The bare word
_identity_ is not defined here. The map lists this domain's sense as a pair,
through its term **Principal**, under
[Terms with two meanings](../terms-with-two-meanings.md); whether it
lists the bare sense too is an open question for
[#2573](https://github.com/corekraft/kore/issues/2573) in the
[charter](CHARTER.md#open-questions).

Two terms this domain uses are defined by others and are linked, not repeated:
the **peer identity**, the SPIFFE identity of the workload at the far end of a
mutual TLS connection, is defined in the
[Mesh and network security glossary](../mesh-security/GLOSSARY.md); and the
**platform operator**, a person in the `platform-operators` group, is defined in
the [Operator portal glossary](../portal/GLOSSARY.md).

**Principal**:
A workload's SPIFFE identity in the form an Istio authorization policy names it,
`<trust-domain>/ns/<namespace>/sa/<service-account>`, with the `spiffe://` scheme
left off. Native policy checks the caller's principal before OPA decides
([Derive identity from ServiceAccounts and layer authorization](decisions/0007-workload-identity-and-layered-authorization.md#decision);
[Enforce workload identity natively before OPA](decisions/0014-native-identity-before-opa.md#decision)).
_Avoid_: User, account name

**Dedicated ServiceAccount**:
The Kubernetes ServiceAccount a workload uses, which the ADR requires to be
dedicated to it, and from which Istio derives its principal
([Derive identity from ServiceAccounts and layer authorization](decisions/0007-workload-identity-and-layered-authorization.md#decision)).
_Avoid_: Shared account, default account

**Authorizer**:
The platform-operated OPA-Envoy service, `opa-authorizer` in `opa-system`, that
decides protected requests on their context through an Istio CUSTOM policy. It
runs no sidecar and is not an identity issuer
([Derive identity from ServiceAccounts and layer authorization](decisions/0007-workload-identity-and-layered-authorization.md#decision)).
_Avoid_: OPA server, policy engine

**Contextual decision**:
An authorization decision made on request context, such as the
`x-kore-role` header set by the authenticated path. The principal was already
checked natively, and a caller-supplied role header grants nothing
([Enforce workload identity natively before OPA](decisions/0014-native-identity-before-opa.md#decision)).
_Avoid_: Identity decision, role check

**Policy bundle**:
The versioned Rego files the authorizer loads with `opa --bundle`: the manifest,
the policy and the log masking. The chart carries a copy that a spec checks
byte for byte against the tested bundle
([Deploy the tested OPA bundle from the chart](decisions/0018-opa-bundle-chart-single-source.md#decision)).
_Avoid_: Policy package, rules file

**XFCC header**:
The `x-forwarded-client-cert` header that the waypoint writes from the caller's
peer identity, so the authorizer can read the authenticated principal from its
`URI=` element. A request without one is denied
([Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](decisions/0066-opa-receives-peer-identity-via-xfcc.md#decision)).
_Avoid_: Client certificate, forwarded identity

**Realm**:
The Keycloak realm that holds one set of users, realm groups and clients. The
platform organization's realm is `platform`, and the platform's tools trust only
its issuer ([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md#decision)).
_Avoid_: Tenant, directory

**Realm group**:
A group in a realm that mirrors one organization. Each sub-organization is a
nested realm group, and the Organization API owns the realm's organizations and
groups ([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md#decision)).
_Avoid_: Team, role

**Groups claim**:
The token claim that lists a user's realm groups. The platform's tools scope what
a user may do by it
([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md#decision)).
_Avoid_: Roles claim, scope

**Operator sign-in**:
A platform operator's OIDC sign-in through the platform realm, to Backstage, Argo
CD and Grafana. The sign-in only authenticates the person; what they may do is
decided by the tools and by the groups in the token
([Run a Keycloak for the platform organization's operators](decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md#decision)).
_Avoid_: Login, SSO

**Grants**:
The Identity product that keeps every grant request, grant and approval policy, and publishes the scopes a caller's token carries. People, agents and systems reach it through one API; its approval screen is linked from Undercurrent.
_Avoid_: Access service, entitlements, ACL service
