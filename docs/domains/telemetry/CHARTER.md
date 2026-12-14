---
status: active
summary: Telemetry runs the one pipeline that carries apps' and hosts' logs, metrics and traces, the OpenTelemetry Collector behind the in-cluster receiver and the by-name route, with the node agent, the recording rules and the dashboards that read it, and the mesh's metrics identity. It never sends a signal past the Collector, never routes a host send through a port-forward, and never owns an alert rule, a contact point or the mesh's inbound capture.
last-verified: 2026-11-30
owns:
  [
    "docs/domains/telemetry/**",
    "infra/observability/agent/**",
    "infra/observability/collector/**",
    "infra/observability/operator/**",
    "infra/observability/config/files/dashboards/**",
    "infra/observability/config/files/rules/services.yaml",
    "infra/observability/config/templates/grafana-dashboards.yaml",
    "infra/observability/config/templates/istio-telemetry.yaml",
    "infra/observability/config/templates/tempo-storage.yaml",
    "infra/observability/config/tests/services.test.yaml",
    "infra/observability/config/tests/platform.test.yaml",
    "infra/observability/config/Chart.yaml",
    "infra/observability/config/values.yaml",
    "infra/observability/config/templates/prometheus-rules.yaml",
    "infra/charts/otlp-route/**",
    "infra/charts/service-observability/files/dashboard.json",
    "infra/charts/service-observability/templates/dashboards.yaml",
    "tools/kore/src/platform/otlp-*.ts",
    "tools/kore/src/platform/platform.otlp-endpoint.spec.ts",
    "tools/kore/integration/config/grafana-dashboard-sidecar.spec.ts",
    "tools/kore/integration/platform/otlp-route.spec.ts",
    "tools/kore/integration/platform/otlp-route-delivery.spec.ts",
    "tools/*/integration/contracts/telemetry/**",
  ]
---

# Telemetry

An app or a host sends its logs, metrics and traces to one place, and the
platform keeps them with the query and the correlation an operator needs.
Telemetry is the domain that runs that place: the OpenTelemetry Collector that
receives the signals, the node agent beside it, the recording rules and the
dashboards that read what arrives, the mesh's metric identity, and the by-name
route a host sends through. It decides how a signal reaches the stores and what
the stores keep for correlation. It does not decide what an alert says, who is
paged, or which traffic the mesh lets past its capture.

