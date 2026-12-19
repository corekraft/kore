---
summary: policy-inventory works live in local
hypothesis: With policy-inventory on in local, kore-policy-sync installs one Gatekeeper Config that syncs five kinds (HTTPRoute, Namespace, Organization, PodDisruptionBudget and HorizontalPodAutoscaler), so the workload-defaults constraint can read them.
expected-outcome: If the run holds, the Argo CD application kore-policy-sync is Synced and Healthy, the Gatekeeper Config config in gatekeeper-system syncs the five kinds, its Gatekeeper pod status shows no error, and every retained-data snapshot keeps the UIDs it had before the run. The recorded outcome will read turn-on proven; turn-off not proven
measurement: Read-only gets of the Application and the Config in local, and three retained-data snapshots (before the run, after policy-inventory, at the end) compared by UID
safety-pattern: feature-flagged
date: 2026-12-19
issue: https://github.com/corekraft/kore/issues/6719
---

# Idea 0347: policy-inventory works live in local
