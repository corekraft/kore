---
summary: One live run on kore-vps proves that cert-manager makes the vps CA inside the cluster
hypothesis: With in-cluster-ca on, kore platform up makes the vps CA inside the cluster and the platform converges on kore-vps
expected-outcome: The kore-local-ca ClusterIssuer is Ready, the kore-local-tls Secret is issued, the in-cluster registry runs and kore platform up exits 0
measurement: One kore platform up --environment vps run from a pushed commit with only in-cluster-ca on, then kore platform status --environment vps --json
safety-pattern: feature-flagged
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/3962
---

# Idea 0185: in-cluster-ca proves in vps
