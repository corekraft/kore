---
status: accepted
summary: Every call needs an identity and a grant; a workload named by a SPIFFE ID exchanges its platform identity for a five-minute access token, with no stored client secret, and the Gateway and the waypoint check it.
date: 2026-12-18
last-verified: 2026-12-18
---

# ADR 0309: Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret

Source: [`infra/plans/26-access-and-grants.md` § Decisions](../../../../infra/plans/26-access-and-grants.md#decisions)

## Context

Inside the cluster, mesh mTLS gives each workload a principal. The owner wants a stronger rule: a pod that someone creates by hand must not reach a service, even in the same organization. Machine callers must carry a real token with scopes. A stored client secret for each workload would put more secrets on disk and in the store.

## Decision

- **Every call needs an identity and a grant**, in the same suborg or across organizations.
- **SPIFFE IDs** name every workload and agent identity.
- **In the cluster**, a workload exchanges its ServiceAccount token, as a JWT client assertion, for an access token that holds its granted scopes. No client secret exists.
- **Outside the cluster**, SPIRE issues the identity later. Until then, a caller gets a client secret through the Secrets API.
- **Tokens live 5 minutes**, so a revoked grant ends within that time.
- **Where the check runs.** The ingress Gateways check north-south calls, and the waypoint of each suborg checks east-west calls. A component under heavy load can get its own waypoint. No sidecars.
- **One realm and one issuer**, as in [Run a Keycloak for the platform organization's operators](0113-run-a-keycloak-for-the-platform-organization-s-operators.md).

## Consequences

- A pod that no record declares gets no token, and its calls fail.
- A spike confirms that the identity provider supports ServiceAccount token client assertion as a stable feature, before Step 2 of the plan turns on.
- SPIRE is a new component with its own step.
