---
status: accepted
summary: In Next, services get default dashboards and notify-only alerts in the platform Grafana, logs keep 14 days and traces 7, metrics keep one platform retention, and Alertmanager serves platform alerts only.
date: 2026-11-14
last-verified: 2026-11-24
---

# ADR 0114: Give the platform organization default dashboards, notify-only alerts and default retention

Source: [`infra/plans/15-next-horizon.md` § Step 1](../../../../infra/plans/15-next-horizon.md#step-1-accept-the-next-adrs)

Refines: [Set telemetry retention per tenant and route alerts through each tenant's Grafana](../../telemetry/decisions/0051-telemetry-retention-and-alerting.md)

## Context

[Set telemetry retention per tenant and route alerts through each tenant's Grafana](../../telemetry/decisions/0051-telemetry-retention-and-alerting.md) mixes two horizons. Tenant
alert routing and per-tenant retention overrides need the tenancy model, so
they arrive in Then. Default dashboards, notify-only alerts, default retention
and platform alerts need none, and services in the platform organization need
them in Next (the [Next Horizon: Services as First-Class Objects Plan](../../../../infra/plans/15-next-horizon.md)). The split lets
Next accept its part without accepting tenant tooling that has no tenant to
serve, as was done for
[Run a Backstage and an Argo CD for the platform organization's operators](../../portal/decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md)
and [Run a Keycloak for the platform organization's operators](../../identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md).

## Decision

- **Per-service dashboards and default alerts** are provisioned in the
  platform Grafana. Default alerts start notify-only until their thresholds are
  measured (audit before enforce,
  [Gatekeeper policy families ship in audit mode, tested with gator](../../policy/decisions/0017-gatekeeper-policy-families-audit-first.md)).
- **Default retention:** logs 14 days and traces 7 days.
- **Metrics keep one platform retention** until Mimir arrives.
- **Alertmanager serves the platform organization only,** for operator alerts
  from the platform rule files.

[Set telemetry retention per tenant and route alerts through each tenant's Grafana](../../telemetry/decisions/0051-telemetry-retention-and-alerting.md) keeps the per-tenant clauses, which stay in Then.

## Consequences

- Services get dashboards and alerts that notify nowhere until an alert
  destination is named (the [Next Horizon: Services as First-Class Objects Plan](../../../../infra/plans/15-next-horizon.md)'s parked owner question).
- Alert rules for services and for the platform live in two places by design;
  the platform rules stay in the observability configuration chart.
- [Set telemetry retention per tenant and route alerts through each tenant's Grafana](../../telemetry/decisions/0051-telemetry-retention-and-alerting.md)'s per-tenant design builds on this one rather than replacing it.

## Refinement 2026-11-23: vps sets each store's retention

Source: [GitHub issue #1532](https://github.com/corekraft/kore/issues/1532), under [#1513](https://github.com/corekraft/kore/issues/1513), whose [PR #1927](https://github.com/corekraft/kore/pull/1927) sets the vps values; [The platform turns an app flag on from evidence it collected itself](../../evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) needs them to be explicit.

On vps, the Next defaults above take these values, one per store, as set by #1513:

- **Logs:** 14 days (Loki `retention_period` 336h, enforced by the compactor).
- **Traces:** 7 days (Tempo `retention` 168h).
- **Metrics:** 15 days (Prometheus `retention`), with a size limit of 16GB, which Prometheus reads as 16 GiB: 80 percent of its 20 GiB volume. Prometheus drops its oldest blocks when either limit is reached.

Why: an activation window reads metrics back over a known span, so retention
cannot be left to chart defaults on vps. The local environment keeps its own
shorter values (Prometheus 3 days; Loki and Tempo 72 hours), which this
refinement does not change.
