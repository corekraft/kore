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

- The certificate and its key come only from the Secret `agent-runtime-tls`. cert-manager issues it from the ClusterIssuer that the `issuer` of the component `kore-agent-runtime-certificate` selects. That `issuer` defaults to `kore-local-ca`, and another one can be set through `componentValues` of that component. It must equal `tls.issuer`, which the service chart requires to be set, and a test checks that the two are equal. For kore-nonprod both are `kore-local-ca`. No key enters git.
- The certificate lasts 24 hours and renews 8 hours before it ends. Each renewal makes a new key, so `rotationPolicy` is `Always`. The service reads the new files without a restart.
- The liveness, readiness and startup probes ask HTTPS.
- The Certificate is rendered by the platform component `kore-agent-runtime-certificate`, from the chart `infra/charts/agent-runtime-certificate`, which is its own record. The component renders only while the flag `agent-runtime-service` is on. It starts after `kore-agent-substrate`, which makes the service namespace, and after `kore-local-tls`, which makes the issuer. The app chart renders no cert-manager object, so it needs no exception to the rule that apps use open standards.
- The pod takes the Secret `agent-runtime-tls` through a volume that is not optional, so the pod does not start before the Secret exists. The readiness of `kore-agent-runtime` lists `certificate/agent-runtime-tls` before `deployment/agent-runtime`, so the rollout waits for the certificate to be ready.
- The chart refuses a render with the flag on and no `tls.issuer`. So plain HTTP is served only with the flag off.
- Before a gateway route reaches the service, the route needs a TLS policy to the service. That policy is not part of this decision's change.

## Consequences

- The network policy does not change. No route, load balancer or node port is added.
- Each other environment renders as before, because the flag is off there and `tls.issuer` is set only in kore-nonprod.
- A caller in the cluster must speak HTTPS to the service once the flag is on.
- The Certificate is owned by the release of `kore-agent-runtime-certificate`.
- Take-down runs in this order: the service, then the certificate. The Secret `agent-runtime-tls` stays after both. Its key serves only the removed service, and a delete of the Secret needs its own approval. The command for that later delete is `kubectl --context <kube context> --namespace agent-runtime--nonprod delete secret agent-runtime-tls`. It is not a step of this take-down.
