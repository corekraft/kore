---
status: accepted
scope: platform
summary: With golden-path-ingress-limit on, the golden-path workload chart renders two NetworkPolicies in the release namespace. The first admits the app's own pods, the gateways that route to the app, the database operator namespace and the mesh probe address, and it leaves out the pods of an app's own Gateway. The second admits only the backup namespace, on TCP 5432, to the database pods. The chart reads the operator namespace, the pod label and the mesh probe address from values. With the flag off, the render does not change.
date: 2026-12-26
last-verified: 2026-12-26
---

# ADR 0427: The golden path workload chart can limit who reaches an app and its database

## Context

The golden path workload chart renders an app's frontend, BFF and database objects into the release namespace. The shared gateways in `kore-system` reach those pods, and the platform's database operator in `cnpg-system` manages the database. The daily backup Job in `kore-backup` reads each database through its dump Service. An app whose host is not under the shared domain gets its own `Gateway` in the release namespace. That Gateway takes traffic from outside the namespace. Limiting which sources reach them follows the isolation model of [Isolate tenants by namespace in one shared cluster](../domains/suborgs/decisions/0037-tenant-isolation-by-namespace.md).

## Decision

- The flag `golden-path-ingress-limit` turns the limit on. It does not require `service-listener-sets`. The chart takes the gateway names from the `ingress` values that kore passes. With `service-listener-sets` off, these are `ingress.sharedGateway` and its `externalParent`. With it on, they are `ingress.internalGateway` and `ingress.externalGateway`.
- The chart takes the database operator from `ingress.databaseOperator`, with a `namespace` and a `podLabel`. Kore passes it while the flag is on. Kore takes the namespace from the `cloudnative-pg` entry of the component catalog, and the pod label from the database composition. The chart names no database operator itself, as [Applications use open standards](../principles/platform/open-standards.md) requires.
- The chart takes the mesh probe address from `ingress.meshProbeCIDR`, a CIDR. Kore passes it while the flag is on, from the module `tools/kore/src/config/mesh-probe.ts`. The chart renders the probe rule only when the value has content. The chart names no mesh itself, as [Applications use open standards](../principles/platform/open-standards.md) requires.
- With the flag on and `service-listener-sets` off, the chart refuses the render when `ingress.sharedGateway` has no name or namespace. A set `ingress.sharedGateway.externalParent` needs its name and namespace too. The refusal names the value to set. With the flag on and `service-listener-sets` on, the chart refuses the render when `ingress.internalGateway` has no name or namespace, as before. With the flag on, the chart refuses the render when `ingress.databaseOperator.namespace` or `ingress.databaseOperator.podLabel` is empty. The refusal names the value to set.
- With the flag on, the workload chart renders two `NetworkPolicy` objects in the release namespace, both with `policyTypes: [Ingress]`.
- The first, `<service>-ingress-limit`, selects the pods of the release namespace except the pods of a Gateway, which carry the label `gateway.networking.k8s.io/gateway-name`. So it does not select the pods of an app's own Gateway. It admits these sources:
  - Pods of the same namespace, because the app's frontend, BFF, migration Job and database pods reach each other.
  - With `service-listener-sets` off, the pods of `ingress.sharedGateway`, and the pods of `ingress.sharedGateway.externalParent` when `ingress.sharedGateway.externalParent` has a value, each in its namespace. In the usual case these are `kore-gateway` and `kore-gateway-external` in `kore-system`, because the shared gateways route the app's traffic to its pods.
  - With `service-listener-sets` on, the pods of `ingress.internalGateway`, and the pods of `ingress.externalGateway` when `ingress.externalGateway` has a value, each in its namespace.
  - The namespace of the database operator, which is `ingress.databaseOperator.namespace`, because the database operator manages the database pods. In the usual case it is `cnpg-system`.
  - The address in `ingress.meshProbeCIDR`. In the usual case it is `169.254.7.127/32`. The health probes of a mesh namespace come from this address. The rule is not rendered when the value is empty.
- The second, `<service>-database-ingress-limit`, selects only the pods labelled with `ingress.databaseOperator.podLabel`, which are the database pods. In the usual case the label is `cnpg.io/cluster`. It admits only the namespace `kore-backup`, on TCP 5432, because the daily backup Job reads each database through its dump Service on that port. Frontend and BFF pods are not selected by it.
- With the flag off, the render does not change.

## Consequences

- Kubernetes combines the allows of every NetworkPolicy that selects a pod. A source that another policy in the release namespace already admits stays admitted.
- Callers from other namespaces that the two policies do not name are not admitted by them. Each such caller gets its own decision.
- The first policy leaves out the pods of an app's own Gateway. So the limit does not restrict the traffic that such a Gateway takes from outside the namespace.
- Without `ingress.meshProbeCIDR`, the first policy admits no mesh probe address. The render still succeeds. Kore passes the value while the flag is on, so a render from kore always admits the probes.
