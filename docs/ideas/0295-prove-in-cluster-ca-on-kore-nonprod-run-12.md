---
summary: Run 12 on kore-nonprod ran with in-cluster-ca on and passed
hypothesis: With in-cluster-ca on, the truststore init of the Undercurrent pods succeeds and the cluster certificates are Ready on kore-nonprod.
expected-outcome: The truststore init exits 0, the BFF is 1/1 and the ClusterIssuer kore-local-ca is Ready.
measurement: Read the run record of run 12 on kore-nonprod, head 41a901d1, and the read of the issuer posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5575
outcome: confirmed
---

# Idea 0295: Prove in-cluster-ca on kore-nonprod with run 12

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: in-cluster-ca
- Environment: nonprod
- Build: 06848e32c6ebbdbdf5c9b364299055b6eeebf85e
- Wiring: in-cluster-ca on; features sha256:c1846e4c6f352f8f866e927d476e580061145ff1cfb91093c35a673b76575cfe
- Path: infra/charts/platform-certificate/templates/ca.yaml
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7668113267
- Recorded: 2026-12-13

Run 12, head 41a901d13ee26a9832c9416f7bbc36218a307a98 (comment https://github.com/corekraft/kore/issues/4954#issuecomment-7667791556): truststore init exit 0, BFF 1/1, all certificates Ready; the owner-relay read in the cited comment shows ClusterIssuer kore-local-ca Ready=True. Limits: template images, internal gateway, no public name and no public certificate.
