---
summary: Argo CD delivers the Undercurrent Service record in local, behind the undercurrent-delivery flag
hypothesis: With undercurrent-delivery on, Argo CD delivers the Undercurrent Service record in local, and its workload runs in the undercurrent--local namespace behind its own Gateway.
expected-outcome: golden-path-undercurrent, service-records and golden-path-example are Synced and Healthy, and the Undercurrent host answers over HTTPS.
measurement: A local live run of kore platform up from a proof commit with the flag on, recorded as a live-run verification outcome.
safety-pattern: feature-flagged
date: 2026-12-08
issue: 3846
---

# Idea 0145: Argo CD delivers Undercurrent in local
