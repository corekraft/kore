# agentgateway data-plane series and the service key

Finding for [#1514](https://github.com/corekraft/kore/issues/1514), under
[#1510](https://github.com/corekraft/kore/issues/1510) and [The platform turns an app flag on from evidence it collected itself](../domains/evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md). It answers
which agentgateway data-plane series give request count, error ratio and
latency per service or route, and whether any carries the service key.

**Status: the live run found the series and their labels, and the Prometheus
scrape failed. The repository now carries the scrape fix behind two flags:
`agentgateway-data-plane-metrics` (the scrape annotations) and
`agentgateway-data-plane-scrape-bypass` (the ambient capture bypass, which
renders only with the metrics flag on). The fix is unverified until the
coordinator reruns the live proof after merge.** Each claim the live run did not check is
marked **unverified**. The coordinator runs the queries in "Live query" and
records the answers in "Live result" before the evidence set grows past
availability ([The platform turns an app flag on from evidence it collected itself](../domains/evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md)).

## Verified in the repository

- The agentgateway chart and its CRDs are pinned at v1.7.0 from
  `oci://cr.agentgateway.dev/charts` (`infra/catalog/components.yaml`,
  `infra/catalog/compatibility.md`). The controller and proxy images are pinned
  by digest in `infra/environments/common/values/agentgateway.yaml`.
- Istio is pinned at 1.31.4 in ambient profile (`infra/catalog/compatibility.md`).
  Ztunnel keeps identity and mTLS for enrolled workloads.
- The flag `ingress-agentgateway` is on in `local` and off in `vps` and
  `managed-example` (`infra/environments/*/environment.yaml`). The flag
  `agentgateway-mesh-enrollment` is on in `local`, so the data-plane pod is an
  ambient workload there.
- The platform Gateway is `kore-gateway` in namespace `kore-system`, with
  GatewayClass `agentgateway` when the flag is on
  (`infra/charts/platform-config/templates/gateway.yaml`). agentgateway
  generates the data-plane pod for that Gateway, copies its infrastructure
  labels and annotations onto it, and runs it under a ServiceAccount named after
  the Gateway. So the data plane lives in `kore-system`, not in
  `agentgateway-system`, which holds only the controller.
- `kore-system` has a STRICT default PeerAuthentication, a default-deny
  AuthorizationPolicy, and an ALLOW policy for the Gateway's listener port only;
  the listener port alone is PERMISSIVE (`infra/charts/platform-config/templates/mesh-policy.yaml`).
- Each golden-path service's HTTPRoute is named `<service>-shared` on the shared
  route (see the live result below), and parented on a Gateway
  (`infra/charts/golden-path-workload/templates/ingress.yaml`).
- [The platform turns an app flag on from evidence it collected itself](../domains/evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) picks request series "by the gateway route" and the service "by a
  label from the app record". No such label exists yet.

## The data-plane scrape and its fix (#1514)

The scrape is the chart's own pod scrape, switched on by annotations on the
data-plane pods. Nothing changes in the Prometheus values.

- The flags are `agentgateway-data-plane-metrics` and
  `agentgateway-data-plane-scrape-bypass`, declared in the three overlays and
  **off in all of them** (`infra/environments/*/environment.yaml`, the manifest
  `infra/catalog/flags.yaml`). The bypass flag requires the metrics flag in the
  manifest, so it turns on only after it. Each turns on only through
  `harness flag activate`, after a recorded live outcome ([A change activates in stages, each on proof](../principles/platform/change-activates-in-stages.md)).
- With the metrics flag on and the GatewayClass `agentgateway`, the Gateway's
  `spec.infrastructure.annotations` carry `prometheus.io/scrape: "true"` and
  `prometheus.io/port: "15020"`, and agentgateway copies them onto the
  data-plane pods. This is the chart's default pod scrape, verified live
  (below). It follows the metrics flag alone.
- With the scrape-bypass flag also on, the same annotation block carries
  `ambient.istio.io/bypass-inbound-capture: "true"`, the ambient fix (see the
  next section). The bypass renders only when **both** flags are on: with the
  metrics flag off, or with the Istio class, it is absent, whatever the bypass
  flag says.
- Turning on the metrics flag alone is the state the live run showed: the
  scrape annotations are present and the scrape fails with EOF. The bypass flag
  is the part that carries the security trade-off below, so it turns on
  separately and only after its own live outcome.

  The template is `infra/charts/platform-config/templates/gateway.yaml`, helpers
  `platform-config.agentgatewayMetrics` and
  `platform-config.agentgatewayScrapeBypass` in `_helpers.tpl`. The render spec
  is `tools/kore/integration/config/agentgateway-data-plane-metrics-chart.spec.ts`.

### Why the scrape failed, and the chosen fix

The live run showed the scrape fails with `Get "http://<pod>:15020/metrics": EOF`
on the ambient-enrolled data-plane pods (`ambient.istio.io/redirection: enabled`).
The cause is **unverified**. The likely cause is ambient's inbound capture of the
pod, together with `kore-system`'s STRICT default and its default-deny policy,
neither of which covers port 15020 for a plaintext scrape from Prometheus. The
fix below does not depend on which of the two it is.

Istio 1.31.4 offers these options (its annotations reference and ambient docs):

- **Chosen: `ambient.istio.io/bypass-inbound-capture: "true"` on the pod.** Istio
  describes it as alpha and "when specified on a Pod enrolled in ambient mesh,
  only outbound traffic will be captured", meant for workloads that "only receive
  traffic from out-of-the-mesh clients, such as third party ingress controllers".
  The gateway is that kind of workload. It is the smallest change: one annotation
  in the existing block, under the existing flag, with no new resource.
- Not chosen: `traffic.sidecar.istio.io/excludeInboundPorts`, which a sidecar
  reads. Ambient has no per-port inbound exclusion in 1.31.
- Not chosen: a port-level PERMISSIVE PeerAuthentication for 15020 in
  `kore-gateway-listener`. The ambient docs say ztunnel supports peer
  authentication but do not document port-level modes for ambient. It would also
  need an ALLOW AuthorizationPolicy for 15020, because `default-deny` applies.
  Two new resources, both unverified in ambient.
- Not chosen: scrape through the mesh, by enrolling the `observability` namespace
  or the Prometheus pod in ambient. That changes another chart's namespace and is
  not behind this flag.

**Trade-off the judge and the coordinator must accept before the scrape-bypass
flag turns on.** The trade-off has its own flag, `agentgateway-data-plane-scrape-bypass`
(issue 2118), so it is decided and turned on separately from the metrics flag.
With the bypass, ztunnel stops capturing inbound traffic to the gateway pod, so
`kore-system`'s STRICT default, its default-deny and the Gateway's allow-listener
policy no longer gate the pod's inbound, on any of its ports. Outbound traffic
from the gateway to its backends stays captured. The gateway's TLS termination
and routing are unchanged. Before the flag turns on, in-mesh callers of the
gateway must be checked: none is known in this repository, and Istio's own
guidance says the annotation is for out-of-mesh callers only. Both points are
**unverified** until the live run.

The bypass flag is declared false in every overlay and requires the metrics
flag in `infra/catalog/flags.yaml`. With the metrics flag off, the bypass does not
render even if its own flag is on, so it is never on without the scrape it serves.

**Unverified until the live run:**

- that the bypass lets the plaintext scrape reach `/metrics` on port 15020;
- that the policies in `kore-system` stop gating the gateway pod's inbound, as
  described above;
- that the bypass annotation is copied to the pod, as the scrape annotations were
  (the same copy path, so likely).

Verified by the live run (writer comment on #1514, origin/main `7fedd2de`,
agentgateway v1.7.0, flag on in a throwaway overlay copy):

- both data-plane pods carry `prometheus.io/scrape: "true"`,
  `prometheus.io/port: "15020"` and `prometheus.io/path: /metrics`, and declare
  a container port named `metrics` on 15020, so the annotation copy and the port
  are right;
- `up{job="kubernetes-pods"}` is 0 for both pods, so the default job selects
  them; the scrape error is the EOF above.

## The double scrape, and the per-route rules (#2118, #2145)

With both data-plane flags on, every data-plane series is scraped **twice**.
agentgateway copies the Gateway's scrape annotations onto the `kore-gateway`
Service as well as onto the pod, so Prometheus scrapes the same `/metrics` as
`job="kubernetes-pods"` (the pod) and as `job="kubernetes-service-endpoints"`
(the Service). The live run of #2118 showed it: six requests counted as twelve
in an unfiltered `sum`. The service-endpoints copy also carries
`service="kore-gateway"`, the scrape target's Service, which collides with the
derived `service` label of the query below.

**Every query on these series filters on `job="kubernetes-pods"`.** An
unfiltered query double-counts.

The per-route recording rules (`infra/observability/config/files/flagged-rules/agentgateway-data-plane.yaml`)
select the pod job only and are rendered only while `agentgateway-pod-scrape-rules`
is on, which requires `agentgateway-data-plane-metrics` and is off in every overlay.
With the flag off the rule file is empty and no rule renders.

- `kore:route_requests_rate5m`: request rate per route, from `agentgateway_requests_total`.
- `kore:route_error_ratio_5m`: the 5xx share of the request rate per route.
- `kore:route_latency_p95_5m`: p95 latency per route, from
  `agentgateway_request_duration_seconds_bucket`.

They key the route, not the service: the service derivation below still applies
to them.

## Series from the live run

The data plane's `/metrics` on port 15020 serves these series (verified live):

- `agentgateway_requests_total` (counter): request count, the source of the
  error ratio.
- `agentgateway_request_duration_seconds_{bucket,sum,count}` (histogram): latency.
- `agentgateway_response_bytes_total`, `agentgateway_downstream_connections_total`,
  `agentgateway_requests_shed_total`, plus build, cgroup and config series.

After a few requests through the gateway, the request series carry these labels:
`backend`, `protocol`, `method`, `status`, `reason`, `bind`, `gateway`,
`listener`, `route`, `route_rule`. **None carries a `service` label.**

Observed values:

- `route` is `<namespace>/<HTTPRoute name>`, for example
  `delivery-probe--local/delivery-probe-shared`,
  `golden-path-example--local/golden-path-example-shared`, `keycloak/keycloak`.
  The shared-route HTTPRoute is named `<service>-shared`.
- `backend` is the Kubernetes Service's FQDN and port, for example
  `delivery-probe-frontend.delivery-probe--local.svc.cluster.local:80`.
- `route_rule` is `unknown`. TCP routes (registry) show `method` and `status`
  as `unknown`.

The "Candidate series" table in earlier revisions named series from recall. The
names above replace it; `agentgateway_tcp_*` was not seen in the run and stays
unknown.

## What carries the service key

**The live run: no series carries a service label. Two labels name the service
by convention, so the service key is derivable but not emitted.** That is
outcome 2 of the three below, with a derivation:

1. **`route` carries the service name.** Not as observed. `route` carries the
   namespace and the HTTPRoute name, and the shared route's name is
   `<service>-shared`.
2. **`route` carries a value that is not the service, and the service is
   derivable from it.** This is the observed case. Stripping the namespace and
   the `-shared` suffix from `route` gives the service key for shared-route
   services. A recording rule that keeps `route` as it is keys the route, not
   the service; the rule must apply the derivation below to key the service.
3. **No series carries any service-identifying label.** Not the case: `route`
   and `backend` both carry the name.

Two derivations, and they disagree for the same app in the run. From `route`,
`delivery-probe-shared` gives `delivery-probe`. From `backend`,
`delivery-probe-frontend` is the Kubernetes Service. So the service key cannot
be read from either label's name alone. [The platform turns an app flag on from evidence it collected itself](../domains/evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) names the app record as the
source of the service key; the next ticket picks which label the app record maps
to the service. Until then the evidence set stays availability, restarts and
readiness ([The platform turns an app flag on from evidence it collected itself](../domains/evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md)), and the service-keyed series are **unverified**.

The derivation the live query below uses, in PromQL:

```
label_replace(agentgateway_requests_total{job="kubernetes-pods"}, "service", "$1", "route", "^[^/]+/(.+)-shared$")
```

Every series in a query filters on `job="kubernetes-pods"`, as the section
"The double scrape" explains.

It keys the service only for shared-route services; a route without the
`-shared` suffix does not match and gets no `service` label.

## Live query (coordinator, after merge)

Do not run this on kore-agents. Live runs happen only on kore-vps (the 2026-12-08 refinement of [Live proofs run on kore-vps, top cross-domain products first](../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md)). This run waits, and the coordinator does not run it.

Read-only except for the flag turn-on in step 0. Use the configured context
`k3d-kore-local`, never the current one (`infra/environments/local/environment.yaml`).
Run one step at a time.

0. **Turn the scrape and its bypass on for the proof, without touching the tracked overlay.**
   Both flags are off in `infra/environments/local/environment.yaml`. Set
   `agentgateway-data-plane-metrics` and `agentgateway-data-plane-scrape-bypass`
   both to `true` in a scratch copy of the local overlay (a worktree copy, never
   the tracked file), and apply it the way the proof scripts do. The proof needs
   both: the metrics flag alone renders the scrape without the bypass, and the
   scrape fails with EOF. Record the outcome on each flag's idea (docs/ideas
   0095 for the metrics flag, 0096 for the bypass flag). Only then
   `harness flag activate` turns each on in the tracked overlay.

1. **Do the data-plane pods carry the annotations, including the bypass, and which ports do they declare?**

   ```sh
   kubectl --context k3d-kore-local -n kore-system get pods \
     -l gateway.networking.k8s.io/gateway-name=kore-gateway \
     -o jsonpath='{range .items[*]}{.metadata.name}{"\n"}{.metadata.annotations}{"\n"}{range .spec.containers[*].ports[*]}  {.name} {.containerPort}{"\n"}{end}{end}'
   ```

   Expect `ambient.istio.io/bypass-inbound-capture: "true"` beside the
   `prometheus.io/*` annotations. If it is absent, the infrastructure annotation
   was not copied: record that and stop. Labels are `kubectl get pods --show-labels`
   in the same namespace.

2. **Does the data plane serve `/metrics` on 15020, and which series does it emit?**

   ```sh
   kubectl --context k3d-kore-local -n kore-system port-forward pod/POD 15020:15020
   curl -s http://127.0.0.1:15020/metrics | grep -v '^#' | sed -E 's/[{ ].*//' | sort | uniq -c
   curl -s http://127.0.0.1:15020/metrics | grep '^agentgateway_requests_total' | head -5
   ```

   `POD` is one pod from step 1. If `15020` refuses, the port is wrong: list the
   container ports from step 1 and record the port that serves `/metrics`.

3. **Does Prometheus scrape the data-plane pods now?** This is the check the
   bypass must pass. Forward the Prometheus server and query its API:

   ```sh
   kubectl --context k3d-kore-local -n observability port-forward svc/prometheus-server 9090:80
   curl -sG http://127.0.0.1:9090/api/v1/query --data-urlencode 'query=up{job="kubernetes-pods"}'
   curl -sG http://127.0.0.1:9090/api/v1/query --data-urlencode 'query=count by (__name__) ({__name__=~"agentgateway.*", job="kubernetes-pods"})'
   curl -s 'http://127.0.0.1:9090/api/v1/targets?state=active'
   ```

   The data-plane pods must show `up` 1. If `up` is still 0, the
   `lastError` of the target in the third query is the answer (an EOF means the
   bypass did not reach the pod). The label name that separates the data plane
   from other pods (for example `kubernetes_namespace`) is a chart detail,
   unverified here: read it from the first result.

4. **After traffic, which label carries the route and the service?** Send a few
   requests through the gateway to one golden-path service, wait one scrape
   interval, then:

   ```sh
   curl -sG http://127.0.0.1:9090/api/v1/query --data-urlencode 'query=sum by (route, status) (agentgateway_requests_total{job="kubernetes-pods"})'
   curl -sG http://127.0.0.1:9090/api/v1/query --data-urlencode 'query=sum by (backend, status) (agentgateway_requests_total{job="kubernetes-pods"})'
   curl -sG http://127.0.0.1:9090/api/v1/query --data-urlencode 'query=sum by (service, status) (label_replace(agentgateway_requests_total{job="kubernetes-pods"}, "service", "$1", "route", "^[^/]+/(.+)-shared$"))'
   ```

   Record whether `route` and `backend` still carry the names above, and whether
   the derived `service` matches the Service the request went to. A
   recording rule on `route` alone keys the route; the derivation in the third
   query keys the service for shared routes only.

## Live result

Run 1, live-proof-combined2 (writer comment on #1514, origin/main `7fedd2de`,
v0.27.0 locks, flag on in a throwaway overlay copy, before the bypass): the
annotations, the port and the series were confirmed; no series carries a
`service` label; `route` and `backend` carry the names above; `up` is 0 with the
EOF scrape error. Not a pass for AC 2 (Prometheus scrapes the data plane).
Outcome recorded for the flag: none, and the flag is not activated.

Run 2 (the fix with both flags on, the coordinator's rerun after merge): **not yet
run.** The coordinator records, for each step: the command, the output that matters
(annotations, ports, series names, labels, `up`, the `route` and `backend`
values, the derived `service`), the outcome, and the commit it ran against. The
recorded proof is on the issue ([An outcome issue closes on recorded proof, not on merge](../decisions/0097-an-outcome-issue-closes-on-recorded-proof-not-on-merge.md)) before #1514 closes, and the flag is
activated only after that outcome is recorded.
