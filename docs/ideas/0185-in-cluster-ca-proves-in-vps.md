---
summary: One live run on kore-vps proves that cert-manager makes the vps CA inside the cluster
hypothesis: With in-cluster-ca on, kore platform up makes the vps CA inside the cluster and the platform converges on kore-vps
expected-outcome: The kore-local-ca ClusterIssuer is Ready, the kore-local-tls Secret is issued, the in-cluster registry runs and kore platform up exits 0
measurement: One kore platform up --environment vps run from a pushed commit with only in-cluster-ca on, then kore platform status --environment vps --json
safety-pattern: feature-flagged
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/3962
outcome: confirmed
---

# Idea 0185: in-cluster-ca proves in vps

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: in-cluster-ca
- Environment: vps
- Build: 6fbed3c189e5609a2c35acab4549af059b913447
- Wiring: in-cluster-ca on; features sha256:ffdfa69aa7931affd4c34c255467be603bae2246f7b86da31b40c24f8161f3d5
- Path: kore platform up on vps with the in-cluster CA
- Evidence: live run on kore-vps from proof commit 6fbed3c18 on main 302c4d224, with k3s-packaged-addons-off, host-published-ports and gateway-namespace-marks also on as prerequisites; details on [Deliver kore onto the vps environment](https://github.com/corekraft/kore/issues/1404)
- Recorded: 2026-12-09

kore-local-ca ready: yes. kore-local-tls issued: yes. in-cluster registry running: yes. kore platform up exit 0: yes. The status command exited 1 on two other rows, neither names the CA.
