---
status: active
summary: The terms Signals and alerts uses in its own sense, from the notify-only alert and the one alert path to the contact point, the alert contract and the rules that run on it; shared terms link to the context map.
last-verified: 2026-12-04
---

# Signals and alerts glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms): from it this
domain uses the flag terms (feature flag, environment flag, flag manifest,
proof run), the app model's service, and the delivery loop's outcome. The
signals the rules read, and the evidence set an activation window reads
([Evidence and activation's glossary](../evidence-activation/GLOSSARY.md)), are
other domains' terms. A word with another meaning elsewhere is listed as a pair under
[Terms with two meanings](../context-map.md#terms-with-two-meanings).

**Notify-only alert**:
An alert that tells an operator and does nothing else: it never blocks
admission, rolls back, scales or turns a flag off. Its rule carries the label
`enforcement: notify-only` (ADR 0128), which replaced the older
`notify: "false"`. Every alert this domain sends is one.
_Avoid_: Advisory alert, silent alert, `notify: false`

**Alert path**:
The one route a fired alert takes to an operator: a **Grafana-managed rule**
fires, Grafana's one **Root policy** routes it, and the one **Contact point**
emails it (ADRs 0128, 0177). It exists under `platform-portal` with an
**Alert address** set. There is no second path.
_Avoid_: Alert pipeline, notification channel

**Contact point**:
The one Grafana contact point, `kore-platform-email`, that emails every fired
alert to the **Alert address**. Grafana's release owns it (ADR 0128).
_Avoid_: Receiver, alert destination

**Root policy**:
Grafana's one notification policy, which sends every fired alert to the
**Contact point**, grouped by service and alert name. No rule adds a route of
its own.
_Avoid_: Route, routing tree

**Alert address**:
The email address the **Contact point** sends to. It is read at run time from
`KORE_ALERT_EMAIL_ADDRESSES` in the operator's environment and never written
to a committed file, since the repository is public.
_Avoid_: Alert destination, owner email

**Grafana-managed rule**:
An alert rule that Grafana evaluates over the Prometheus datasource, loaded by
the **Alerting sidecar** from a ConfigMap labelled `grafana_alert: "1"`. Only
these rules reach the **Contact point** (ADR 0177). Not a Prometheus
alerting rule, which Prometheus evaluates and which has no route. The collector
and disk alerts are decided to become this kind of rule (ADR 0177 refinement,
2026-12-03); that move is not built yet.
_Avoid_: Prometheus rule, PrometheusRule

**Alerting sidecar**:
The pinned k8s-sidecar container added to Grafana's pod under
`platform-portal` with an **Alert address**, which reads only ConfigMaps
labelled `grafana_alert=1` in `observability` and asks Grafana to reload its
alerting provisioning (ADR 0177). Not the dashboard sidecar, which loads
dashboards.
_Avoid_: Rule loader

**Alert contract**:
The rules a domain follows to put its own alert on the **Alert path**: a
**Grafana-managed rule** in a ConfigMap labelled `grafana_alert: "1"` in
`observability`, in the folder `Kore`, labelled `enforcement: notify-only` and
with a `severity`, reading an existing series, naming no address or route, and
rendered only behind the requesting domain's flag (the charter's
[The alert contract](CHARTER.md#the-alert-contract)).
_Avoid_: Alert API, alert interface

**Service alert**:
One of the default **Notify-only alerts** every registered service gets:
`ServiceUnavailable`, `ServiceHighErrorRatio` and `ServiceRestartLoop`, in the
ConfigMap `kore-service-rules` (ADRs 0114, 0177).
_Avoid_: App alert, SLO alert

**Platform alert**:
An alert about the platform itself rather than a service: the collector
health, disk fill, external-dns and certificate alerts. Only those rendered as
**Grafana-managed rules** reach the **Contact point**. The external-dns and
certificate alerts are rendered that way; the collector and disk alerts are
decided to move there (ADR 0177 refinement, #3074) and are not yet moved (#3236).
_Avoid_: Operator alert, infrastructure alert

**Platform rule file**:
`infra/observability/config/files/flagged-rules/collector-health.yaml`, the Prometheus rule
file holding the collector health alerts (ADR 0019). Prometheus evaluates it,
so its alerts reach no **Contact point** until #3236 builds their move to
**Grafana-managed rules** (decided by the ADR 0177 refinement of 2026-12-03).
_Avoid_: Platform rules chart

**Free-space series**:
`kore:node_filesystem_free_ratio`, the lowest free ratio across the node's
block devices, recorded beside the disk alerts under `prometheus-disk-alerts`.
An activation window reads it for its disk floor of 20 percent, which is an
activation gate and not an alert.
_Avoid_: Disk metric, free disk

**Alert proof**:
The live run that fires `ServiceUnavailable` on one delivered service by
scaling it to zero, follows the alert through Grafana's rules API and the
**Contact point**, reads the inbox for arrived or not arrived, and restores the
service (`npm run test:live:alert-delivery`, #1118). It reports only the
contact point's name, never the **Alert address**.
_Avoid_: Delivery test, alert smoke test

**Shared push target**:
The one in-cluster Pushgateway, `kore-event-push-target`, that takes the
timestamp a requester pushes for an event that is not a series, so the
**Event rule** can read its age (ADR 0214). Its own component, rendered in
`observability` only under `event-push-target`, with a ClusterIP Service and no route outside the
cluster. It holds pushed timestamps in memory and keeps no history.
_Avoid_: Push gateway (unqualified), exporter, event endpoint

**Event rule**:
The notify-only **Grafana-managed rule** `KoreEventPushedNotice`, which fires
while a pushed event's timestamp, the gauge `kore_event_pushed_timestamp_seconds`,
is younger than fifteen minutes (ADR 0214). It names the event by its `event`
label and reaches the **Contact point** only through the **Root policy**.
_Avoid_: Push alert, age alert
