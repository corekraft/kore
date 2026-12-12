---
status: accepted
summary: A golden-path service that opts in scales its BFF on request rate read from Prometheus, through a KEDA catalog release.
date: 2026-12-09
last-verified: 2026-12-09
---

# ADR 0243: Scale a BFF on request rate through KEDA

Source: [kore-vision `docs/vision.md` § Backend for Frontend](https://github.com/corekraft/kore-vision/blob/main/docs/vision.md#backend-for-frontend)

Refines: [Autoscale on metrics-server first, then KEDA](0047-autoscaling-metrics-server-then-keda.md)

## Context

[Autoscale on metrics-server first, then KEDA](0047-autoscaling-metrics-server-then-keda.md)
decides that a BFF scales on CPU through metrics-server first, and that
scaling on request rate through KEDA comes later. It also says that adding KEDA
is a new catalog release with its own record and readiness checks. This record
is that one.

The advisor decided the question in
[Decision: Should a golden-path service be able to scale its BFF on request rate read from Prometheus, through KEDA](https://github.com/corekraft/kore/issues/3240),
and chose to adopt KEDA behind a flag. Two challengers argued that no measured
gap yet justifies a cluster-wide operator. The advisor found no accepted rule
that requires a measured incident before an operator is added, so it set the
four conditions in the Decision instead. The advisor also found that the
Prometheus request series the brief named is not shown to exist for a
golden-path BFF, so the query is not pinned by this record.

## Decision

- **KEDA is a catalog release.** The release is `keda`, a Helm release in
  [`infra/catalog/components.yaml`](../../../../infra/catalog/components.yaml).
  It installs from the chart repository `https://kedacore.github.io/charts`,
  chart `keda`, pinned to version `2.21.1`, with application version `2.21.1`.
  It installs into the namespace `keda` behind a new feature flag,
  `autoscaling-keda`, which is off in every environment overlay. The build adds
  the pin to `infra/catalog/versions.yaml`.
- **Readiness.** The release is ready when deployment `keda-operator` and
  deployment `keda-operator-metrics-apiserver` are Available, APIService
  `v1beta1.external.metrics.k8s.io` is Available, and CRD
  `scaledobjects.keda.sh` is Established. The build checks these names against
  the rendered chart.
- **A service that opts in gets a ScaledObject, never both.** With
  `autoscaling-keda` on and the service opted in, the golden-path workload chart
  renders a KEDA `ScaledObject` in place of its CPU HorizontalPodAutoscaler. It
  never renders both. The minimum replica count is kept, and the ScaledObject's
  minimum is never zero, so there is no scale to zero.
- **The flag-off render is byte-identical.** With `autoscaling-keda` off, the
  workload chart renders exactly what it renders today.
- **The Prometheus query is not pinned yet.** The query a ScaledObject reads is
  pinned only after a golden-path BFF's real request series is seen in
  Prometheus, with its metric name and `service_name`. That check comes before
  any KEDA build. The BFF's telemetry wiring is golden-path's own work. A
  request to the Telemetry domain follows only if the shared pipeline itself
  must change.
- **The signal must still rise under saturation.** A completed-request rate can
  fall while a BFF is saturated and waiting on I/O, which is the case this
  scaling exists to fix. The build shows that the pinned query still rises
  under that load before the query is accepted.
- **Fallback.** The ScaledObject sets its fallback replica count to the
  service's minimum replica count, which is at least two, so the fallback never
  goes below the floor of [Autoscale on metrics-server first, then KEDA](0047-autoscaling-metrics-server-then-keda.md).
  The Prometheus trigger sets `ignoreNullValues` to false, so an unreachable
  Prometheus and an empty series both count as failed reads. After KEDA's
  fallback failure threshold, the ScaledObject holds the fallback count.
- **Resource requests.** The KEDA chart runs three pods, the operator, the
  metrics API server and the admission webhooks, one replica each by default.
  Each requests 100m CPU and 100Mi memory, with limits of 1 CPU and 1000Mi.
  Together they request 300m CPU and 300Mi memory. Those requests count against
  the capacity budget in [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md).
- **This record turns nothing on.** It turns no flag on, runs no live check and
  confirms no query. Activation waits for a live proof, as
  [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md)
  requires, and the work is shaped as in
  [Work is shaped as decision, contract, flagged implementation, live proof and activation](../../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md).

## Consequences

- A service that opts in loses its CPU HorizontalPodAutoscaler and scales only
  on the ScaledObject. The chart still renders no replica count for it.
- A cluster-wide operator now counts 300m CPU and 300Mi memory in requests
  against the node's capacity budget, whether or not any service opts in.
- A BFF's scaling depends on Prometheus. An outage holds the fallback count
  rather than the CPU path.
- The build runs in this order, and each step waits for the one before: pin the
  request series and the query; show the query under saturation; add the catalog
  release and its readiness checks behind `autoscaling-keda`; add the
  ScaledObject to the workload chart; run a live proof on kore-vps; then activate.
