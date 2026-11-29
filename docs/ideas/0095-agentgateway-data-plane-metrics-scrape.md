---
summary: Scrape the agentgateway data plane into Prometheus, behind agentgateway-data-plane-metrics
hypothesis: Annotating the data-plane pods for the chart's pod scrape lets Prometheus scrape them and read their request series, with the ambient capture bypass on
expected-outcome: up for both data-plane pods is 1 and sum by (route, status) of agentgateway_requests_total returns series
measurement: The live query in docs/operations/agentgateway-data-plane-series.md, steps 3 and 4, with both flags on in a throwaway overlay copy
safety-pattern: feature-flagged
date: 2026-11-28
issue: https://github.com/corekraft/kore/issues/2137
outcome: confirmed
---

# Idea 0095: Scrape the agentgateway data plane into Prometheus

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: agentgateway-data-plane-metrics
- Environment: local
- Evidence: live-proof-2118 on 80fe2c28 (#2118 comment 7247082363): kore local up exit 0 22:41:51Z-22:53:50Z; up{job=kubernetes-pods} 1 for kore-gateway-7887756dc5-7qvx6; sum by (route, status) (agentgateway_requests_total) returned delivery-probe, golden-path-example and keycloak route series
- Recorded: 2026-11-28

With both flags on, Prometheus scrapes the data plane (up 1) and the request series return per route
