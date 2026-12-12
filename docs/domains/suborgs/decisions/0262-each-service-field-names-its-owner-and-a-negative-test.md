---
status: proposed
summary: Each field a Service adds names its owner and a negative test; no Service gets its own sign-in client until end-user authentication is decided; one place derives the Service host, once; Argo CD keeps a Service's exposure and workload until a separate decision moves them.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0262: Each Service field names its owner and a negative test

Refines: [Isolate tenants by namespace in one shared cluster](0037-tenant-isolation-by-namespace.md) and [Scope the Organization and Service platform APIs to the cluster](0115-scope-the-organization-and-service-platform-apis-to-the-cluster.md).

Builds on: [A suborg is the namespace, quota and trust boundary of its services](0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md) and [Share services by owner grant](0039-service-sharing-by-owner-grant.md).

## Context

The owners of the Service API's resources are already recorded in accepted ADRs:

- the namespace-per-suborg layout, its quota and its trust boundary, in [A suborg is the namespace, quota and trust boundary of its services](0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md);
- the labels and the depth limit, in [Cap organization depth at four and label namespaces by tenant and organization](0038-organization-hierarchy-depth-and-labels.md);
- the grants, in [Share services by owner grant](0039-service-sharing-by-owner-grant.md);
- the cluster scope of the two APIs, in [Scope the Organization and Service platform APIs to the cluster](0115-scope-the-organization-and-service-platform-apis-to-the-cluster.md);
- the routes and listeners of a Service, in [Services attach to the platform Gateways through ListenerSets and hostname claims](../../name-serving/decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md);
- the workload identity, in [Derive identity from ServiceAccounts and layer authorization](../../identity/decisions/0007-workload-identity-and-layered-authorization.md).

This ADR links those records and copies none of their rules. Four points remain open, and they govern every new Service field, the Service host, the sign-in client and the delivery path.

[Isolate tenants by namespace in one shared cluster](0037-tenant-isolation-by-namespace.md) and [One owner per resource](../../../../AGENTS.md#platform) hold for every point below.

The platform namespace's two NetworkPolicies are a case of the same owner: the suborgs domain owns the platform APIs chart that renders them.

[Derive identity from ServiceAccounts and layer authorization](../../identity/decisions/0007-workload-identity-and-layered-authorization.md) does not decide how end users sign in. [Run a Keycloak for the platform organization's operators](../../identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md) runs the Keycloak that the platform's operators use. The golden-path BFF keeps its session and tokens on the server, as [The golden-path BFF keeps its session and tokens on the server](../../golden-path/decisions/0241-the-golden-path-bff-keeps-its-session-and-tokens-on-the-server.md) records.

## Decision

1. **Each new Service field names its owner and a negative test.** A change that adds a Service field names one owner for it, taken from the owners in the ADRs above. The change also names a negative test. The test proves that another owner cannot set or change the field. The review refuses a change that lacks either.

2. **Until a person decides end-user authentication, no Service gets its own sign-in client.** A sign-in client is a Keycloak client made for one Service. No team makes such a client until a person decides how end users sign in. That decision is separate from this ADR.

   The current exception: the golden-path workload chart renders one client per Service, named `golden-path-<service>`, when the `golden-path-signin` flag is on. The flag is on in `local`. The owner approved it on 2026-11-22, as recorded in [The golden-path sign-in passes live](../../../ideas/0080-the-golden-path-sign-in-passes-live-a-signed-in-call-succeed.md).

   That approval covers the flag in `local`. It does not decide end-user authentication. This ADR keeps the exception, and a person decides end-user authentication later. Until then, the team makes no further per-Service client.

3. **One place derives the Service host, and it derives it once.** One place builds a Service's hosts: its [Default host](../../name-serving/GLOSSARY.md) and its internal name. Every other place reads the value that place gives. No other place builds a host.

   Today more than one place builds the host. The Service composition sets `defaultHost`. The delivery code writes the `ingress.host` value of the golden-path workload. The golden-path sign-in target builds its own host. A follow-up change moves each of them to the one place and names that place. This ADR does not choose it.

4. **Argo CD keeps exposure and workload until a separate decision moves them.** The golden-path delivery ApplicationSet, which Argo CD syncs, renders a Service's workload and its exposure through the golden-path workload chart. Its routes and ListenerSets follow [Services attach to the platform Gateways through ListenerSets and hostname claims](../../name-serving/decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md). Argo CD keeps both until a separate decision moves either one. Such a move is an expand-contract change, so the current path runs until the new one is proven.

## Work left to tickets

- The host derivation in point 3, which picks the one place.
- Network isolation between suborgs. This ADR names the owner of the two NetworkPolicies that each suborg namespace carries, the default-deny ingress and the egress. The Organization composition renders both, in [the Organization composition template](../../../../infra/charts/platform-apis/templates/organization-composition.yaml). This ADR keeps that owner. The open spec [Spec: default-deny and egress for tenant namespaces from the Service composition](https://github.com/corekraft/kore/issues/1233) may move both policies to the Service composition.

## Consequences

- A new Service field waits until its change names its owner and its negative test.
- The team makes no new per-Service sign-in client while the decision in point 2 is open.
- Until point 3 lands, a change to a Service's host must change every place that builds it.
- The Then part of [Next Horizon: Services as First-Class Objects Plan](../../../../infra/plans/15-next-horizon.md) points to this ADR.

## Acceptance

Proposed on 2026-12-12 by the writer of [Write the Service API ownership-map ADR and point plan 15 Then at it](https://github.com/corekraft/kore/issues/1240). The decider accepts or amends it. One question stays open for the decider: whether the network isolation stays with the Organization composition, or moves under the open spec named above.
