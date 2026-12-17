---
status: active
summary: The capabilities Telemetry offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; apps' OTLP path, the pipeline's wiring, the mesh's metric identity and the host's by-name route are decided by accepted "Make the OpenTelemetry Collector the only telemetry ingress", "Wire telemetry as separate pipelines with bounded cardinality", "Prove telemetry offline where possible, scrape ztunnel for mesh identity" and "The OTLP port-forward is retired: host telemetry is sent by name", and the proposed ADRs, the agentgateway data-plane series and the paused OBI and Weaver items are not yet capabilities.
last-verified: 2026-11-30
capabilities:
  [
    {
      id: apps-send-otlp-to-collector,
      title: "Applications send their logs, metrics and traces only to the OpenTelemetry Collector, which exports each to its store",
      status: decided,
      flag: none,
      flag-reason: "No flag in infra/catalog/flags.yaml names the in-cluster pipeline; pods reach the Collector by its Service, and the route that reaches it from outside is behind otlp-route (“Make the OpenTelemetry Collector the only telemetry ingress”, “The OTLP port-forward is retired: host telemetry is sent by name”)",
      products: [telemetry, golden-path],
      items: [],
      decided-by: [10],
      environments: {},
    },
    {
      id: telemetry-pipeline-wiring,
      title: "The pipeline is a gateway Collector and a node agent, its rules and dashboards come from one local chart, and metric attributes pass an allowlist",
      status: decided,
      flag: none,
      flag-reason: "No flag in infra/catalog/flags.yaml names the pipeline; “Wire telemetry as separate pipelines with bounded cardinality” wires it as a release of the observability phase, not behind a flag",
      products: [telemetry, signals-alerts, evidence-activation],
      items: [],
      decided-by: [19],
      environments: {},
    },
    {
      id: mesh-identity-in-metrics,
      title: "Prometheus reads each mesh connection's source and destination principal from ztunnel, and a trace links to its logs by trace id",
      status: decided,
      flag: none,
      flag-reason: "The mesh identity series ride the chart's default pod scrape, which no flag in infra/catalog/flags.yaml names (“Prove telemetry offline where possible, scrape ztunnel for mesh identity”)",
      products: [telemetry],
      items: [],
      decided-by: [62],
      environments: {},
    },
    {
      id: host-otlp-by-name-through-otlp-route,
      title: "A host sends its telemetry to the organization's OTLP name through the route, with no port-forward, and is refused with the flag off",
      status: decided,
      flag: otlp-route,
      products: [telemetry],
      items: [],
      decided-by: [146],
      environments: { local: "idea 0071" },
    },
  ]
---

# Telemetry capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## apps-send-otlp-to-collector

Applications send their logs, metrics and traces to the OpenTelemetry Collector
and never to a backend. The Collector enriches them and exports metrics to
Prometheus, logs to Loki and traces to Tempo.

