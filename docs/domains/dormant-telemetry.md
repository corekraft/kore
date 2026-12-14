---
status: active
summary: The dormant Telemetry domain: its ADR evidence, its boundaries with the domains that have lanes, its code paths and its paused items.
last-verified: 2026-12-12
owner: platform
---

# Telemetry (`telemetry`)

Part of the [Context map](context-map.md).

Apps and the platform send traces, metrics and logs to one pipeline, which
stores them with a retention and keeps tenants apart. It also covers usage
metering and the forensic archive.

- Evidence: [Make the OpenTelemetry Collector the only telemetry ingress](telemetry/decisions/0010-opentelemetry-collector-ingestion.md), [Wire telemetry as separate pipelines with bounded cardinality](telemetry/decisions/0019-telemetry-pipeline-wiring.md), [Isolate telemetry per tenant with a Grafana each and tenant-scoped queries](telemetry/decisions/0050-tenant-telemetry-isolation.md), [Set telemetry retention per tenant and route alerts through each tenant's Grafana](telemetry/decisions/0051-telemetry-retention-and-alerting.md) (retention), 0052, 0053, 0062
  (telemetry proofs), 0140, 0146.
- Next to the 16: Signals and alerts owns the alert rules and the one
  notify-only alert path ([Give the platform organization default dashboards, notify-only alerts and default retention](signals-alerts/decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md), [Forward fired Service alerts from the metrics store to Grafana's alert manager](signals-alerts/decisions/0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md), [Service alert rules are Grafana-managed rules over the Prometheus datasource](signals-alerts/decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md), [Platform alerts for external-dns and certificates are Grafana-managed rules](signals-alerts/decisions/0182-platform-alerts-for-external-dns-and-certificates-are-grafana-managed-rules.md)); telemetry owns the
  signals they read. Mesh and network security owns the scrape bypass (#2118).
  The golden-path kit owns the BFF's OpenTelemetry agent ([Run the BFF on the JVM with the Java agent and a build-time AOT cache](golden-path/decisions/0046-bff-jvm-with-agent-and-aot-cache.md)).
- Code: `infra/observability/**`, `infra/charts/otlp-route/**`, the
  dashboards in `infra/charts/service-observability/`, and
  `tools/kore/src/platform/otlp-*.ts`. The alert rules beside the dashboards
  (`service-observability/templates/rules.yaml`) and the `alert-*` modules stay
  with Signals and alerts.
- Items: OBI (#1134 to #1137) and Weaver (#1179 to #1182), all paused.
