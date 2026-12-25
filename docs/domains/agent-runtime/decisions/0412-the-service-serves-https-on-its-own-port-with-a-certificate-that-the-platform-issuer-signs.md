---
status: accepted
summary: With the service flag on, the service serves only HTTPS, on its port, with a certificate and key that a Secret from the platform issuer holds.
date: 2026-12-25
last-verified: 2026-12-25
---

# ADR 0412: The service serves HTTPS on its own port with a certificate that the platform issuer signs

Source: [`infra/plans/28-agent-runner-migration.md`](../../../../infra/plans/28-agent-runner-migration.md)

## Context

The service runs in kore-nonprod as a platform component behind the flag `agent-runtime-service`. Its probes and its API are plain HTTP on port 8080. Its network policy admits only the gateway and the probe address, so no caller reaches it in the cluster today. A route on the internal gateway is the next caller ([one route on the internal gateway of kore-nonprod leads to agent-runtime, off](https://github.com/corekraft/kore/issues/8580)). A route to a plain HTTP service would send the API in clear text inside the cluster.

## Decision

With the flag `agent-runtime-service` on, the service serves HTTPS only, on the same port 8080.

- The certificate and its key come only from the Secret `agent-runtime-tls`. cert-manager issues it from the ClusterIssuer named by `tls.issuer`. For kore-nonprod that is `kore-local-ca`. No key enters git.
- The certificate lasts 24 hours and renews 8 hours before it ends. Each renewal makes a new key, so `rotationPolicy` is `Always`. The service reads the new files without a restart.
- The liveness, readiness and startup probes ask HTTPS.
- The platform certificate chart renders the Certificate, beside the other certificates that the platform issues, and the namespace of the service comes from its overlay value `agentRuntime.namespace`. The app chart renders no cert-manager object, so it needs no exception to the rule that apps use open standards.
- The chart refuses a render with the flag on and no `tls.issuer`. So plain HTTP is served only with the flag off.
- Before a gateway route reaches the service, the route needs a TLS policy to the service. That policy is not part of this decision's change.

## Consequences

- The network policy does not change. No route, load balancer or node port is added.
- Each other environment renders as before, because the flag is off there and `tls.issuer` is set only in kore-nonprod.
- A caller in the cluster must speak HTTPS to the service once the flag is on.
- The Certificate is owned by the release of kore-local-tls. Its name, namespace and spec are the ones the app chart rendered before, so the applied objects keep their names and spec.
