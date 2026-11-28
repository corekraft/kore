---
summary: Scrape the agentgateway data plane into Prometheus, behind agentgateway-data-plane-metrics
hypothesis: Annotating the data-plane pods for the chart's pod scrape lets Prometheus scrape them and read their request series, with the ambient capture bypass on
expected-outcome: up for both data-plane pods is 1 and sum by (route, status) of agentgateway_requests_total returns series
measurement: The live query in docs/operations/agentgateway-data-plane-series.md, steps 3 and 4, with both flags on in a throwaway overlay copy
safety-pattern: feature-flagged
date: 2026-11-28
issue: https://github.com/corekraft/kore/issues/2137
---

# Idea 0095: Scrape the agentgateway data plane into Prometheus
