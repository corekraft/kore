---
summary: Bypass ambient inbound capture on the agentgateway data-plane pods, behind agentgateway-data-plane-scrape-bypass
hypothesis: With ambient inbound capture bypassed on the data-plane pods, the plaintext scrape on port 15020 reaches /metrics and Prometheus scrapes the pods
expected-outcome: up for both data-plane pods is 1, and the EOF scrape error is gone
measurement: The live query in docs/operations/agentgateway-data-plane-series.md, step 3, with both flags on in a throwaway overlay copy
safety-pattern: feature-flagged
date: 2026-11-28
issue: https://github.com/corekraft/kore/issues/2138
outcome: confirmed
---

# Idea 0096: The ambient capture bypass lets Prometheus scrape the data plane

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: agentgateway-data-plane-scrape-bypass
- Environment: local
- Evidence: live-proof-2118 on 80fe2c28 (#2118 comment 7247082363): kore local up exit 0 22:41:51Z-22:53:50Z; bypass annotation on kore-gateway-7887756dc5-7qvx6; up{job=kubernetes-pods} 1 for target 10.42.0.218:15020, lastError empty (run 1 without the bypass: 0, EOF)
- Recorded: 2026-11-28

The ambient inbound-capture bypass lets Prometheus scrape the data plane: up 1 where run 1 had EOF
