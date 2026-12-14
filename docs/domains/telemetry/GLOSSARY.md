---
status: active
summary: The terms Telemetry uses in its own sense, from OTLP and the Collector to the node agent, the attribute allowlist, the mesh identity series, the trace-to-log correlation and the host sender; shared terms link to the context map, and the homonym and shared-term candidates the map does not list go to the open questions.
last-verified: 2026-11-30
---

# Telemetry glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms). From it this
domain uses the flag terms (feature flag, flag manifest,
[proof run](../flags.md)) and the delivery loop's
[safety pattern](../context-map.md#delivery-loop). The flag terms are in
[flags](../flags.md). Three words this domain uses also mean
other things elsewhere, and each is read in this domain's sense: _gateway_ (the
OpenTelemetry gateway Collector here, not the Name serving Gateway, a pair the
[context map](../terms-with-two-meanings.md) lists), _proof_ (a
telemetry proof here, not an Evidence and activation proof, an open question in
the charter) and _host_ (the machine a host sender runs on, a homonym the
[context map](../terms-with-two-meanings.md) lists).

**OTLP**:
The OpenTelemetry protocol in which an app or a host sends its logs, metrics and
traces. Applications send it only to the Collector ([Make the OpenTelemetry Collector the only telemetry ingress](decisions/0010-opentelemetry-collector-ingestion.md)).
_Avoid_: OTel (alone), telemetry protocol

**Collector**:
The OpenTelemetry Collector release, the one OTLP receiver an app reaches. It
enriches each signal and exports it to its store ([Make the OpenTelemetry Collector the only telemetry ingress](decisions/0010-opentelemetry-collector-ingestion.md)).
_Avoid_: Backend, exporter, agent (alone)

**Gateway collector**:
The `otel-collector` deployment that keeps OTLP ingestion and the cluster metrics
and receives the node agent's forward ([Wire telemetry as separate pipelines with bounded cardinality](decisions/0019-telemetry-pipeline-wiring.md)).
_Avoid_: Gateway (alone; the Name serving Gateway is a different term)

**Node agent**:
The `otel-agent` DaemonSet that runs the file and kubelet collection and forwards
over OTLP to the gateway collector ([Wire telemetry as separate pipelines with bounded cardinality](decisions/0019-telemetry-pipeline-wiring.md)).
_Avoid_: Collector (alone), sidecar

**Attribute allowlist**:
The explicit list of resource and datapoint attributes a metric may keep. It
excludes the pod name and UID, and logs and traces are not filtered by it ([Wire telemetry as separate pipelines with bounded cardinality](decisions/0019-telemetry-pipeline-wiring.md)).
_Avoid_: Label filter, drop list

**Recording rule**:
A `kore:` Prometheus rule, such as `kore:service_ready_ratio`, that computes a
series the evidence set reads. It is not an alert: an alert rule is Signals and
alerts' ([glossary](../signals-alerts/GLOSSARY.md)).
_Avoid_: Alert rule, PrometheusRule

**Dashboard**:
A Grafana dashboard that the local chart `kore-observability-config` provisions
from its ConfigMap ([Wire telemetry as separate pipelines with bounded cardinality](decisions/0019-telemetry-pipeline-wiring.md)). The mesh identity dashboard is one.
_Avoid_: Panel, report

**Mesh identity series**:
The mesh connection metric `istio_tcp_connections_opened_total` with its
`source_principal` and `destination_principal`, scraped from ztunnel. It is the one
metric source that is not OTLP ([Prove telemetry offline where possible, scrape ztunnel for mesh identity](decisions/0062-telemetry-proofs-and-mesh-identity.md)).
_Avoid_: Peer identity (that is the mesh's own term, see Mesh and network security)

**Trace-to-log correlation**:
Tempo's link from a trace to its Loki logs filtered by trace id, and Loki's link
back from the `trace_id` structured metadata ([Prove telemetry offline where possible, scrape ztunnel for mesh identity](decisions/0062-telemetry-proofs-and-mesh-identity.md)).
_Avoid_: Correlation id, trace link

**Host sender**:
A process on a [host](../terms-with-two-meanings.md), such as the synthetic telemetry send, that posts its signals
to the organization's OTLP name through the route ([The OTLP port-forward is retired: host telemetry is sent by name](decisions/0146-the-otlp-port-forward-is-retired-host-telemetry-is-sent-by-name.md)). It is not a pod.
_Avoid_: Port-forward caller, host client

**Telemetry proof**:
An offline spec that pins the pipeline's wiring, or the one opt-in spec that posts
synthetic OTLP and reads each backend back ([Prove telemetry offline where possible, scrape ztunnel for mesh identity](decisions/0062-telemetry-proofs-and-mesh-identity.md)). It proves the pipeline; it
clears nothing, so it is not an activation proof.
_Avoid_: [proof run](../flags.md), proof slot (those are Evidence and activation's)

**OBI**:
The eBPF instrumentation that the paused items #1134 to #1137 name: the facts
(unverified, #1134), a pinned DaemonSet behind the `obi` flag, and one live
footprint run. Not decided, so not a capability.
_Avoid_: Auto-instrumentation (alone)

**Weaver**:
The schema checker that the paused items #1179 to #1182 pin and run against a
captured OTLP file, audit-only. Not decided, so not a capability.
_Avoid_: Linter, validator (alone)

## Terms this domain shares

The shared terms are linked from the [context map](../context-map.md#shared-terms).
This domain's terms are its own: none is one the map defines for all domains. The
homonym and shared-term candidates this glossary touches, _proof_, _tenant_,
_retention_ and _signal_, are not on the map's list. They are open questions in the
[charter](CHARTER.md), for [#2573](https://github.com/corekraft/kore/issues/2573).