It is a dormant domain: it has accepted ADRs and owned code, and its open items
are the paused OBI items (#1134 to #1137) and Weaver items (#1179 to #1182). The
map ranks none of them, so it has no lane until the owner ranks the domain or one
of its items ([Dormant domains](../dormant-domains.md)).

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

- **Apps send their signals only to the Collector** (capability
  `apps-send-otlp-to-collector`). Applications send OTLP logs, metrics and traces
  to the OpenTelemetry Collector and never to a backend. The Collector enriches
  them with Kubernetes and workload identity attributes, exports metrics to
  Prometheus, logs to Loki and traces to Tempo, and Grafana is the query
  interface. Decided by
  [Make the OpenTelemetry Collector the only telemetry ingress](decisions/0010-opentelemetry-collector-ingestion.md#decision)
  (accepted).
- **The pipeline is split and its cardinality is bounded** (capability
  `telemetry-pipeline-wiring`). A gateway Collector keeps OTLP ingestion and the
  cluster metrics; a node agent DaemonSet runs the file and kubelet collection
  and forwards over OTLP to the gateway. One local chart,
  `kore-observability-config`, owns the rule file, the dashboards and the mesh
  `Telemetry` resource. Metrics pass an attribute allowlist that drops the pod
  name and UID; logs and traces keep pod identity for correlation. Decided by
  [Wire telemetry as separate pipelines with bounded cardinality](decisions/0019-telemetry-pipeline-wiring.md#decision)
  (accepted).
- **Mesh identity in metrics, and trace-to-log correlation** (capability
  `mesh-identity-in-metrics`). Prometheus scrapes ztunnel's metrics, so the
  connection series carry the source and destination principals, and a Kore Mesh
  Identity dashboard shows them. Tempo links a trace to its Loki logs by trace
  id. Decided by
  [Prove telemetry offline where possible, scrape ztunnel for mesh identity](decisions/0062-telemetry-proofs-and-mesh-identity.md#decision)
  (accepted).
- **Host senders reach OTLP by name through the route** (capability
  `host-otlp-by-name-through-otlp-route`). A host's synthetic send posts to the
  organization's OTLP name through the shared Gateway, and no host caller starts a
  port-forward to the Collector. With `otlp-route` off the send is refused, naming
  the flag. Behind `otlp-route`. Decided by
  [The OTLP port-forward is retired: host telemetry is sent by name](decisions/0146-the-otlp-port-forward-is-retired-host-telemetry-is-sent-by-name.md#decision)
  (accepted), which refines [OTLP is routed by name to the standard collector receiver behind otlp-route](decisions/0140-otlp-is-routed-by-name-to-the-standard-collector-receiver-behind-otlp-route.md).

### Not yet a capability

These rest on decisions that are not accepted, or on items with no decision, so
they are not on the capability list. A capability enters `CAPABILITIES.md` only
once an accepted ADR or a closed decision item decides it
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29).

- **Per-tenant telemetry isolation, retention and alerting**
  ([Isolate telemetry per tenant with a Grafana each and tenant-scoped queries](decisions/0050-tenant-telemetry-isolation.md),
  [Set telemetry retention per tenant and route alerts through each tenant's Grafana](decisions/0051-telemetry-retention-and-alerting.md), both
  `proposed`). Shared backends with tenant separation, and per-tenant retention
  and limits, are written as proposed. Their tenant-alert half is Signals' once
  decided.
- **Usage metering with OpenCost**
  ([Meter usage per organization with OpenCost, for visibility](decisions/0052-usage-metering-with-opencost.md), `proposed`).
  Visibility only, with no billing and no enforcement.
- **The unsampled forensic archive**
  ([Keep a forensic telemetry archive in Quickwit on the object store](decisions/0053-forensic-telemetry-archive.md), `proposed`).
  Every log record and span kept beside the hot tier.
- **The route's own mechanics**
  ([OTLP is routed by name to the standard collector receiver behind otlp-route](decisions/0140-otlp-is-routed-by-name-to-the-standard-collector-receiver-behind-otlp-route.md),
  `proposed`). The HTTPS route to the standard receiver is the mechanism the
  capability above rests on; [The OTLP port-forward is retired: host telemetry is sent by name](decisions/0146-the-otlp-port-forward-is-retired-host-telemetry-is-sent-by-name.md) is accepted and decides the host send, so
  the route's acceptance is an open question below.
- **The OBI DaemonSet and its tenant overwrite** (#1134 to #1137, paused). The
  items file the OBI facts, a pinned DaemonSet behind a flag that is off, the
  Collector's attribute overwrite and one live footprint run. No accepted ADR
  decides them.
- **The Weaver schema checks** (#1179 to #1182, paused). The pinned checker, its
  audit-only run over a captured OTLP file and the BFF's baseline capture. No
  accepted ADR decides them.
- **The agentgateway data-plane series** (#2145, `ready-for-agent`). The
  per-route recording rules the evidence set reads. No accepted ADR decides them;
  the open questions below say how they are placed.

## What it does not offer

Each line below is "not today". Each would come as a filed capability request,
unless it restates a rule cited beside it. None of the paused items above is
refused here: they stay filed.

- **An app or a host sending a signal to a backend directly.** Restates a
  decided rule: applications send only to the Collector, and a host reaches it
  by name ([Make the OpenTelemetry Collector the only telemetry ingress](decisions/0010-opentelemetry-collector-ingestion.md#decision);
  [The OTLP port-forward is retired: host telemetry is sent by name](decisions/0146-the-otlp-port-forward-is-retired-host-telemetry-is-sent-by-name.md#decision)).
- **A kubectl port-forward as a way to reach the Collector from a host.** Restates
  a decided rule: [The OTLP port-forward is retired: host telemetry is sent by name](decisions/0146-the-otlp-port-forward-is-retired-host-telemetry-is-sent-by-name.md) retires the forward, and no host caller starts one.
- **A host send past a refused route.** Restates [The OTLP port-forward is retired: host telemetry is sent by name](decisions/0146-the-otlp-port-forward-is-retired-host-telemetry-is-sent-by-name.md): with `otlp-route` off
  the send is refused, and no managed environment turns the flag on until a later
  decision does.
- **Per-tenant retention, metering and the unsampled archive.** Not offered today:
  [Isolate telemetry per tenant with a Grafana each and tenant-scoped queries](decisions/0050-tenant-telemetry-isolation.md), [Set telemetry retention per tenant and route alerts through each tenant's Grafana](decisions/0051-telemetry-retention-and-alerting.md), [Meter usage per organization with OpenCost, for visibility](decisions/0052-usage-metering-with-opencost.md) and [Keep a forensic telemetry archive in Quickwit on the object store](decisions/0053-forensic-telemetry-archive.md) are `proposed`, and their clauses are not decided here
  ([Set telemetry retention per tenant and route alerts through each tenant's Grafana](decisions/0051-telemetry-retention-and-alerting.md#decision),
  as proposed).
- **Alert rules, the notify-only path and its contact point.** Not this domain's:
  Signals and alerts owns them ([Give the platform organization default dashboards, notify-only alerts and default retention](../signals-alerts/decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md#decision)).
  The rules this domain renders are recording rules and dashboards only.
- **The mesh's inbound capture and its bypass.** Not this domain's: Mesh and
  network security decides each trade-off that lets traffic past capture
  ([Prove telemetry offline where possible, scrape ztunnel for mesh identity](decisions/0062-telemetry-proofs-and-mesh-identity.md#decision)
  names the scrape, and the bypass is #2118).
- **A decision log that keeps a secret header.** Restates a decided rule: the
  authorizer's decision records keep only the secret headers masked. Identity owns
  that log (see Next to other domains)
  ([Prove telemetry offline where possible, scrape ztunnel for mesh identity](decisions/0062-telemetry-proofs-and-mesh-identity.md#decision)).

## Next to other domains

- **Signals and alerts** owns the alert rules and the one notify-only alert path
  ([Give the platform organization default dashboards, notify-only alerts and default retention](../signals-alerts/decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md), [Forward fired Service alerts from the metrics store to Grafana's alert manager](../signals-alerts/decisions/0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md), [Service alert rules are Grafana-managed rules over the Prometheus datasource](../signals-alerts/decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md), [Platform alerts for external-dns and certificates are Grafana-managed rules](../signals-alerts/decisions/0182-platform-alerts-for-external-dns-and-certificates-are-grafana-managed-rules.md)). It reads this domain's signals. It owns
  `infra/observability/config/templates/platform-alert-rules.yaml`,
  `prometheus-disk-rules.yaml`, `files/flagged-rules/collector-health.yaml` (which
  `prometheus-rules.yaml` renders as the `platform.yaml` key only while
  `collector-health-alerts` is off, and as an empty group list once it is on) and
  `infra/charts/service-observability/templates/rules.yaml`, and this domain owns
  none of them. This domain claims the chart's `Chart.yaml`, `values.yaml`,
  `templates/prometheus-rules.yaml` and `tests/platform.test.yaml` (see Owned
  code). Signals and alerts owns the alert thresholds and the rule content inside
  them.
- **Mesh and network security** owns the scrape bypass (#2118) that lets Prometheus
  reach a meshed pod, the mesh policy beside it and the decision to enrol the
  data plane. This domain files a request there when a scrape needs to reach a
  meshed pod.
- **Identity and access** owns the OPA authorizer's decision log (the
  `opa-decision-path*` modules, and [Prove telemetry offline where possible, scrape ztunnel for mesh identity](decisions/0062-telemetry-proofs-and-mesh-identity.md)'s decision logs). The log keeps only
  the secret headers masked, so each record keeps `traceparent` and
  `x-request-id`. This domain's pipeline carries those records to Loki and finds
  them by trace id; it does not own the log or its masking.
- **Golden-path app kit** owns the BFF's OpenTelemetry agent and its pinning
  ([Run the BFF on the JVM with the Java agent and a build-time AOT cache](../golden-path/decisions/0046-bff-jvm-with-agent-and-aot-cache.md#decision)).
  The agent sends to this domain's Collector, and the pipeline behind it is this
  domain's.
- **Evidence and activation** reads the series this domain's recording rules
  produce, and decides what a proof clears ([Local proof clears a flag for every non-local environment](../evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)). It does not own the rules.
- **Names and certificates** owns the local CA and the public names; the OTLP
  route's hostname rides them. This domain owns the route chart
  (`infra/charts/otlp-route`).
- **Host and node** owns the host a host sender runs on. Its charter names
  Telemetry for host telemetry sent by name ([The OTLP port-forward is retired: host telemetry is sent by name](decisions/0146-the-otlp-port-forward-is-retired-host-telemetry-is-sent-by-name.md)) and for the vps
  observability values, which the map does not give this domain: see the open
  questions.
- **Local environment** owns `infra/environments/local/**`, including the local
  observability values (`grafana`, `loki`, `otel-agent`, `otel-collector`,
  `prometheus`, `tempo`). Its charter holds them until this domain carves them out.
  This charter does not claim them (see open questions).
- **Name serving** owns the gateway that the agentgateway data plane runs behind,
  and names this domain as owner of the agentgateway data-plane metrics (ideas
  0095 and 0096). See the open questions.
- **Data services** defines the retention policy and the retention label of a
  database's volumes. This domain's retention is the one [Set telemetry retention per tenant and route alerts through each tenant's Grafana](decisions/0051-telemetry-retention-and-alerting.md) proposes, and it
  is a different term (see the open questions).

## Invariants

- **Apps send OTLP only to the Collector.** Applications never send a log,
  metric or trace directly to a backend
  ([Make the OpenTelemetry Collector the only telemetry ingress](decisions/0010-opentelemetry-collector-ingestion.md#decision);
  [AGENTS.md](../../principles/platform/README.md), One owner per resource).
- **The Collector exports each signal to its store.** Metrics go to Prometheus,
  logs to Loki and traces to Tempo, and Grafana is the correlated query interface
  ([Make the OpenTelemetry Collector the only telemetry ingress](decisions/0010-opentelemetry-collector-ingestion.md#decision)).
- **One owner per file in the observability chart.** The local chart
  `kore-observability-config` owns the rule file, the dashboards and the mesh
  `Telemetry` resource, and each file has one owner
  ([Wire telemetry as separate pipelines with bounded cardinality](decisions/0019-telemetry-pipeline-wiring.md#decision);
  [AGENTS.md](../../principles/platform/README.md), One owner per resource). The alert
  rules inside that file are Signals' (see Next to other domains).
- **Metrics pass an allowlist, and logs and traces keep pod identity.** Metric
  attributes pass the allowlist, which excludes the pod name and UID, and only
  metrics are filtered that way
  ([Wire telemetry as separate pipelines with bounded cardinality](decisions/0019-telemetry-pipeline-wiring.md#decision)).
- **Mesh identity is the one non-OTLP metric source.** Platform components are
  not applications, so the scrape of ztunnel's metrics does not break the
  apps-to-Collector rule
  ([Prove telemetry offline where possible, scrape ztunnel for mesh identity](decisions/0062-telemetry-proofs-and-mesh-identity.md#decision)).
- **Correlation is by trace id.** Tempo links a trace to its Loki logs filtered by
  trace id. The authorizer's decision records keep `traceparent` and
  `x-request-id`, so the same query finds them; Identity owns those records (see
  Next to other domains)
  ([Prove telemetry offline where possible, scrape ztunnel for mesh identity](decisions/0062-telemetry-proofs-and-mesh-identity.md#decision)).
- **Host senders post by name through the route, never a forward.** No host caller
  starts a port-forward to the Collector, and a send with `otlp-route` off is
  refused, naming the flag
  ([The OTLP port-forward is retired: host telemetry is sent by name](decisions/0146-the-otlp-port-forward-is-retired-host-telemetry-is-sent-by-name.md#decision)).
- **A flag guarding this domain goes live only by activation.** `otlp-route` is
  off wherever no recorded outcome turns it on, and only `harness flag activate`
  turns it on, after a recorded live outcome for that flag and environment
  ([Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision);
  [AGENTS.md](../../principles/platform/README.md), A change activates in stages, each on proof).
- **Pinned versions.** The Collector, the node agent, the charts and the
  dashboards use exact versions
  ([Platform principles](../../principles/platform/README.md), Pin everything).
- **Every mutation names its environment and context.** `kore` applies a
  telemetry release to the configured context of the named environment, never the
  current one ([Safety principles](../../principles/safety/README.md), Read-only by default,
  explicit to mutate).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them. Each glob
is one the context map's Code line gives this domain, or this domain's own folder
or contract tests, except four specs. The map's Code line names no spec, so these
four go beyond it: `tools/kore/src/platform/platform.otlp-endpoint.spec.ts`,
`tools/kore/integration/platform/otlp-route.spec.ts`,
`tools/kore/integration/platform/otlp-route-delivery.spec.ts` and
`tools/kore/integration/config/grafana-dashboard-sidecar.spec.ts`. Each tests a
module the Code line does give this domain (the OTLP endpoint, the route chart
and the dashboard sidecar), and a spec goes with the module it tests. The vps
observability values' spec is not claimed, because its tree is not in the Code
line. Matching has no negation, so where another charter holds part of a tree,
this charter lists its own files one by one.

- `docs/domains/telemetry/**`: this folder.
- `infra/observability/agent/**`, `collector/**` and `operator/**`: the node
  agent's values, the gateway Collector's values and the operator's values.
- `infra/observability/config/files/dashboards/**`: the dashboards, including the
  mesh identity dashboard (`mesh-identity.json`) and the reference dashboard.
- `infra/observability/config/files/rules/services.yaml`: the `kore:` recording
  rules the evidence set reads.
- `infra/observability/config/templates/grafana-dashboards.yaml`,
  `istio-telemetry.yaml`, `tempo-storage.yaml`: the dashboards' ConfigMap, the
  mesh `Telemetry` resource and the trace store.
- `infra/observability/config/tests/services.test.yaml`: the test of the recording
  rules.
- `infra/observability/config/Chart.yaml` and `values.yaml`: the chart's metadata
  and its values. The values hold this domain's trace sampling rate and the disk
  alert thresholds, which Signals and alerts owns (issue #1516, [Give the platform organization default dashboards, notify-only alerts and default retention](../signals-alerts/decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md)).
- `infra/observability/config/templates/prometheus-rules.yaml`: the ConfigMap that
  mounts every file in `files/rules/` and reads `files/flagged-rules/collector-health.yaml`
  for its `platform.yaml` key (the file while `collector-health-alerts` is off, an
  empty group list once it is on), so it carries this domain's recording rules and
  Signals' alert rules. Signals' charter disclaims it, so it has one owner.
- `infra/observability/config/tests/platform.test.yaml`: the test of the platform
  rule file. Signals and alerts owns the alert rules it checks and their
  thresholds; this domain claims the test file, because no other charter does and
  the map gives the tree to this domain.
- `infra/charts/otlp-route/**`: the route chart.
- `infra/charts/service-observability/files/dashboard.json` and
  `templates/dashboards.yaml`: the dashboards. Its `rules.yaml` is Signals'.
- `tools/kore/src/platform/otlp-*.ts` and `platform.otlp-endpoint.spec.ts`: the
  OTLP name and send modules and the endpoint's spec.
- `tools/kore/integration/platform/otlp-route.spec.ts`,
  `otlp-route-delivery.spec.ts` and `tools/kore/integration/config/grafana-dashboard-sidecar.spec.ts`:
  the route's and the dashboards' integration specs.
- `tools/*/integration/contracts/telemetry/**`: the contract tests this domain
  writes as a requester ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).

- Not claimed, each named by the file:
  - `infra/observability/config/templates/platform-alert-rules.yaml`,
    `prometheus-disk-rules.yaml` and `files/flagged-rules/collector-health.yaml`: Signals and
    alerts'.
  - `infra/charts/service-observability/templates/rules.yaml`: Signals and
    alerts'.
  - `infra/environments/local/**`, including the local observability values:
    Local environment's.
  - `tools/kore/integration/config/prometheus-disk-alerts-flag.spec.ts` and
    `vps-disk-alert-rules.spec.ts`: Signals and alerts'.
  - `infra/charts/platform-config/templates/mesh-policy.yaml` and the mesh's
    inbound capture: Mesh and network security's.
  - `infra/charts/service-observability/Chart.yaml`, `values.yaml` and
    `values.schema.json`: Signals and alerts'. They hold the Service alert group
    settings and the alert destination, which its rules read; this domain's Code
    line names only the dashboards in that chart.

## Capability requests

Telemetry files requests against:

- **Mesh and network security:** the scrape bypass that lets Prometheus reach a
  meshed pod ([Prove telemetry offline where possible, scrape ztunnel for mesh identity](decisions/0062-telemetry-proofs-and-mesh-identity.md); #2118). The map's row is `telemetry | mesh-security
(ADR 0062)`.

Requests filed against Telemetry, per the context map and the open issues:

- **Golden-path app kit:** the pipeline the BFF's OpenTelemetry agent sends to
  ([Run the BFF on the JVM with the Java agent and a build-time AOT cache](../golden-path/decisions/0046-bff-jvm-with-agent-and-aot-cache.md)).
- **Evidence and activation:** the evidence set's series, which the recording
  rules produce (the map's row is `evidence-activation | telemetry (the evidence
set)`, and #2145 carries the request series).
- **Signals and alerts:** the signals its alert rules read (the map's row is
  `signals-alerts | telemetry (the signals alerts read)`).

No new request was found while drafting this charter, beyond the map's rows and
the requests above.

## Open questions

- **Does the local observability values' handover move to Telemetry?** The local
  environment charter holds `grafana`, `loki`, `otel-agent`, `otel-collector`,
  `prometheus` and `tempo` under `infra/environments/local/**` until this domain
  carves them out. The map gives that tree to Local environment, so this charter
  does not claim them. Moving them is a change of resource owner, so it goes to the
  owner as an [Product scope and architecture reach the owner as researched, challenged briefs](../../decisions/0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md) brief.
- **Which vps observability values and specs are this domain's?** Host and node's
  charter names Telemetry for the vps observability values and for
  `vps-observability-values.spec.ts`. Neither is in the map's Code line, so this
  charter does not claim them. The owner decides, through the same kind of brief.
- **Who places the agentgateway data-plane series?** Name serving's charter names
  Telemetry for the agentgateway data-plane metrics, their scrape, the spec
  `platform.agentgateway-data-plane-metrics.spec.ts`, the chart spec
  `agentgateway-data-plane-metrics-chart.spec.ts` and
  `docs/operations/agentgateway-data-plane-series.md`. None is in the map's Code
  line, and no accepted ADR decides the series. #2145 carries `product-telemetry`,
  and the map's Telemetry row does not list it. The map's owner decides whether the
  row lists it and these files move here.
- **Who owns the service-probes chart?** #1237, #1243 and #1244 carry
  `product-telemetry`, and they add a Blackbox Exporter chart, its probe targets
  and a live proof. No domain's Code line gives the chart to anyone. Signals and
  alerts' charter names the probe-failure alert on those probes, so the label is
  not corrected here. The owner or #2285 places them.
- **Is [OTLP is routed by name to the standard collector receiver behind otlp-route](decisions/0140-otlp-is-routed-by-name-to-the-standard-collector-receiver-behind-otlp-route.md) accepted?** The HTTPS route to the standard receiver is `proposed`,
  and [The OTLP port-forward is retired: host telemetry is sent by name](decisions/0146-the-otlp-port-forward-is-retired-host-telemetry-is-sent-by-name.md) is accepted on top of it. When [OTLP is routed by name to the standard collector receiver behind otlp-route](decisions/0140-otlp-is-routed-by-name-to-the-standard-collector-receiver-behind-otlp-route.md) is accepted, the route
  capability may split from the host send.
- **Are [Isolate telemetry per tenant with a Grafana each and tenant-scoped queries](decisions/0050-tenant-telemetry-isolation.md), [Set telemetry retention per tenant and route alerts through each tenant's Grafana](decisions/0051-telemetry-retention-and-alerting.md), [Meter usage per organization with OpenCost, for visibility](decisions/0052-usage-metering-with-opencost.md) and [Keep a forensic telemetry archive in Quickwit on the object store](decisions/0053-forensic-telemetry-archive.md) accepted?** They are `proposed`, and their clauses are
  not decided by this charter. If one is accepted, its clauses become a capability
  here.
- **Which homonym and shared-term pairs go on the context map's list (#2573)?**
  The map's list does not name these, and this charter does not claim them as
  listed:
  - _proof_: an Evidence and activation **Proof** (a [proof run](../flags.md) that clears a flag)
    and a Telemetry proof (an offline or opt-in spec that proves the pipeline,
    [Prove telemetry offline where possible, scrape ztunnel for mesh identity](decisions/0062-telemetry-proofs-and-mesh-identity.md)). The glossary's **Telemetry proof** takes the second sense.
  - _tenant_: a Suborg tenancy **Tenant** and **Tenant root**, which [Isolate telemetry per tenant with a Grafana each and tenant-scoped queries](decisions/0050-tenant-telemetry-isolation.md) uses
    in the same sense. This is a shared-term candidate, not a homonym.
  - _retention_: a Data services **Retention policy** and this domain's retention
    under [Set telemetry retention per tenant and route alerts through each tenant's Grafana](decisions/0051-telemetry-retention-and-alerting.md) (proposed). The senses differ, and the term is not shared.
  - _signal_: the signals Signals and alerts reads, which this charter uses in the
    same sense. A shared-term candidate.
    Nothing is merged or filed here. #2573 decides which pairs the map lists.
- **The `product-telemetry` labels on this domain's issues.** #2332 and #2441 carry
  the label and belong here. #2145 belongs here (see above). OBI and Weaver,
  #1134 to #1137 and #1179 to #1182, carry it and stay here. The four service-probes
  issues are the open question above.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[Make the OpenTelemetry Collector the only telemetry ingress](decisions/0010-opentelemetry-collector-ingestion.md),
[Wire telemetry as separate pipelines with bounded cardinality](decisions/0019-telemetry-pipeline-wiring.md),
[Prove telemetry offline where possible, scrape ztunnel for mesh identity](decisions/0062-telemetry-proofs-and-mesh-identity.md) and
[The OTLP port-forward is retired: host telemetry is sent by name](decisions/0146-the-otlp-port-forward-is-retired-host-telemetry-is-sent-by-name.md)
(`accepted`), and
[Isolate telemetry per tenant with a Grafana each and tenant-scoped queries](decisions/0050-tenant-telemetry-isolation.md),
[Set telemetry retention per tenant and route alerts through each tenant's Grafana](decisions/0051-telemetry-retention-and-alerting.md),
[Meter usage per organization with OpenCost, for visibility](decisions/0052-usage-metering-with-opencost.md),
[Keep a forensic telemetry archive in Quickwit on the object store](decisions/0053-forensic-telemetry-archive.md) and
[OTLP is routed by name to the standard collector receiver behind otlp-route](decisions/0140-otlp-is-routed-by-name-to-the-standard-collector-receiver-behind-otlp-route.md)
(`proposed`). They stay where they are until
[#2441](https://github.com/corekraft/kore/issues/2441) moves them into
`decisions/` here, so the links above name their current paths.

## Challenger sign-off

Pending. The lead runs the challenger from another product once this pull
request is green, and the sign-off is recorded on the pull request.
