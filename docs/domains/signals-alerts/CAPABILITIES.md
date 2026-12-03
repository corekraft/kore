---
status: active
summary: The capabilities Signals and alerts offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; the external-dns and certificate alerts wait on a live proof and #2543's route for the platform rule file, and alerts from events that are not series on #2544's.
last-verified: 2026-11-29
capabilities:
  [
    {
      id: notify-only-alert-path,
      title: The one notify-only alert path and its contract,
      status: decided,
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
      status: decided,
      flag: platform-portal,
      products: [signals-alerts, golden-path, ship-an-app],
      items: [1159],
      decided-by: [114, 177],
      environments: { local: "idea 0075 outcome, live run 2026-11-22 (#1118)" },
    },
    {
      id: disk-fill-alerts,
      title: Node disk and volume fill alerts and the free-space series,
      status: decided,
      flag: prometheus-disk-alerts,
      products: [signals-alerts, evidence-activation, host-node],
      items: [1516],
      decided-by: [114],
      environments: {},
    },
    {
      id: collector-health-alerts,
      title: OpenTelemetry Collector health alerts,
      status: decided,
      flag: none,
      flag-reason: "Older than flags: the platform rule file landed with ADR 0019 (2026-11-08), before ADR 0077 put changes behind flags",
      products: [signals-alerts, telemetry],
      items: [2543],
      decided-by: [19, 114],
      environments: {},
    },
  ]
---

# Signals and alerts capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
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
  [ADR 0114](decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md)
  (accepted), which gives the platform notify-only alerts;
  [ADR 0128](decisions/0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md)
  (accepted), which keeps one contact point in Grafana and names the
  notify-only label; and
  [ADR 0177](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)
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

- **Decided by** ADR 0114 (accepted), which gives every Service default
  notify-only alerts, and ADR 0177 (accepted), which makes them Grafana-managed
  rules.
- **Flag:** `platform-portal`, as the chart is catalogued behind it.
- **Products:** Signals and alerts itself; Golden-path app kit, whose Services
  they watch; Ship an app from push to flag-on, whose shipped app they watch.
- **Items:** #1159 (paused): promtool fixtures for the three rules.
- **Environments:** local, from the same live run (#1118), which fired
  `ServiceUnavailable`.

## disk-fill-alerts

Under `prometheus-disk-alerts`, the vps metrics store records
`kore:node_filesystem_free_ratio` and `kore:volume_fill_ratio` from cAdvisor and
kubelet volume stats, and loads `KoreVolumeFillHigh` (85 percent) and
`KoreNodeFilesystemCritical` (90 percent), with the thresholds as chart values
(`disk.volumeFillPercent`, `disk.nodeFilesystemCriticalPercent`, set in
`infra/observability/config/values-alerts.yaml`). The
free-space series is the source of an activation window's disk floor.

- **Decided by** ADR 0114 (accepted), whose operator alerts come from the
  platform rule files. The owner set the thresholds on #1486; ADR 0174
  (proposed) records them beside the disk floor.
- **Flag:** `prometheus-disk-alerts`, declared in `infra/catalog/flags.yaml`,
  off in local, vps and managed-example.
- **Products:** Signals and alerts itself; Evidence and activation, which reads
  the free-space series; Host and node, whose disk it watches.
- **Items:** #1516: the vps live run is owed. The rules are Prometheus rules,
  so they reach no contact point until #2543 decides the route.
- **Environments:** none activated.

## collector-health-alerts

The platform rule file `infra/observability/config/files/rules/platform.yaml`
holds `KoreCollectorDown`, `KoreCollectorQueueNearCapacity`,
`KoreCollectorDroppedData`, `KoreCollectorRefusingData` and
`KoreCollectorExporterFailure`, over the OpenTelemetry Collector's own metrics.
Prometheus evaluates them.

- **Decided by** [ADR 0019](../telemetry/decisions/0019-telemetry-pipeline-wiring.md)
  (accepted), which put the rules in a plain rule file and kept Alertmanager
  disabled until routing was designed, and ADR 0114 (accepted), whose operator
  alerts come from the platform rule files.
- **Flag:** none. The rule file landed with ADR 0019 on 2026-11-08, before
  ADR 0077 put changes behind flags.
- **Products:** Signals and alerts itself; Telemetry, whose collector they
  watch.
- **Items:** #2543: the route that would carry them to the contact point.
- **Environments:** none activated; it has no flag.

## Not yet a capability

- **External-dns and certificate alerts.** `ExternalDNSSyncErrors` under
  `external-dns`, and `CertificateNotReady` and `CertificateNearExpiry` under
  `acme-dns01`, render as Grafana-managed rules in `kore-platform-alert-rules`
  (PR #2026). They are built. ADR 0182 is accepted (#3079, 2026-12-02), but no
  live proof is recorded, and the route of the seven collector and disk rules
  is still open under #2543. They enter this list once a live proof is
  recorded; they are not proven or live today.
- **An alert raised from an event that is not a series.** #2544 decides how,
  for #1530 and #1622.
- **SLO burn-rate alerts** (#1158 to #1162) and the **probe-failure alert**
  (#1245) are paused and have no accepted decision yet.
