---
status: accepted
summary: The certificate of the agent-runtime service is a platform component of its own. It starts after the service namespace and the platform issuer, and it renders nothing while the flag agent-runtime-service is off.
date: 2026-12-25
last-verified: 2026-12-25
---

# ADR 0413: The certificate of the agent-runtime service is a platform component of its own

## Context

The bootstrap installs the components of the phases that are not configuration. The platform issuer `kore-local-tls` is a configuration component, so it is installed after the bootstrap. A certificate that the release of `kore-agent-substrate` renders would be installed before its issuer, so that release does not render it.

## Decision

The certificate is the component `kore-agent-runtime-certificate`, a local chart in `infra/charts/agent-runtime-certificate`.

- Its dependencies are `kore-agent-substrate` and `kore-local-tls`. The substrate makes the service namespace with its labels, and `kore-local-tls` makes the issuer. The component starts after both.
- It renders only while the flag `agent-runtime-service` is on, in the namespace of the component. With the flag on and an empty `issuer`, it refuses to render, and the refusal names the values to set.
- The chart default `issuer` is `kore-local-ca`, the ClusterIssuer that `kore-local-tls` renders, so the issuer follows the dependency and not a choice of an environment. An environment can still set another one.
- The catalog gives it no owner, so kore installs it. It needs no lock entry.
- Its readiness is the Certificate `agent-runtime-tls`.

## Consequences

- The component and the service are two releases. The component does not depend on the service.
- The issuer is owned by Argo CD. The order above is the order in the catalog. Argo CD delivers the issuer on its own schedule, and the order does not model that delivery.
- Take-down runs in this order: the service, then the certificate. The Secret `agent-runtime-tls` stays. Its key serves only the removed service, and a delete of the Secret needs its own approval. The command for that later delete is `kubectl --context <kube context> --namespace agent-runtime--nonprod delete secret agent-runtime-tls`. It is not a step of this take-down.
- With the flag off, the component renders nothing and changes nothing.
