---
status: accepted
summary: The external-dns sync-error and certificate alerts render as Grafana-managed rules in the observability configuration chart, behind their flags, because Grafana's one contact point is the only route a notify-only alert reaches.
date: 2026-12-02
last-verified: 2026-12-02
---

# ADR 0182: Platform alerts for external-dns and certificates are Grafana-managed rules

Source: [`infra/plans/15-next-horizon.md` § Parked Owner Questions](../../../../infra/plans/15-next-horizon.md#parked-owner-questions)

Refines: [Service alert rules are Grafana-managed rules over the Prometheus datasource](0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)

Decided on #3079 (2026-12-02).

## Context

[Give the platform organization default dashboards, notify-only alerts and default retention](0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md) keeps platform rules in the observability configuration chart. The
platform rule file there is a Prometheus rule file, and Prometheus has no route
to the contact point: its Alertmanager is off (#1927), and [Service alert rules are Grafana-managed rules over the Prometheus datasource](0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md) removed the
path that pushed alerts to Grafana. A notify-only platform alert, such as an
external-dns sync error or a certificate that is not Ready or near expiry
(#1619), reaches the one contact point only through Grafana's root policy, the
route [Service alert rules are Grafana-managed rules over the Prometheus datasource](0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md) gave Service rules.

## Decision

- **Grafana evaluates the platform alerts.** The observability configuration
  chart renders them as Grafana-managed rules in the ConfigMap
  `kore-platform-alert-rules`, labelled `grafana_alert: "1"`, over the
  Prometheus datasource, in the same folder and with the same notify-only
  labels as the Service rules. Grafana's one root policy routes what fires to
  the one platform contact point. No new destination is added.
- **Each alert renders only while its flag is on.** The external-dns sync-error
  rule renders under `external-dns`; the certificate rules, not Ready and near
  expiry, render under `acme-dns01`. With both flags off the chart renders
  byte-identical to main.
- **Prometheus keeps the platform rule file, unchanged.** Nothing is added to
  it, and it still holds no Grafana credential.

## Consequences

- The platform alerts have the same owner and the same route as the Service
  alerts: Grafana. [Service alert rules are Grafana-managed rules over the Prometheus datasource](0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)'s single owner for notify-only rules now includes
  the platform alerts, and the Prometheus rule file keeps only rules that no
  alert route needs. The five collector rules in `platform.yaml` and the two
  disk rules in `prometheus-disk-rules.yaml` do not yet meet that: they stay
  in the Prometheus rule file, outside this sentence, until a separate brief
  decides their route.
- The rules load only where Grafana's alerting sidecar runs, under
  `platform-portal` with an alert address ([Service alert rules are Grafana-managed rules over the Prometheus datasource](0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)). Elsewhere they are
  inert, as the Service rules are.
- The external-dns sync-error rule needs the external-dns metrics to be
  scraped. The pinned external-dns chart adds no `prometheus.io/scrape`
  annotation and its ServiceMonitor needs a CRD the cluster does not install,
  so until the component is annotated or a scrape is added (an owner decision,
  since it rolls the pod), the rule stays quiet.
- Not yet proven live: that Grafana accepts the provisioned platform rules, and
  that a fired platform alert reaches the contact point. A live run owes that
  proof, as [Service alert rules are Grafana-managed rules over the Prometheus datasource](0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md) does for the Service rules.
- Still open after this acceptance: the live proof just named, and the route
  of the seven rules the Prometheus sentence above names. This ADR decides the
  route of the external-dns and certificate rules only; it moves none of the
  seven. It refines [Service alert rules are Grafana-managed rules over the Prometheus datasource](0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md) and leaves it standing. It is not a contradiction
  of [Give the platform organization default dashboards, notify-only alerts and default retention](0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md), which says where Alertmanager's operator alerts come from, not
  that every operator alert must come from there; this ADR's Context already
  records Alertmanager as off (#1927), and moving the existing rules is split
  out. An owner who reads [Give the platform organization default dashboards, notify-only alerts and default retention](0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md) strictly would call this a supersession;
  that reading is the owner's to reject.