- **Decided by**
  [Make the OpenTelemetry Collector the only telemetry ingress](decisions/0010-opentelemetry-collector-ingestion.md#decision)
  (accepted): "Applications send OTLP logs, metrics, and traces only to the
  OpenTelemetry Collector, never directly to a backend".
- **Flag:** none. No flag in `infra/catalog/flags.yaml` names the in-cluster
  pipeline. The route that reaches it from outside is behind `otlp-route`, which
  is a different capability.
- **Products:** Telemetry itself; Golden-path app kit, whose BFF's OpenTelemetry
  agent sends to the Collector ([Run the BFF on the JVM with the Java agent and a build-time AOT cache](../golden-path/decisions/0046-bff-jvm-with-agent-and-aot-cache.md), a request filed against this domain).
- **Items:** none open.
- **Environments:** none recorded. No activation evidence is filed for it; the
  pipeline runs in local as part of the platform.

## telemetry-pipeline-wiring

A gateway Collector keeps OTLP ingestion and the cluster metrics, and a node agent
runs the file and kubelet collection and forwards over OTLP. One local chart owns
the rules and the dashboards, and metric attributes pass an allowlist.

- **Decided by**
  [Wire telemetry as separate pipelines with bounded cardinality](decisions/0019-telemetry-pipeline-wiring.md#decision)
  (accepted): "One owner per file", "Two Collectors, separate pipelines", and
  "Cardinality".
- **Flag:** none. No flag in `infra/catalog/flags.yaml` names the pipeline.
- **Products:** Telemetry itself; Signals and alerts, which reads the signals this
  pipeline carries (the map's row); Evidence and activation, whose evidence set the
  recording rules produce (the map's row).
- **Items:** none open. [Record agentgateway data-plane evidence from the pod scrape only, not the duplicate service scrape](https://github.com/corekraft/kore/issues/2145)
  is closed, and it is not an item here, because no accepted ADR decides the series.
  It is listed under [not yet a capability](#not-yet-a-capability).
- **Environments:** none recorded.

## mesh-identity-in-metrics

Prometheus scrapes ztunnel's metrics, so the mesh connection series carry the
source and destination principal, and a dashboard shows them. Tempo links a trace
to its Loki logs filtered by trace id.

- **Decided by**
  [Prove telemetry offline where possible, scrape ztunnel for mesh identity](decisions/0062-telemetry-proofs-and-mesh-identity.md#decision)
  (accepted): "Mesh identity is the one non-OTLP metric source", and "Correlation
  is a datasource link".
- **Flag:** none. The series ride the chart's default pod scrape, which no flag in
  `infra/catalog/flags.yaml` names.
- **Products:** Telemetry itself. Mesh and network security owns the scrape bypass
  this capability needs (#2118), and it files no request against this domain.
- **Items:** none open. The Telemetry proofs [Prove telemetry offline where possible, scrape ztunnel for mesh identity](decisions/0062-telemetry-proofs-and-mesh-identity.md) names are offline specs and
  one opt-in live spec, not items here.
- **Environments:** none recorded.

## host-otlp-by-name-through-otlp-route

A host sender posts its synthetic telemetry to the organization's OTLP name
through the shared Gateway. No host caller starts a port-forward to the Collector,
and with `otlp-route` off the send is refused, naming the flag.

- **Decided by**
  [The OTLP port-forward is retired: host telemetry is sent by name](decisions/0146-the-otlp-port-forward-is-retired-host-telemetry-is-sent-by-name.md#decision)
  (accepted): "Host senders post by name", and "With `otlp-route` off, the send is
  refused". It refines [Prove telemetry offline where possible, scrape ztunnel for mesh identity](decisions/0062-telemetry-proofs-and-mesh-identity.md) and [OTLP is routed by name to the standard collector receiver behind otlp-route](decisions/0140-otlp-is-routed-by-name-to-the-standard-collector-receiver-behind-otlp-route.md).
- **Flag:** `otlp-route`, declared in `infra/catalog/flags.yaml`. The manifest
  applies it to local and managed-example and marks it not applicable on vps. It is
  off wherever no recorded outcome turns it on.
- **Products:** Telemetry itself. Host and node runs the host the sender is on, and
  names this capability in its charter, but files no request against it.
- **Items:** none open.
- **Environments:** local is on, from the live run recorded on
  [idea 0071](../../ideas/0071-otlp-route-works-live-in-local.md), which names the
  flag as on in local. Local evidence counts no higher than `built` ([Local proof clears a flag for every non-local environment](../evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)).
  managed-example is in the flag's scope and is off, and vps is not applicable.

## Not yet a capability

These rest on decisions that are not accepted, or on items with no decision, so
they are not on the list above. A capability enters this list only once an
accepted ADR or a closed decision item decides it ([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md), Refinements of
2026-11-29).

- **Per-tenant telemetry, retention and alerting**
  ([Isolate telemetry per tenant with a Grafana each and tenant-scoped queries](decisions/0050-tenant-telemetry-isolation.md) and
  [Set telemetry retention per tenant and route alerts through each tenant's Grafana](decisions/0051-telemetry-retention-and-alerting.md), both
  `proposed`).
- **Usage metering with OpenCost**
  ([Meter usage per organization with OpenCost, for visibility](decisions/0052-usage-metering-with-opencost.md), `proposed`).
- **The unsampled forensic archive**
  ([Keep a forensic telemetry archive in Quickwit on the object store](decisions/0053-forensic-telemetry-archive.md), `proposed`).
- **The HTTPS route to the standard receiver**
  ([OTLP is routed by name to the standard collector receiver behind otlp-route](decisions/0140-otlp-is-routed-by-name-to-the-standard-collector-receiver-behind-otlp-route.md),
  `proposed`). It is the mechanism under the host-send capability, and its
  acceptance is an open question in the charter.
- **The OBI items** (#1134 to #1137, paused): the OBI facts and ADR, a pinned
  DaemonSet behind a flag that is off, the Collector's attribute overwrite, and one
  live footprint run. None is decided.
- **The Weaver items** (#1179 to #1182, paused): the pinned checker, its audit-only
  run over a captured OTLP file, and the BFF's capture and baseline. None is
  decided.
- **The agentgateway data-plane series**
  ([Record agentgateway data-plane evidence from the pod scrape only, not the duplicate service scrape](https://github.com/corekraft/kore/issues/2145),
  closed). The per-route recording rules the evidence set reads. No accepted ADR decides them, so they are
  not an item of the pipeline capability. The charter's open question says how
  they are placed.
