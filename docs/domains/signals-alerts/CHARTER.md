---
status: active
summary: Signals and alerts owns the alert rules and the one notify-only alert path, Grafana's single email contact point with the address read at run time, and the contract any domain follows to put an alert on it; it never owns the signals the rules read, never adds a second alert route, and no alert it sends ever blocks, rolls back, scales or turns a flag off.
last-verified: 2026-12-12
owns:
  [
    "docs/domains/signals-alerts/**",
    "infra/charts/service-observability/Chart.yaml",
    "infra/charts/service-observability/templates/rules.yaml",
    "infra/charts/service-observability/values.schema.json",
    "infra/charts/service-observability/values.yaml",
    "infra/observability/config/files/flagged-rules/collector-health.yaml",
    "infra/observability/config/templates/platform-alert-rules.yaml",
    "infra/observability/config/templates/prometheus-disk-rules.yaml",
    "infra/charts/event-push-target/**",
    "infra/environments/managed-example/values/mirror/event-push-target.yaml",
    "infra/environments/vps/values/mirror/event-push-target.yaml",
    "infra/environments/vps/values/prometheus-disk-alerts.yaml",
    "tools/kore/src/config/alert-email*",
    "tools/kore/src/config/alert-forwarding*",
    "tools/kore/src/config/alert-probe-rule*",
    "tools/kore/src/platform/alert-delivery*",
    "tools/kore/src/security/smtp-secret*",
    "tools/kore/integration/config/alert-email-defaults.spec.ts",
    "tools/kore/integration/config/alert-forwarding.spec.ts",
    "tools/kore/integration/config/service-probe-alert-rule*",
    "tools/kore/integration/config/platform-alert-rules*",
    "tools/kore/integration/config/prometheus-disk-alerts-flag.spec.ts",
    "tools/kore/integration/config/vps-disk-alert-rules.spec.ts",
    "tools/kore/integration/config/event-push-target*",
    "tools/*/integration/contracts/signals-alerts/**",
  ]
---

# Signals and alerts

When something on the platform goes wrong, an operator hears about it by
email, and nothing else happens. Signals and alerts is the domain that makes
that hold. It owns the alert rules, the one notify-only alert path that
carries what fires to the operator (Grafana's one root policy and its one
email contact point, with the address read at run time), and the contract
another domain follows to put its own alert on that path. Every alert it sends
only tells; none blocks, rolls back, scales or turns a flag off.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

