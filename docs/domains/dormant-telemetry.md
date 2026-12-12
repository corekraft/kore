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

- Evidence: ADRs 0010, 0019, 0050, 0051 (retention), 0052, 0053, 0062
  (telemetry proofs), 0140, 0146.
- Next to the 16: Signals and alerts owns the alert rules and the one
  notify-only alert path (ADRs 0114, 0128, 0177, 0182); telemetry owns the
  signals they read. Mesh and network security owns the scrape bypass (#2118).
  The golden-path kit owns the BFF's OpenTelemetry agent (ADR 0046).
- Code: `infra/observability/**`, `infra/charts/otlp-route/**`, the
  dashboards in `infra/charts/service-observability/`, and
  `tools/kore/src/platform/otlp-*.ts`. The alert rules beside the dashboards
  (`service-observability/templates/rules.yaml`) and the `alert-*` modules stay
  with Signals and alerts.
- Items: OBI (#1134 to #1137) and Weaver (#1179 to #1182), all paused.
