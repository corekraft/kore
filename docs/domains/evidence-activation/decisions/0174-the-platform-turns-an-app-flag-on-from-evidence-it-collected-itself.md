---
status: accepted
summary: The platform turns an app flag on only after an activation window over platform-produced series, never series the app pushes; the window's verdict and an evidence summary are recorded in a platform-written outcome bound to the signed image digest, availability-only until request metrics are proven, and a missing series makes a window inconclusive, not confirmed.
date: 2026-11-30
last-verified: 2026-12-02
---

# ADR 0174: The platform turns an app flag on from evidence it collected itself

Source: [GitHub issue #1486](https://github.com/corekraft/kore/issues/1486), under #1478 (decisions 12, 14 and 15).

Refines: [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md), which makes a recorded live proof the gate for turning a flag on, and [An owner waiver recorded in an outcome counts as proof for a flag](0127-an-owner-waiver-recorded-in-an-outcome-counts-as-proof-for-a-flag.md), which names the sources an outcome may carry. Builds on [OTLP is routed by name to the standard collector receiver behind otlp-route](../../telemetry/decisions/0140-otlp-is-routed-by-name-to-the-standard-collector-receiver-behind-otlp-route.md) and [Forward fired Service alerts from the metrics store to Grafana's alert manager](../../signals-alerts/decisions/0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md).

## Status

Accepted on 2026-11-30 by the owner on [issue #2560](https://github.com/corekraft/kore/issues/2560), as written, and confirmed again on 2026-12-02. Its thresholds are the starting thresholds, tuned after the vps soak, as the ADR says. Proposed 2026-11-20.

## Context

On kore-vps the platform decides when an app's flag turns on, from live
evidence and a recorded outcome (#1478 decisions 12, 14, 15). Three facts
shape what that evidence can be:

- The collector's OTLP receivers have no authentication and `k8s_attributes`
  associates telemetry by the sender's own `k8s.pod.uid` first ([OTLP is routed by name to the standard collector receiver behind otlp-route](../../telemetry/decisions/0140-otlp-is-routed-by-name-to-the-standard-collector-receiver-behind-otlp-route.md)), so
  an app can forge any series it pushes. An app must not be able to fake what
  the platform accepts.
- Request-level series have no source for a golden-path app. The Service
  dashboard and `ServiceHighErrorRatio` read `istio_requests_total`, which
  needs an ambient waypoint, and the `golden-path-workload` chart creates none.
  The repository configures no agentgateway metrics and no scrape for them.
- The vps overlay layers none of local's observability values, so Prometheus,
  Loki, Tempo and Grafana run as chart defaults there. Nothing yet proves a
  scrape, a rule or a datasource on vps.

A harness outcome closes a numbered idea in `docs/ideas`, once. An app flag is
activated far more often than that, so the same shape cannot carry it.

## Decision

- **Evidence is platform-produced.** An activation window reads only series
  the platform produces: kube-state-metrics (available replicas, restarts,
  rollout), the gateway or mesh (when proven), and the node. Series an app
  sends over OTLP are diagnostic and never evidence.
- **`otlp-route` is not needed and stays off on vps.** Pods already send to
  `otel-collector.observability.svc:4318`. [OTLP is routed by name to the standard collector receiver behind otlp-route](../../telemetry/decisions/0140-otlp-is-routed-by-name-to-the-standard-collector-receiver-behind-otlp-route.md) stands: no route on a
  Gateway reachable from a network without OTLP authentication, and none on
  the external Gateway. The owner confirmed it is outside vps's "all on"
  count: it is host-side only and not applicable there.
- **The evidence set is fixed by the platform.** Per window: available replicas
  never below the app's declared minimum, no container restart and no failed
  rollout, readiness never failing, and, once request series are proven, the
  server-error ratio and p95 latency against the app's baseline. There is no
  per-app override in v1.
- **Availability only until request series are proven.** A spike proves which
  agentgateway data-plane series carry a service label and adds their scrape.
  Until then the set is availability, restarts and readiness, and the outcome
  names its evidence set so nobody reads it as covering errors or latency. The
  set grows by expand-contract.
- **Fail closed on missing evidence.** A window is `inconclusive`, never
  `confirmed`, when Prometheus did not scrape through the whole window, the
  collector was down, dropping or refusing data in it, or a required series
  is absent. The summary names which.
- **Evidence is read over the configured context.** The judge queries
  Prometheus through `kubectl port-forward` on the environment's kube context,
  as [The controller reaches a managed registry through a forward over the tailnet](../../images/decisions/0143-the-controller-reaches-a-managed-registry-through-a-forward-over-the-tailnet.md) does for the registry. Prometheus, Loki, Tempo and Grafana stay
  unrouted.
- **The platform owns the outcome.** Only the platform writes the record and
  validates it; deciding that an app is safe is never the app's job. The app
  gets a read-only view of its own outcomes. Whether that view becomes a
  platform application primitive (an outcome resource the platform writes and
  the app reads) is open and is chosen by a spike.
- **The outcome carries its evidence.** At the end of a window the platform
  writes an app flag outcome with the queries, values, window and baseline, so
  the decision survives metrics retention and a lost box. Its fields mirror
  `harness outcome record` (`Result`, `Kind: verification`, `Source`, `Flag`,
  `Environment`, `Evidence`, `Recorded`) plus the app and the signed image
  digest.
- **A new source, `platform-window`.** `OUTCOME_SOURCES` gains it by
  expand-contract. `findProof` counts it only for an app flag. `live-run` and
  `owner-waiver` stay valid, and a waiver stays visible in `flag audit`
  ([An owner waiver recorded in an outcome counts as proof for a flag](0127-an-owner-waiver-recorded-in-an-outcome-counts-as-proof-for-a-flag.md)).
- **A flag is proven before the real namespace.** The owner decided that an app
  flag is proven either on k3d (local) or in a preview app (`<suborg>--preview`
  inside prod) before it turns on in the real namespace. Activation requires,
  for the same flag and digest, a confirmed dark window in the real namespace
  and a confirmed flag proof from one of those two places. A proof sends its
  own traffic, so it can reach the request floor.
- **Evidence is bound to the artifact.** The outcome names the image digest and
  the app record commit it observed. Activation refuses when the app record's
  current digest differs, as chart locks bind evidence to charts ([Publish signed configuration charts from main for local proofs](../../platform-releases/decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md)).
- **The delivery loop judges.** In v1 a command run by the delivery loop on the
  delivery host reads the evidence and writes the flag state and the outcome as
  a git change the judge merges. There is no in-cluster controller.
- **No flag service.** An app's flag state is a map in its app record in git.
  Argo renders it into a ConfigMap the app mounts and re-reads; "reads at run
  time" means reading that file. [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md)'s statement that there is no runtime
  flag service stands. A flag change is a git commit, so a git revert rolls it
  back (#1478 decision 7).
- **A bad window leaves the flag off.** The platform records a refuted outcome
  and emails the owner through the [Forward fired Service alerts from the metrics store to Grafana's alert manager](../../signals-alerts/decisions/0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md) path. After activation a regression
  only alerts (notify-only, [Give the platform organization default dashboards, notify-only alerts and default retention](../../signals-alerts/decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md)). Turning a flag off automatically is an
  enforcing guardrail and needs the owner's approval ([Guardrails change automatically and activate with approval](../../factory/decisions/0080-guardrails-change-freely-activate-with-approval.md)).
- **Low traffic is inconclusive.** A window that reads request series needs at
  least 100 requests over the whole window; fewer is `inconclusive` and names
  the count ("37 of 100"). An availability-only window is exempt.
- **Starting thresholds, one platform default for all apps, tuned after the vps
  soak.** The server-error ratio is computed from request counts over the whole
  window, with numerator and denominator recorded, and is not above the
  baseline plus 2 points; the 5 percent cap is the one `ServiceHighErrorRatio`
  uses, defined once in the recording rules, and is the only limit on a first
  release. p95 latency is not above 2 times the baseline and is refuted only
  when it is also above a floor near 250 ms; it is skipped on a first release
  with no baseline. The dark window is at least 30 minutes and the flag-proof
  window at least 60, with a tolerance for a few failed measurements.
- **The evidence signals have one owner.** The `service-observability` chart
  defines each signal once as a recording rule per service. The dashboard, the
  alert rules and the judge read those recorded series, and an evidence summary
  quotes their names, never free-typed queries.
- **A service is selected by a platform label, not by namespace.** The chart
  builds a service's namespace as `<service>--<environment>`, but #1478
  decision 13 makes the namespace a suborg with no environment in it, so one
  namespace holds several services. Evidence selects a service by a label from
  the app record, exported through kube-state-metrics' label allowlist, and
  request series by the gateway route. The old namespace key stays until the
  move (expand-contract).
- **The baseline is the service's own prior window.** It is the equal-length
  window before the release rolled out. A first release has no baseline and is
  judged against absolute limits only (the 5 percent error ratio, zero
  restarts, readiness never failing). A baseline
  that itself breaks those limits is not used.
- **Disk is evidence.** A window also requires at least 20 percent free on the
  filesystem that holds `/var/lib/rancher`, as an activation gate only, so an
  app is not activated on a node about to fill. Separately, notify-only alerts
  go through the [Forward fired Service alerts from the metrics store to Grafana's alert manager](../../signals-alerts/decisions/0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md) path: volume fill at 85 percent and a node filesystem
  critical at 90 percent. The local-path provisioner ignores a volume's
  capacity, so volume fill there is fill of the node filesystem.
- **Retention is explicit on vps.** Metrics 15 days plus a size limit near 80
  percent of the volume, logs 14 days ([Give the platform organization default dashboards, notify-only alerts and default retention](../../signals-alerts/decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md)), traces 7 days ([Give the platform organization default dashboards, notify-only alerts and default retention](../../signals-alerts/decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md)).
- **Owners read evidence from the outcome.** Grafana stays unrouted: the owner
  reads the outcome and its quoted series, and reaches Grafana by
  `kubectl port-forward` on the `kore-vps` context. A route to it belongs to the
  Gateway concept, behind its own authentication decision.

- **See also [The platform turns an app flag on under a controlled rollout](0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md).** It fixes who activates an app flag and under what exposure; this ADR fixes the evidence.

## Consequences

- The vps observability stack must be set up and proven before any flag
  activates from evidence: a scrape, loaded rules and a working datasource.
  The vps overlay layers none of local's observability values today, so
  Prometheus has no collector scrape and no platform rule file, Loki has no
  single-binary setting, Grafana has no datasource, and `k8s.cluster.name` is
  the placeholder `REQUIRED`.
- Nothing alerts on disk today: no filesystem series exists on vps.
- Quiet apps cannot confirm on request evidence from live traffic alone; a
  proof on k3d or in a preview sends its own, and a platform probe for live
  traffic is a follow-up, not v1.
- A preview app adds capacity use on one node for the length of a proof; it is
  removed when the window ends, and the capacity concept decides what admission
  refuses.
- The owner decided the flag proof, the outcome ownership, the starting
  thresholds and the `otlp-route` count on #1486; the thresholds are tuned
  after the vps soak.
- Platform flags are proven as before, by a live run or an owner waiver in
  `docs/ideas`.

## Refinement 2026-12-16: the flag service holds the state of a staged flag

Source: the owner's words "it should be api driven.. maybe even db tables like an actual service". [Feature flagging is a service with an API and database tables](../../app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md) sets the design.

This refinement replaces these lines of this ADR for a staged flag:

- The bullet "The delivery loop judges". The platform agent reads the evidence, computes the verdict and posts the stage record to the flag service. The service holds the state and writes the change. No git change carries the state.
- The bullet "No flag service". The flag service holds the state, a call changes it, and an `undo` or `return` call rolls it back. A git revert no longer rolls a staged flag back.

The lines on the outcome record stay. For a staged flag, the store of the outcome moves to the tables `stage_records` and `changes`. Boolean and platform flags keep the git record until their contract step.

Two more decisions replace lines of this ADR for a staged flag:

- [A staged flag advances only on a stage record and a return needs a return record](0288-a-staged-flag-advances-only-on-a-stage-record-and-a-return-needs-a-return-record.md)
  - The first line says a regression after activation only alerts. The second line sets the rule about series that an app pushes.