- **The one notify-only alert path and its contract**
  (capability `notify-only-alert-path`). Grafana's own alert manager holds one
  email contact point, `kore-platform-email`, and one root policy that routes
  every fired alert to it, grouped by service and alert name. The address and
  the SMTP host, port and sender come from the operator's run-time environment
  (`KORE_ALERT_EMAIL_ADDRESSES`, `KORE_ALERT_SMTP_*`), never from a committed
  file, and `kore secrets smtp` streams the SMTP login into the `grafana-smtp`
  Secret through stdin. Under `platform-portal` with an address set, Grafana's
  alerting sidecar loads every ConfigMap labelled `grafana_alert: "1"` in
  `observability` and reloads Grafana. Any domain's alert reaches the
  operator by following the contract below. Decided by
  [Give the platform organization default dashboards, notify-only alerts and default retention](decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md),
  [Forward fired Service alerts from the metrics store to Grafana's alert manager](decisions/0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md)
  and
  [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md),
  behind `platform-portal`.
- **Default alerts for every registered Service**
  (capability `service-default-alerts`). The service-observability chart
  renders `ServiceUnavailable`, `ServiceHighErrorRatio` and
  `ServiceRestartLoop` for each Service as Grafana-managed rules in
  `kore-service-rules`. Each reads a recorded evidence series, never a raw
  query. Decided by [Give the platform organization default dashboards, notify-only alerts and default retention](decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md) and [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md), behind `platform-portal`.
- **Probe-failure alert for a registered Service**
  (capability `service-probe-failure-alert`). Under `service-probes`, the
  service-observability chart adds `ServiceProbeFailed` to each Service's group
  in `kore-service-rules`. It is notify-only and fires while that Service's
  HTTPS probe reads `probe_success` below one. The rule names the Service and
  the HTTPS probe, not the failing step. It is built behind the flag and the
  flag stays off: no environment turns it on until a live run is recorded.
  Decided by [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)
  and [Give the platform organization default dashboards, notify-only alerts and default retention](decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md).
- **Node disk and volume fill alerts**
  (capability `disk-fill-alerts`). Under `prometheus-disk-alerts`, the vps
  metrics store records the free-space series `kore:node_filesystem_free_ratio`
  and `kore:volume_fill_ratio`; the activation verdict's disk floor is meant to
  read the first, and no code reads it yet. The same flag makes Grafana-managed
  rules `KoreVolumeFillHigh` (85 percent) and `KoreNodeFilesystemCritical`
  (90 percent), with the thresholds as chart values. Decided by [Give the platform organization default dashboards, notify-only alerts and default retention](decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md)'s
  operator alerts from the platform rule files; the owner set the thresholds on
  #1486. #1516 owes the vps live run. Their route is decided (the [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)
  refinement of 2026-12-03, from #3074): they move to Grafana-managed rules.
  #3236 built that move: they are Grafana-managed rules behind
  `prometheus-disk-alerts`. Grafana loads them only under `platform-portal` with
  an alert address set; without either, it does not load them, so they are not
  shown and no component evaluates them. The free-space series are still
  recorded. Turning the flag on waits for the vps live run to be recorded
  (AGENTS.md, A change activates in stages, each on proof).
- **Collector health alerts** (capability `collector-health-alerts`). The
  platform rule file holds five rules on the OpenTelemetry Collector's own
  metrics: down, queue near capacity, dropped data, refused data and exporter
  failure. Decided by
  [Wire telemetry as separate pipelines with bounded cardinality](../telemetry/decisions/0019-telemetry-pipeline-wiring.md), which put them
  in a plain rule file, by [Give the platform organization default dashboards, notify-only alerts and default retention](decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md), and by the [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md) refinement of
  2026-12-03 (#3074, option (a)), which moves them to Grafana-managed rules.
  #3236 built that move: they are Grafana-managed rules behind
  `collector-health-alerts`, a flag declared in `infra/catalog/flags.yaml` and
  off in local, vps and managed-example. Grafana loads them only under
  `platform-portal` with an alert address set, the same gate as the disk rules;
  without either it does not load them. Prometheus keeps its own copies and
  evaluates them only while the flag is off (#3295); Alertmanager is disabled
  in local and vps, so those copies notify no one there.
- **External-dns and certificate alerts** (capabilities
  `external-dns-sync-alert` and `certificate-alerts`). `ExternalDNSSyncErrors`
  renders under `external-dns`, and `CertificateNotReady` and
  `CertificateNearExpiry` under `acme-dns01`, as Grafana-managed rules in
  `kore-platform-alert-rules` on the one path (PR #2026). Decided by
  [Platform alerts for external-dns and certificates are Grafana-managed rules](decisions/0182-platform-alerts-for-external-dns-and-certificates-are-grafana-managed-rules.md)
  (accepted 2026-12-02, #3079). They are built, with no live proof recorded, so
  they are neither proven nor live. They have two rows, since each names one flag.
- **Notify-only alerts from events that are not series** (capability
  `event-alert-path`). A verdict is written as a named ConfigMap that a
  notify-only rule reads the age of, built behind `window-verdict-alerts`
  (#3257). Any other event is pushed as its timestamp to one shared push target
  that a notify-only rule reads the age of. The push target is a pinned
  Pushgateway, `kore-event-push-target`, rendered in `observability` behind
  `event-push-target` (#3259), off in local, vps and managed-example. It has a
  ClusterIP Service and nothing else reaches it. Its rule
  `KoreEventPushedNotice` notifies while a pushed event is younger than fifteen
  minutes. Prometheus reads the target only once Telemetry adds the scrape job,
  a capability request that waits on Telemetry; until then the rule has no
  series and stays silent. Decided by [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)
  (its 2026-12-04 refinement, option F of #3078) and
  [One shared push target takes pushed events for notify-only alerts, with no second contact point](decisions/0214-one-shared-push-target-takes-pushed-events-for-notify-only-alerts-with-no-second-contact-point.md)
  (option A of #3075). Neither route adds a contact point, an alert manager or a
  route.

### The alert contract

A domain that wants an alert on the one path follows these rules, and needs
nothing else from this domain:

- It renders a Grafana-managed rule (Grafana's alerting provisioning format)
  in a ConfigMap labelled `grafana_alert: "1"` in the `observability`
  namespace, in the folder `Kore`, over the Prometheus datasource (uid
  `prometheus`) ([Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)).
- One exception: the backup alert rules, until observability-query-data is on ([Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md)).
- Each rule carries the labels `enforcement: notify-only` and a `severity`
  ([Forward fired Service alerts from the metrics store to Grafana's alert manager](decisions/0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md)), and names no address, no contact point and no domain value.
  Grafana's one root policy routes it; no rule adds a route.
- It reads a series that already exists. A recorded series defined once is
  preferred, as the Service rules read the evidence series ([Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)). A signal
  that does not exist yet is Telemetry's, or the requesting domain's own
  exporter's.
- An event that is not a series reaches the path by one of two routes, and no
  other (capability `event-alert-path`). A verdict is written as a named
  ConfigMap, and the rule reads its age ([Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md), refined 2026-12-04). Any
  other event is pushed as its timestamp to the one shared push target, and the
  rule reads its age ([One shared push target takes pushed events for notify-only alerts, with no second contact point](decisions/0214-one-shared-push-target-takes-pushed-events-for-notify-only-alerts-with-no-second-contact-point.md)). A requester pushes the gauge
  `kore_event_pushed_timestamp_seconds` with an `event` label, whose value is the
  Unix time of the event; the rule reads that gauge's age. The endpoint of that
  target is not exposed to a harness outside the cluster until the owner decides
  it.
- It renders only behind the requesting domain's own flag, so with the flag off
  every render is byte-identical
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof).
- It reaches the operator only where the path itself is on: under
  `platform-portal` with an address set. Elsewhere it is inert.

## What it does not offer

- **An alert from an event on any route but the two it offers.** Signals and
  alerts offers two routes for an event that is not a series (capability
  `event-alert-path`): a named verdict ConfigMap, and the one shared push
  target. A third route would come as a filed capability request. The path
  evaluates rules over Prometheus series and those two routes only, so a
  harness result (a refuted activation window, #1530) or a read made outside
  the cluster (the domain expiry check, #1622) reaches it by one of them.
- **A second contact point, alert manager or route.** Signals and alerts does
  not offer it today. Each would be a second owner of where alerts go, which
  [Forward fired Service alerts from the metrics store to Grafana's alert manager](decisions/0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md) rejected and [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md) kept
  ([Platform principles](../../principles/platform/README.md), One owner per resource). A
  domain that needs a different destination files a capability request.
- **An alert that acts.** Signals and alerts does not offer an alert that
  blocks admission, rolls back, scales or turns a flag off. Every alert is
  notify-only ([Forward fired Service alerts from the metrics store to Grafana's alert manager](decisions/0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md)), and turning a guardrail into an enforcing one needs a
  person's approval
  ([Guardrails change automatically and activate with approval](../factory/decisions/0080-guardrails-change-freely-activate-with-approval.md)).
  An enforcing alert would come as a filed capability request with that
  approval.
- **Tenant alerts in each tenant's Grafana.** Signals and alerts does not offer
  them today. They are the Then half of telemetry's
  [Set telemetry retention per tenant and route alerts through each tenant's Grafana](../telemetry/decisions/0051-telemetry-retention-and-alerting.md)
  (`proposed`), with contact points from each `Organization`, and would come
  as a filed capability request once a tenant exists.
- **SLO burn-rate alerts.** Signals and alerts does not offer them today. They
  wait on their own ADR ([Confirm Sloth's licence and promtool check and write the SLO alert rules ADR](https://github.com/corekraft/kore/issues/1158), then [Promtool-test the existing service alert rules from a rendered file](https://github.com/corekraft/kore/issues/1159) through [Run the generated SLO rules live once and record the outcome](https://github.com/corekraft/kore/issues/1162)), are paused and undecided,
  so they are not a capability yet. The probe-failure alert is offered above,
  built behind `service-probes`.
- **The signals themselves.** Signals and alerts does not collect, store or
  retain telemetry, and does not define the evidence series; Telemetry and
  Evidence and activation do. A missing signal comes as a capability request
  against Telemetry. The one state this domain keeps is the timestamps a
  requester pushes to the shared push target ([One shared push target takes pushed events for notify-only alerts, with no second contact point](decisions/0214-one-shared-push-target-takes-pushed-events-for-notify-only-alerts-with-no-second-contact-point.md)). The target holds them
  in memory, keeps no history and no series of its own, and a restart forgets
  them. A pushed timestamp is an event's time, not a signal, so the push target
  stores no telemetry: its only input is that one timestamp per event.

## Next to other domains

- **Telemetry** owns the pipeline, the stores and their retention, the
  dashboards and the signals the alert rules read ([Wire telemetry as separate pipelines with bounded cardinality](../telemetry/decisions/0019-telemetry-pipeline-wiring.md), [Give the platform organization default dashboards, notify-only alerts and default retention](decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md) for
  retention). This domain owns the rules that read them and the path that
  carries what fires. The context map starts Telemetry's `owns:` from
  `infra/observability/**`; the alert files under it are claimed here (see
  Owned code), and the two lanes settle that line when Telemetry drafts its
  charter.
- **Evidence and activation** owns the evidence series ([The platform turns an app flag on from evidence it collected itself](../evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md), accepted),
  the activation window and its disk floor. It reads the free-space series this
  domain's disk template records, and it asks this domain for a way to tell the
  owner when a window fails (#1530, through #2544, which decides the verdict
  route).
- **Data protection and recovery** puts its backup alerts on the one path by
  following the contract (#1665), from the numbers its own backup watcher serves.
- **Names and certificates** owns the domain expiry check (#1622) and its
  route to the contact point (#2067). Its exporter design follows the
  contract; #2544's push route ([One shared push target takes pushed events for notify-only alerts, with no second contact point](decisions/0214-one-shared-push-target-takes-pushed-events-for-notify-only-alerts-with-no-second-contact-point.md)) offers it a way without one, once the
  endpoint is decided.
- **Mesh and network security** owns the scrape bypass (#2118). This domain
  files a request there only when an alert needs a signal past the mesh
  that Telemetry cannot provide (the [Product Lanes Plan](../../../infra/plans/18-product-lanes.md)'s domain map decisions).
- **Operator portal and GitOps** owns Grafana's release and the
  `platform-portal` flag that the path rides on. This domain owns the Helm
  arguments that add the contact point, the root policy and the alerting
  sidecar to that release (`alert-email.ts`, `alert-forwarding.ts`).
- **Secrets** owns secret handling at large. The SMTP login's one Secret,
  `grafana-smtp`, exists only for the contact point, so its stdin apply
  (`smtp-secret.ts`) is claimed here; the two lanes settle it if Secrets'
  charter claims `tools/kore/src/security/`.
- **Host and node** owns the host and its disk. This domain only tells the
  operator when the disk fills.

## Invariants

- **Every alert is notify-only.** Each rule carries
  `enforcement: notify-only`: it tells an operator and never blocks, rolls
  back, scales or turns a flag off
  ([Forward fired Service alerts from the metrics store to Grafana's alert manager](decisions/0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md#decision);
  [Give the platform organization default dashboards, notify-only alerts and default retention](decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md#decision);
  [AGENTS.md](../../principles/platform/README.md), A change activates in stages, each on proof). Making one
  enforce needs a person's approval
  ([Guardrails change automatically and activate with approval](../factory/decisions/0080-guardrails-change-freely-activate-with-approval.md)).
- **One contact point, one alert manager, one owner.** Grafana holds the one
  contact point and the one root policy, and evaluates every rule that is
  routed; no second contact point or alert manager exists
  ([Forward fired Service alerts from the metrics store to Grafana's alert manager](decisions/0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md#decision),
  [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md#decision);
  [AGENTS.md](../../principles/platform/README.md), One owner per resource).
- **The metrics store holds no Grafana credential.** Prometheus loads no
  routed rule, lists no alert manager and mounts no Grafana Secret
  ([Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md#decision)).
- **The address is set at run time, the login is streamed.** No committed file
  names an alert address; it is read from the operator's environment
  ([Forward fired Service alerts from the metrics store to Grafana's alert manager](decisions/0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md#decision):
  "an alert address is set at run time"), and the SMTP login reaches its
  Secret through stdin only
  ([Platform principles](../../principles/platform/README.md), Secrets live only in the secrets store).
- **The path ships dark.** The contact point, the policy and the sidecar exist
  only under `platform-portal` with an address set, and every other
  environment renders as before
  ([Forward fired Service alerts from the metrics store to Grafana's alert manager](decisions/0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md#decision),
  kept by [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)). A new alert renders behind its own flag, which turns on
  only through `harness flag activate` after a recorded live-run outcome
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).
- **Thresholds start provisional.** A default alert's thresholds are
  unmeasured until a soak tunes them, which is why it starts notify-only
  ([Give the platform organization default dashboards, notify-only alerts and default retention](decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md#decision)).
- **Pinned.** Grafana's alerting sidecar runs the same digest-pinned image as
  its dashboard sidecar
  ([Platform principles](../../principles/platform/README.md), Pin everything).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them.

- The alert rules: the Service rules template
  `infra/charts/service-observability/templates/rules.yaml` (the dashboards
  beside it are Telemetry's); the platform rule file
  `infra/observability/config/files/flagged-rules/collector-health.yaml`; the platform alert
  template `platform-alert-rules.yaml`; and the disk template
  `prometheus-disk-rules.yaml` with its vps values. The disk template also
  records the free-space series Evidence and activation reads, because that
  series and the rules share one source and one flag.
- The shared push target: the chart `infra/charts/event-push-target`, which
  renders the Pushgateway Deployment, its ServiceAccount and its ClusterIP
  Service as the component `kore-event-push-target`, gated on
  `event-push-target` and waiting on its Deployment, and the mirror overlays
  `event-push-target.yaml` for vps and managed-example that point its image at
  the platform mirror. Its image defaults sit in the template, so the chart
  needs no values file.
- The Service alert group settings and the alert destination:
  `infra/charts/service-observability/Chart.yaml`, `values.yaml` and
  `values.schema.json`, which the Service rules template reads.
- The probe-failure alert's Helm argument, `alert-probe-rule.ts`, with its
  spec, and its render test `tools/kore/integration/config/service-probe-alert-rule.spec.ts`.
  The argument is passed only to the service-observability component.
- The path: `alert-email.ts` (settings, validation and the contact point's
  Helm arguments), `alert-forwarding.ts` (the alerting sidecar's Helm
  arguments) and `smtp-secret.ts` (the SMTP login's stdin apply), with their
  specs.
- The live alert proof, `tools/kore/src/platform/alert-delivery*`, run by
  `npm run test:live:alert-delivery`, and the alert integration specs under
  `tools/kore/integration/config/`.
- `tools/*/integration/contracts/signals-alerts/**`: the contract tests this
  domain writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed: the evidence recording rules
  (`infra/observability/config/files/rules/services.yaml`, [The platform turns an app flag on from evidence it collected itself](../evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md)) and the
  ConfigMap template that mounts both rule files (`prometheus-rules.yaml`),
  which serve Telemetry and Evidence and activation too; the
  `tools/kore/src/config/` code domain's shared modules (`index.ts`,
  `types.ts`, `overlay-errors.ts`) and the `kore secrets smtp` command in
  `commands-local.ts`, which name the path among many others. The `config`
  code domain straddles charters by design (context map, Dormant domains).

## Capability requests

Signals and alerts files requests against Telemetry (the signals alerts read)
and Mesh and network security (a signal past the mesh that Telemetry cannot
provide). For #3236 it filed #3295 against Telemetry, to stop Prometheus loading
the collector copies while their flag is on. Requests filed against it come
from Evidence and activation (#1530), Data protection and recovery (#1665) and
Names and certificates (#1622, #2067). Capabilities found while drafting this
charter are filed as requests against this domain:

- #3236: the move of the platform rule file's five collector rules and two disk
  rules to Grafana-managed rules, built behind their flags. [Platform alerts for external-dns and certificates are Grafana-managed rules](decisions/0182-platform-alerts-for-external-dns-and-certificates-are-grafana-managed-rules.md)'s live proof
  is still owed.
- #2544: decided by [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md) (refined 2026-12-04) and [One shared push target takes pushed events for notify-only alerts, with no second contact point](decisions/0214-one-shared-push-target-takes-pushed-events-for-notify-only-alerts-with-no-second-contact-point.md), as the
  `event-alert-path` capability. Its in-repository builds are filed as
  follow-ups after the merge.
- #3260, filed against Telemetry: the Prometheus scrape job that reads the
  shared push target while `event-push-target` is on (#3259). Telemetry is
  dormant, so the request waits, unranked. The flag turns on only after a live
  proof, and that proof needs the scrape job.
- [Signals and alerts takes over the data source of the backup alert rules](https://github.com/corekraft/kore/issues/9023): the own data source ends when observability-query-data is on in each environment with database-backups on ([Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md)).

## Open questions

One question is open: how a harness outside the cluster reaches the shared push
target ([One shared push target takes pushed events for notify-only alerts, with no second contact point](decisions/0214-one-shared-push-target-takes-pushed-events-for-notify-only-alerts-with-no-second-contact-point.md)). That step is one-way, and the owner decides it when a
requester needs it. The route of Prometheus's alerting rules is decided: the [Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)
refinement of 2026-12-03 (#3074, option (a)) moves the five collector rules and
the two disk rules to Grafana-managed rules, and Prometheus keeps only recording
rules. #3236 built the Grafana side of that move. The disk alerts and the
collector copies reach a contact point only under `platform-portal` with an
alert address set; without both, Grafana does not load them and no component
evaluates them. Prometheus loads the five collector alerts only while the flag is
off (#3295); Alertmanager is disabled in local and vps, so that copy notifies no
one there.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[Give the platform organization default dashboards, notify-only alerts and default retention](decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md)
(`accepted`),
[Forward fired Service alerts from the metrics store to Grafana's alert manager](decisions/0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md)
(`accepted`),
[Service alert rules are Grafana-managed rules over the Prometheus datasource](decisions/0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)
(`accepted`, refined 2026-12-03 and 2026-12-04),
[Platform alerts for external-dns and certificates are Grafana-managed rules](decisions/0182-platform-alerts-for-external-dns-and-certificates-are-grafana-managed-rules.md)
(`accepted`) and
[One shared push target takes pushed events for notify-only alerts, with no second contact point](decisions/0214-one-shared-push-target-takes-pushed-events-for-notify-only-alerts-with-no-second-contact-point.md)
(`accepted`). They move into `decisions/` here with #2428. [Set telemetry retention per tenant and route alerts through each tenant's Grafana](../telemetry/decisions/0051-telemetry-retention-and-alerting.md), whose
tenant alerting half this domain would build, is Telemetry's; [Wire telemetry as separate pipelines with bounded cardinality](../telemetry/decisions/0019-telemetry-pipeline-wiring.md) is
Telemetry's too.
