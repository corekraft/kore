---
summary: Bypass ambient inbound capture on the agentgateway data-plane pods, behind agentgateway-data-plane-scrape-bypass
hypothesis: With ambient inbound capture bypassed on the data-plane pods, the plaintext scrape on port 15020 reaches /metrics and Prometheus scrapes the pods
expected-outcome: up for both data-plane pods is 1, and the EOF scrape error is gone
measurement: The live query in docs/operations/agentgateway-data-plane-series.md, step 3, with both flags on in a throwaway overlay copy
safety-pattern: feature-flagged
date: 2026-11-28
issue: https://github.com/corekraft/kore/issues/2138
---

# Idea 0096: The ambient capture bypass lets Prometheus scrape the data plane
