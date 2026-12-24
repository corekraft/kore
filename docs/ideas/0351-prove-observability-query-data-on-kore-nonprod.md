---
summary: Prove the observability-query-data flag on kore-nonprod, so its alerts and dashboards show data
hypothesis: Turning observability-query-data on in kore-nonprod gives Grafana its data sources and Prometheus the Kore rules, so the alerts and dashboards of kore-nonprod show data
expected-outcome: All checks pass on kore-nonprod ten minutes after platform up ends: Grafana signs in as admin and has the prometheus, loki and tempo data sources healthy; Grafana holds a Kore dashboard; Prometheus has the undercurrent--nonprod metric and both collector jobs up; the Kore rule files load with no rule in error; a kore: metric has a value; the five Grafana alert rules are in no error; the kore-platform-email contact point exists; and a test notification to it reports status ok
measurement: Ten checks run on kore-nonprod after platform up at the v0.84.0 release locks on 2026-12-26: sign-in as admin; data sources prometheus, loki and tempo healthy; one or more Kore dashboards; the undercurrent--nonprod metric present; collector jobs otel-collector-exporter and otel-collector-self up; Kore rule files loaded with no rule in error; a kore: metric with a value; five Grafana alert rules with none in error; contact point kore-platform-email present; one test notification reports status ok. A FAIL in the first ten minutes is rerun once after one minute
safety-pattern: feature-flagged
date: 2026-12-24
issue: https://github.com/corekraft/kore/issues/9010
---

# Idea 0351: Prove observability-query-data on kore-nonprod
