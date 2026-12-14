---
status: active
summary: The capabilities Signals and alerts offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; the external-dns and certificate alerts are decided and built with no live proof, the two disk rules moved to Grafana-managed rules behind `prometheus-disk-alerts` and the five collector rules have Grafana-managed copies behind `collector-health-alerts` (#3236), with Prometheus loading the collector rules only while the flag is off (#3295), and alerts from events that are not series are decided by #2544 (the event-alert-path capability) and built behind two flags, both off: the verdict route (`window-verdict-alerts`, #3257) and the push route (`event-push-target`, #3259).
last-verified: 2026-12-12
capabilities:
  [
    {
      id: notify-only-alert-path,
      title: The one notify-only alert path and its contract,
      status: proven,
      flag: platform-portal,
      products:
        [
          signals-alerts,
          evidence-activation,
          data-protection,
          names-certificates,
          ship-an-app,
        ],
      items: [1118],
      decided-by: [114, 128, 177],
      environments: { local: "idea 0075 outcome, live run 2026-11-22 (#1118)" },
    },
    {
      id: service-default-alerts,
      title: Default notify-only alerts for every registered Service,
      status: proven,
      flag: platform-portal,
      products: [signals-alerts, golden-path, ship-an-app],
      items: [1159],
      decided-by: [114, 177],
      environments: { local: "idea 0075 outcome, live run 2026-11-22 (#1118)" },
    },
    {
      id: service-probe-failure-alert,
      title: Notify-only alert for a failed HTTPS probe of a registered Service,
      status: decided,
      flag: service-probes,
      products: [signals-alerts],
      items: [1245],
      decided-by: [114, 177],
      environments: {},
    },
    {
      id: disk-fill-alerts,
      title: Node disk and volume fill alerts and the free-space series,
      status: decided,
      flag: prometheus-disk-alerts,
      products: [signals-alerts, evidence-activation, host-node],
      items: [1516],
      decided-by: [114, 177],
      environments: {},
    },
    {
      id: collector-health-alerts,
      title: OpenTelemetry Collector health alerts,
      status: decided,
      flag: collector-health-alerts,
      products: [signals-alerts, telemetry],
      items: [3236],
      decided-by: [19, 114, 177],
      environments: {},
    },
    {
      id: external-dns-sync-alert,
      title: Notify-only alert for external-dns sync errors,
      status: decided,
      flag: external-dns,
      products: [signals-alerts, names-certificates],
      items: [1619],
      decided-by: [182],
      environments: {},
    },
    {
      id: certificate-alerts,
      title: Notify-only alerts for certificates not Ready and near expiry,
      status: proven,
      flag: acme-dns01,
      products: [signals-alerts, names-certificates],
      items: [1619],
      decided-by: [182],
      environments: {},
    },
    {
      id: event-alert-path,
      title: Notify-only alerts from events that are not metric series on the one path,
      status: decided,
      flag: none,
      flag-reason: "The umbrella decision for two routes, each with its own row below and its own flag: the verdict route (window-verdict-alerts) and the push route (event-push-target)",
      products: [signals-alerts, evidence-activation, names-certificates],
      items: [2544],
      decided-by: [177, 214],
      environments: {},
    },
    {
      id: event-verdict-route,
      title: Notify-only alert from an activation window's verdict ConfigMap,
      status: decided,
      flag: window-verdict-alerts,
      products: [signals-alerts, evidence-activation],
      items: [3257],
      decided-by: [177],
      environments: {},
    },
    {
      id: event-push-route,
      title: Notify-only alert from an event pushed to the one shared push target,
      status: decided,
      flag: event-push-target,
      products: [signals-alerts, names-certificates],
      items: [3259],
      decided-by: [214],
      environments: {},
    },
  ]
---

# Signals and alerts capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## notify-only-alert-path

Grafana's own alert manager holds one email contact point,
`kore-platform-email`, and one root policy that routes every fired alert to
it, grouped by service and alert name. The address and SMTP settings come from
the operator's run-time environment, and `kore secrets smtp` streams the SMTP
login into `grafana-smtp` through stdin. Under `platform-portal` with an
address set, Grafana's alerting sidecar loads every ConfigMap labelled
`grafana_alert: "1"` in `observability`. The charter's alert contract says what
another domain renders to put an alert on it.

- **Decided by**
  [Give the platform organization default dashboards, notify-only alerts and default retention](decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md)
  (accepted), which gives the platform notify-only alerts;
  [Forward fired Service alerts from the metrics store to Grafana's alert manager](decisions/0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md)
  (accepted), which keeps one contact point in Grafana and names the
  notify-only label; and
  [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)
  (accepted), which makes Grafana evaluate the routed rules.
- **Flag:** `platform-portal`, declared in `infra/catalog/flags.yaml` and owned
  by Operator portal and GitOps, plus an address set at run time. It is on in
  local and off on vps and in managed-example.
- **Products:** Signals and alerts itself; Evidence and activation, which tells
  the owner about a failed window through it (#1530); Data protection and
  recovery, whose backup alerts use it (#1665); Names and certificates, whose
  domain expiry alert uses it (#1622, #2067); and Ship an app from push to
  flag-on, whose activation email is #1530's.
- **Items:** #1118 (closed with a confirmed outcome): the live proof that a
  fired Service alert reaches the contact point and the inbox.
- **Environments:** local, from idea 0075's confirmed live run of 2026-11-22
  (#1118): `ServiceUnavailable` was routed to `kore-platform-email` and
  arrived.

## service-default-alerts

The service-observability chart renders, for each registered Service,
`ServiceUnavailable` (critical, no available replica for 5 minutes),
`ServiceHighErrorRatio` (warning, above the 5 percent cap for 10 minutes) and
`ServiceRestartLoop` (warning, more than 3 restarts in 15 minutes) as
Grafana-managed rules in `kore-service-rules`, each reading a recorded evidence
series.

- **Decided by** [Give the platform organization default dashboards, notify-only alerts and default retention](decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md) (accepted), which gives every Service default
  notify-only alerts, and [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md) (accepted), which makes them Grafana-managed
  rules.
- **Flag:** `platform-portal`, as the chart is catalogued behind it.
- **Products:** Signals and alerts itself; Golden-path app kit, whose Services
  they watch; Ship an app from push to flag-on, whose shipped app they watch.
- **Items:** #1159 (paused): promtool fixtures for the three rules.
- **Environments:** local, from the same live run (#1118), which fired
  `ServiceUnavailable`.

## service-probe-failure-alert

The service-observability chart adds `ServiceProbeFailed` to each registered
Service's group in `kore-service-rules`, when the Service is handed to it. The
rule is notify-only, and it fires while that Service's HTTPS probe reads
`probe_success` below one for five minutes. Its summary names the Service and
the HTTPS probe; it does not name the failing step. It renders only while
`service-probes` is on, and the probe targets come from the same service
records the Service rules read.

- **Decided by** [Give the platform organization default dashboards, notify-only alerts and default retention](decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md)
  (accepted), which gives notify-only alerts, and [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)
  (accepted), which makes the rule a Grafana-managed rule over the Prometheus
  datasource.
- **Flag:** `service-probes`, declared in `infra/catalog/flags.yaml` and off in
  every environment.
- **Products:** Signals and alerts itself.
- **Items:** [Add the notify-only probe-failure alert rule](https://github.com/corekraft/kore/issues/1245)
  (paused until the owner resumes it): the request. The rule is built behind
  the flag. The alert delivery proof is owed to
  [platform alert wiring and live alert delivery proof](https://github.com/corekraft/kore/issues/1105).
  The step name in the summary waits on
  [Name the failing step in the probe-failure alert summary](https://github.com/corekraft/kore/issues/5039).
- **Environments:** none activated. No live proof is recorded.

## disk-fill-alerts

Under `prometheus-disk-alerts`, the vps metrics store records
`kore:node_filesystem_free_ratio` and `kore:volume_fill_ratio` from cAdvisor and
kubelet volume stats. Grafana-managed rules `KoreVolumeFillHigh` (85 percent)
and `KoreNodeFilesystemCritical` (90 percent) carry the thresholds as chart
values (`disk.volumeFillPercent`, `disk.nodeFilesystemCriticalPercent`). The
free-space series is meant to feed an activation window's disk floor; no code
reads it yet.

- **Decided by** [Give the platform organization default dashboards, notify-only alerts and default retention](decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md) (accepted), whose operator alerts come from the
  platform rule files; and the [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md) refinement of 2026-12-03 (#3074,
  option (a)), which moves the two rules to Grafana-managed rules. The owner
  set the thresholds on #1486; [The platform turns an app flag on from evidence it collected itself](../evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) (proposed) records them beside the
  disk floor.
- **Flag:** `prometheus-disk-alerts`, declared in `infra/catalog/flags.yaml`,
  off in local, vps and managed-example.
- **Products:** Signals and alerts itself; Evidence and activation, whose disk
  floor is meant to read the free-space series; Host and node, whose disk it
  watches.
- **Items:** #1516: the vps live run is owed. #3236 built the move: the two
  rules are Grafana-managed rules behind this flag. Grafana loads them only
  under `platform-portal` with an alert address set; without either, it does not
  load them, so they are not shown and no component evaluates them. The
  free-space series stays a Prometheus recording rule.
- **Environments:** none activated.

## collector-health-alerts

The platform rule file `infra/observability/config/files/flagged-rules/collector-health.yaml`
holds `KoreCollectorDown`, `KoreCollectorQueueNearCapacity`,
`KoreCollectorDroppedData`, `KoreCollectorRefusingData` and
`KoreCollectorExporterFailure`, over the OpenTelemetry Collector's own metrics.
Prometheus loads these only while the flag is off (#3295); with the flag on, its
platform rule key is an empty group list. #3236
adds Grafana-managed copies behind `collector-health-alerts`. Grafana loads them
only under `platform-portal` with an alert address set; without either it does
not load them, so no component evaluates the Grafana copies.

- **Decided by** [Wire telemetry as separate pipelines with bounded cardinality](../telemetry/decisions/0019-telemetry-pipeline-wiring.md)
  (accepted), which put the rules in a plain rule file and kept Alertmanager
  disabled until routing was designed; [Give the platform organization default dashboards, notify-only alerts and default retention](decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md) (accepted), whose operator
  alerts come from the platform rule files; and the [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md) refinement of
  2026-12-03 (#3074, option (a)), which moves the five rules to Grafana-managed
  rules.
- **Flag:** `collector-health-alerts`, declared in `infra/catalog/flags.yaml`,
  off in local, vps and managed-example.
- **Products:** Signals and alerts itself; Telemetry, whose collector they
  watch.
- **Items:** #3236: built, the Grafana copies behind the flag. #3295: the split
  that stops Prometheus loading its copies while the flag is on.
- **Environments:** none activated; the flag is off in every environment.

## external-dns-sync-alert

The `kore-platform-alert-rules` ConfigMap, which the observability configuration
chart renders, holds `ExternalDNSSyncErrors` as a Grafana-managed rule over the
Prometheus datasource (PR #2026). It renders only while `external-dns` is on. It
fires when external-dns's consecutive soft errors, or its registry or source
error counters over fifteen minutes, stay above zero for fifteen minutes. It
stays quiet until external-dns's metrics are scraped ([Platform alerts for external-dns and certificates are Grafana-managed rules](decisions/0182-platform-alerts-for-external-dns-and-certificates-are-grafana-managed-rules.md)). It has its own
row, since this file's flag field names one flag and the certificate alerts sit
behind another.

- **Decided by** [Platform alerts for external-dns and certificates are Grafana-managed rules](decisions/0182-platform-alerts-for-external-dns-and-certificates-are-grafana-managed-rules.md)
  (accepted 2026-12-02, #3079), which renders it as a Grafana-managed rule on
  the one path and refines [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md).
- **Flag:** `external-dns`, declared in `infra/catalog/flags.yaml` and off by
  default.
- **Products:** Signals and alerts itself; Names and certificates, whose
  external-dns records the rule watches.
- **Items:** #1619 (closed): the request. Built in PR #2026, merged 2026-11-24.
  No live proof is recorded, so it is neither proven nor live.
- **Environments:** none activated.

## certificate-alerts

The same ConfigMap holds `CertificateNotReady` (critical) and
`CertificateNearExpiry` (under fourteen days), from cert-manager's ready-status
and expiration series. They render only while `acme-dns01` is on.

- **Decided by** [Platform alerts for external-dns and certificates are Grafana-managed rules](decisions/0182-platform-alerts-for-external-dns-and-certificates-are-grafana-managed-rules.md)
  (accepted 2026-12-02, #3079), which renders them as Grafana-managed rules on
  the one path and refines [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md).
- **Flag:** `acme-dns01`, declared in `infra/catalog/flags.yaml`, which applies
  to vps.
- **Products:** Signals and alerts itself; Names and certificates, whose
  certificates they watch.
- **Items:** #1619 (closed): the request. Built in PR #2026, merged 2026-11-24.
  No live proof is recorded, so it is neither proven nor live.
- **Environments:** none activated.

## event-alert-path

A notify-only alert from an event that is not a metric series, on the one
path, by two routes and no others. A verdict is written as a named ConfigMap,
and a notify-only rule reads its age ([Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md), refined 2026-12-04). Any other
event is pushed as its timestamp to one shared push target, and a notify-only
rule reads its age ([One shared push target takes pushed events for notify-only alerts, with no second contact point](decisions/0214-one-shared-push-target-takes-pushed-events-for-notify-only-alerts-with-no-second-contact-point.md)). Neither route adds a contact point, an alert
manager or a route.

- **Decided by** [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)
  (accepted; its 2026-12-04 refinement records option F of #3078, the verdict
  route) and
  [One shared push target takes pushed events for notify-only alerts, with no second contact point](decisions/0214-one-shared-push-target-takes-pushed-events-for-notify-only-alerts-with-no-second-contact-point.md)
  (accepted; it records option A of #3075, the push route).
- **Flag:** none on this umbrella row. Each route is its own row, with its own
  flag, in the sections below.
- **Products:** Signals and alerts itself; Evidence and activation, whose
  activation verdict is the verdict route (#1530); Names and certificates,
  whose domain expiry check is the push route (#1622, #2067) once the endpoint
  is decided.
- **Items:** #2544, the decision. The in-repository builds are filed as
  follow-ups after the merge, each with `Refs #2544`.
- **Environments:** none activated.

## event-verdict-route

The verdict route: a verdict ConfigMap named
`kore-window-verdict-<outcome>-<app>-<flag>-<token>-<window>` in `observability`
is selected while it is younger than fifteen minutes, and a notify-only rule
notifies on it ([Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md), refined 2026-12-04 and 2026-12-06). The token is the
window's start stamp in lowercase, so each window of one kind has its own name.

- **Decided by** [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)
  (accepted; its 2026-12-04 refinement records option F of #3078, and its
  2026-12-06 refinement adds the window token of #3485).
- **Flag:** `window-verdict-alerts`, declared in `infra/catalog/flags.yaml`,
  off in local, vps and managed-example.
- **Products:** Signals and alerts itself; Evidence and activation, whose
  activation verdict is this route (#1530).
- **Items:** #3257, the build. It refers to the umbrella #2544.
- **Environments:** none activated.

## event-push-route

The push route: a requester pushes the gauge
`kore_event_pushed_timestamp_seconds` with an `event` label, whose value is the
Unix time of the event, to the one shared push target, a pinned Pushgateway
`kore-event-push-target` in `observability` with a ClusterIP Service only. A
notify-only rule notifies while a pushed event is younger than fifteen minutes
([One shared push target takes pushed events for notify-only alerts, with no second contact point](decisions/0214-one-shared-push-target-takes-pushed-events-for-notify-only-alerts-with-no-second-contact-point.md)).

- **Decided by** [One shared push target takes pushed events for notify-only alerts, with no second contact point](decisions/0214-one-shared-push-target-takes-pushed-events-for-notify-only-alerts-with-no-second-contact-point.md)
  (accepted; it records option A of #3075).
- **Flag:** `event-push-target`, declared in `infra/catalog/flags.yaml`, off in
  local, vps and managed-example.
- **Products:** Signals and alerts itself; Names and certificates, whose domain
  expiry check is this route (#1622, #2067) once the endpoint is decided.
- **Items:** #3259, the build. Its Prometheus scrape job is #3260, a request to
  Telemetry that waits on Telemetry. The flag turns on only after a live proof,
  which needs that scrape job.
- **Environments:** none activated.

## Not yet a capability

- **SLO burn-rate alerts**, the work of [Confirm Sloth's licence and promtool check and write the SLO alert rules ADR](https://github.com/corekraft/kore/issues/1158) through [Run the generated SLO rules live once and record the outcome](https://github.com/corekraft/kore/issues/1162), are paused and have no accepted
  decision yet. The probe-failure alert is built behind `service-probes`, as
  the capability `service-probe-failure-alert` above says.
