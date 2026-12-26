---
status: accepted
scope: platform
summary: With golden-path-ingress-limit on, the golden-path workload chart renders one NetworkPolicy for the release namespace that admits its own pods, the shared gateways named in ingress, and cnpg-system. With the flag off, the render does not change.
date: 2026-12-26
last-verified: 2026-12-26
---

# ADR 0427: The golden path workload chart can limit who reaches an app and its database

## Context

The golden path workload chart renders an app's frontend, BFF and database objects into the release namespace. The shared gateways in `kore-system` reach those pods, and the platform's database operator in `cnpg-system` manages the database. Limiting which sources reach them follows the isolation model of [Isolate tenants by namespace in one shared cluster](../domains/suborgs/decisions/0037-tenant-isolation-by-namespace.md).

## Decision

- The flag `golden-path-ingress-limit` turns the limit on. It requires `service-listener-sets`, because the chart takes the gateway names from the `ingress` values that kore passes only while that flag is on.
- With the flag on, the workload chart renders one `NetworkPolicy` for all pods of the release namespace, with `policyTypes: [Ingress]`.
- The policy admits three sources: pods of the same namespace; the pods of `ingress.internalGateway` and of `ingress.externalGateway` in their namespaces, which are `kore-gateway` and `kore-gateway-external` in `kore-system`; and the namespace `cnpg-system`. The external gateway is admitted only when `ingress.externalGateway` is set.
- With the flag off, the render does not change.

## Consequences

- Kubernetes combines the allows of every NetworkPolicy that selects a pod. A source that another policy in the release namespace already admits stays admitted.
- Callers from other namespaces that the policy does not name are not admitted by it. Each such caller gets its own decision.
