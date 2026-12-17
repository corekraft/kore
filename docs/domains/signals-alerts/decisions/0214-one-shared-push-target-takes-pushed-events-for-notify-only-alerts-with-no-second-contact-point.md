---
status: accepted
summary: One shared push target owned by Signals and alerts takes the events a domain pushes, a rule reads the age of each event, and every alert stays notify-only, with no second contact point, alert manager or route.
date: 2026-12-04
last-verified: 2026-12-04
---

# ADR 0214: One shared push target takes pushed events for notify-only alerts, with no second contact point

Source: [`infra/plans/19-capability-tiers.md` § Tier 1 queue](../../../../infra/plans/19-capability-tiers.md#tier-1-queue)

## Context

An alert reaches the operator only through the one path: a Grafana-managed
rule over the Prometheus datasource, routed by Grafana's one root policy to its
one contact point ([Forward fired Service alerts from the metrics store to Grafana's alert manager](0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md),
[Service alert rules are Grafana-managed rules over the Prometheus datasource](0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)).
Prometheus evaluates series only, so an event that is not a series has no way
onto that path. Two requesters need one: an activation window's record (#1530)
is a harness result, and the domain expiry check (#1622, #2067) reads outside
the cluster. Per-requester exporters, as #2067 designs them, would give each
requester its own component. The owner chose one shared push target instead
(the answer on #3075, option A, approved).

## Decision

- **One shared push target, owned by this domain.** A pinned in-cluster
  component takes the events a domain pushes to it. Prometheus scrapes it. It
  is the only push target, and no requester adds its own.
- **A rule reads the age of each event.** A requester pushes an event's
  timestamp. Its rule is a Grafana-managed rule over the Prometheus datasource
  ([Service alert rules are Grafana-managed rules over the Prometheus datasource](0177-service-alert-rules-are-grafana-managed-rules-over-the-prometheus-datasource.md)),
  reads how long ago the event was pushed, and carries
  `enforcement: notify-only`.
- **No second contact point, alert manager or route.** Grafana's one root
  policy still routes every fired alert to the one contact point. No requester
  adds a route.
- **Every alert stays notify-only.** It tells an operator and changes nothing
  ([Forward fired Service alerts from the metrics store to Grafana's alert manager](0128-forward-fired-service-alerts-from-the-metrics-store-to-grafana-s-alert-manager.md#decision)).
- **The endpoint is not exposed here.** A harness outside the cluster cannot
  reach the push target until the owner decides that exposure. That step is
  one-way, and it goes to the owner when a requester needs it.
- **Built behind a new flag, off.** The component, its scrape job, its catalog
  entry and its rule template render only under that flag. The flag turns on
  only after a recorded live proof ([Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).

## Consequences

- A new in-cluster component and a pinned image. The chart renders
  byte-identical to main until the flag is on.
- Until the owner decides the endpoint, #1530 is not fully served by this
  path. An event pushed from inside the cluster reaches it, and an event from a
  harness outside the cluster does not.
- The push target holds the pushed timestamps, which makes it the one place
  this domain keeps state. The charter says the domain does not store telemetry
  and never owns the signals its rules read. This ADR does not change that
  wording, and the build's review reconciles it.
- A requester may still run its own exporter, as #2067 designs, and follow the
  alert contract. This ADR does not require one.
