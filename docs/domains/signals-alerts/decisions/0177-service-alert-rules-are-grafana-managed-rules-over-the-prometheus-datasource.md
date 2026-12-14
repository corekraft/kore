---
status: accepted
summary: Service alert rules are provisioned into Grafana over the Prometheus datasource and route to the single contact point; Prometheus keeps the platform rule file and no longer pushes alerts to Grafana.
date: 2026-11-22
last-verified: 2026-12-04
---

# ADR 0177: Service alert rules are Grafana-managed rules over the Prometheus datasource

Source: [`infra/plans/15-next-horizon.md` § Parked Owner Questions](../../../../infra/plans/15-next-horizon.md#parked-owner-questions)

Refines: [Forward fired Service alerts from the metrics store to Grafana's alert manager](0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md)

## Context

[Forward fired Service alerts from the metrics store to Grafana's alert manager](0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md) sent fired Service alerts from the metrics store to Grafana's own
alert manager, at `/api/alertmanager/grafana` with the Grafana admin password
read from a mounted file, and kept the Service rules in the metrics store's
rule file. Grafana 12.3.1 cannot accept pushed alerts: the alert POST answers
400 for a bare array and 404 `data source not found` for the wrapped body (#1732),
and the live delivery proof (#1118, 2026-11-22) failed at `alert not forwarded`
with Prometheus sending every alert to a 400 (#1118). The source of Grafana 9.5
through 13.3 shows that the only alert POST route proxies to an Alertmanager
data source, so no version in that range receives pushed alerts. [Forward fired Service alerts from the metrics store to Grafana's alert manager](0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md) had
rejected Grafana-managed rules because the Service rules would then live in two
places; the owner decided on 2026-11-22 to take that option, with a single owner
for the Service rules.

## Decision

- **Grafana evaluates the Service rules.** The service-observability chart
  renders them as Grafana-managed alert rules in the ConfigMap
  `kore-service-rules`, labelled `grafana_alert: "1"`. Each rule queries the
  Prometheus datasource (uid `prometheus`). Grafana's one root policy routes
  what fires to the one platform contact point, as before.
- **Grafana loads them through its alerting sidecar.** Under `platform-portal`
  with an alert address set, the Grafana release gains the sidecar for alerting
  provisioning. It reads only ConfigMaps labelled `grafana_alert=1` in
  `observability`, and asks Grafana to reload them.
- **Prometheus keeps the platform rule file only.** It no longer loads Service
  rules, no longer lists Grafana as an Alertmanager, and no longer mounts the
  Grafana admin Secret. Its alerting stays disabled.
- **The gate is unchanged.** Under `platform-portal` and an address only; every
  other environment renders as before.

This refines [Forward fired Service alerts from the metrics store to Grafana's alert manager](0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md): its forwarding target, its Service rule owner, its mounts
and its admin password are replaced. Its notify-only label and its gate stay.

## Consequences

- One owner holds the Service rules and the contact point, Grafana, so the
  Grafana admin password is no longer mounted into the metrics store.
- The live alert proof reads the rule state from Grafana's rules API, not from
  Prometheus, and runs from the Grafana pod.
- The chart edit moves the content-addressed chart lock.
- A live run owes the proof: that Grafana accepts the provisioned rules, that
  the sidecar reloads them, and that a fired alert reaches the contact point
  (#1118, #1732). Until that run is green no outcome is recorded.

## Refinements (2026-12-03, the route of the Prometheus rules, #3074)

Recorded from the owner's decision on
[#3074](https://github.com/corekraft/kore/issues/3074), option (a), approved
on 2026-12-03. [Platform alerts for external-dns and certificates are Grafana-managed rules](0182-platform-alerts-for-external-dns-and-certificates-are-grafana-managed-rules.md)
names #3074 as the separate brief that its Consequences wait for, and this
refinement is that decision. It refines the Prometheus bullet of the Decision
above and leaves the rest of this ADR standing.

- **The five collector rules and the two disk rules move to Grafana.** The
  collector rules in `platform.yaml` and the disk rules `KoreVolumeFillHigh`
  and `KoreNodeFilesystemCritical` become Grafana-managed rules over the
  Prometheus datasource, in the same folder and with the same notify-only
  labels as the Service rules. Grafana's one root policy routes what fires to
  the one contact point. The collector rules sit behind a new flag that starts
  off; the disk rules stay behind `prometheus-disk-alerts`.
- **Prometheus keeps only recording rules.** Once the move is built, the
  platform rule file holds no alerting rule, and Prometheus alerting stays
  disabled. Its recording rules stay where they are, including
  `kore:node_filesystem_free_ratio`, which Evidence and activation reads. This
  replaces "Prometheus keeps the platform rule file only" for the alerts that
  move.
- **Decided, not built.** This refinement moves no rule and changes no chart.
  The seven rules stay in Prometheus until the build work under #3236 moves
  them, with a rendered-output test that fails if a rule is dropped. Each flag
  turns on only after a recorded live run.
- **Why.** Every platform alert then has one owner and one route, Grafana
  ([Forward fired Service alerts from the metrics store to Grafana's alert manager](0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md) and [Service alert rules are Grafana-managed rules over the Prometheus datasource](0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)), and no second destination. The cost is that, once the
  flags are on, collector and disk alerts send email to the operator that
  notify nobody today.
- **[Give the platform organization default dashboards, notify-only alerts and default retention](0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md) is not changed here.** Its sentence that Alertmanager serves
  operator alerts from the platform rule files describes the route this
  refinement leaves. After the move the platform rule file holds recording
  rules only, so that sentence would need its own refinement; this one does
  not make it.

## Refinements (2026-12-04, the verdict pointer, #3078)

Recorded from the owner's answer on
[#3078](https://github.com/corekraft/kore/issues/3078), option F, approved on
2026-12-04. It adds a route for one kind of event and leaves the rest of this
ADR standing.

- **A verdict is a named ConfigMap.** When an activation window is refuted or
  inconclusive (#1530), the judge writes a ConfigMap whose name carries the
  verdict's pointer. The ConfigMap holds that pointer and no store. The harness
  record stays the record of the verdict.
- **A notify-only rule reads the ConfigMap's age.** A Grafana-managed rule in
  the same folder, with the same notify-only labels, fires while the named
  ConfigMap is young. It reads the age from the creation time that the cluster's
  state metrics export. The build confirms that series is exported. If it is
  not, the signal comes as a capability request against Telemetry, the charter's
  route for a missing signal. Grafana's one root policy routes what fires, and
  no route or contact point is added.
- **The notice is best-effort.** The rule fires only in a short window after
  the ConfigMap is created. A missed scrape or evaluation loses the notice, not
  the verdict, and the owner is not assured of hearing.
- **Scope.** This serves #1530's refuted and inconclusive verdicts. It does not
  serve #1622 or #2067, or any event that is not a verdict. Those are decided in
  [One shared push target takes pushed events for notify-only alerts, with no second contact point](0214-one-shared-push-target-takes-pushed-events-for-notify-only-alerts-with-no-second-contact-point.md).
- **Decided, not built.** The build adds the route behind a new flag that is
  off in every overlay, so the chart renders byte-identical to main until a
  recorded live proof turns it on
  ([Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).
  How long verdict ConfigMaps are kept is not decided. They stay until a later
  destruction decision.

## Refinements (2026-12-06, the window token, #3485)

Recorded from the advisor's decision on #3258 under [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md) rule 2. It changes
the name of a verdict ConfigMap that the 2026-12-04 refinement fixed, and leaves
the rest of this ADR standing.

- **A verdict's name carries its window.** The name is
  `kore-window-verdict-<outcome>-<app>-<flag>-<token>-<window>`. The token is
  the window's start stamp, taken from the outcome record's file name
  `infra/app-outcomes/<environment>/<flag>/<start>_<end>.json` in lowercase, for
  example `20261123t100000000z`. It holds only lowercase letters and digits.
- **Why.** Without the token, a repeat verdict of the same kind has the same
  name. The cluster then updates the object in place and keeps its first
  creation time, so the notice never sees the repeat.
- **Same window, same outcome.** A window judged again to the same outcome keeps
  its name. It is not a new verdict and gives no new notice. A different outcome
  for the same window, or another window of the same kind, has a different name
  and gives a notice.
- **The rule keeps its regex.** Its name pattern already admits the token, and
  it still selects a ConfigMap named without one, so a verdict written before
  this refinement still notifies.
- **Who writes the name.** [A no-default brief the owner does not keep goes to the advisor](../../../decisions/0226-a-no-default-brief-the-owner-does-not-keep-goes-to-the-advisor.md) decides the writer's name function. The
  writer takes the window's start stamp as its input. PR #3477 builds it and is
  not merged yet. The two changes do not wait on each other.
- **Decided, not built.** The flag `window-verdict-alerts` stays off in every
  overlay, so the chart renders byte-identical to main until a recorded live
  proof turns it on.
