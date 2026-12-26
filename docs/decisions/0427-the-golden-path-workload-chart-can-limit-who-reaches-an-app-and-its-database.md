---
status: accepted
scope: platform
summary: With golden-path-ingress-limit on, the golden-path workload chart renders two NetworkPolicies in the release namespace. The first admits the app's own pods, the shared gateways named in ingress, cnpg-system and the mesh probe address. The second admits only the backup namespace, on TCP 5432, to the database pods. With the flag off, the render does not change.
date: 2026-12-26
last-verified: 2026-12-26
---

# ADR 0427: The golden path workload chart can limit who reaches an app and its database

## Context

The golden path workload chart renders an app's frontend, BFF and database objects into the release namespace. The shared gateways in `kore-system` reach those pods, and the platform's database operator in `cnpg-system` manages the database. The daily backup Job in `kore-backup` reads each database through its dump Service. Limiting which sources reach them follows the isolation model of [Isolate tenants by namespace in one shared cluster](../domains/suborgs/decisions/0037-tenant-isolation-by-namespace.md).

## Decision

- The flag `golden-path-ingress-limit` turns the limit on. It requires `service-listener-sets`, because the chart takes the gateway names from the `ingress` values that kore passes only while that flag is on.
- With the flag on, the workload chart renders two `NetworkPolicy` objects in the release namespace, both with `policyTypes: [Ingress]`.
- The first, `<service>-ingress-limit`, selects all pods of the release namespace. It admits these sources:
  - Pods of the same namespace, because the app's frontend, BFF, migration Job and database pods reach each other.
  - The pods of `ingress.internalGateway` and of `ingress.externalGateway` in their namespaces, which are `kore-gateway` and `kore-gateway-external` in `kore-system`, because the shared gateways route the app's traffic to its pods. The external gateway is admitted only when `ingress.externalGateway` is set.
  - The namespace `cnpg-system`, because the CloudNativePG operator manages the database pods.
  - The address `169.254.7.127/32`, because the health probes of a mesh namespace come from it.
- The second, `<service>-database-ingress-limit`, selects only the pods labelled `cnpg.io/cluster`, which are the database pods. It admits only the namespace `kore-backup`, on TCP 5432, because the daily backup Job reads each database through its dump Service on that port. Frontend and BFF pods are not selected by it.
- With the flag off, the render does not change.

## Consequences

- Kubernetes combines the allows of every NetworkPolicy that selects a pod. A source that another policy in the release namespace already admits stays admitted.
- Callers from other namespaces that the two policies do not name are not admitted by them. Each such caller gets its own decision.
