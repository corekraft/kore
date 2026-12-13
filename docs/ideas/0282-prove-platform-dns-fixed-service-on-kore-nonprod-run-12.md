---
summary: Run 12 on kore-nonprod ran with platform-dns-fixed-service on and passed
hypothesis: With platform-dns-fixed-service on, CoreDNS rewrites the environment domain to the gateway Service on kore-nonprod.
expected-outcome: CoreDNS rewrites nonprod.corekraft.ca to the gateway Service after both passes.
measurement: Read the run record of run 12 on kore-nonprod, head 41a901d1, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5550
outcome: confirmed
---

# Idea 0282: Prove platform-dns-fixed-service on kore-nonprod with run 12

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: platform-dns-fixed-service
- Environment: nonprod
- Build: 0a907a90fffa1e4daccaaf122345251a4f919c32
- Wiring: platform-dns-fixed-service on; features sha256:c1846e4c6f352f8f866e927d476e580061145ff1cfb91093c35a673b76575cfe
- Path: infra/charts/platform-dns/templates/custom-dns.yaml
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7667791556
- Recorded: 2026-12-13

Run 12, head 41a901d13ee26a9832c9416f7bbc36218a307a98: CoreDNS rewrites nonprod.corekraft.ca to the gateway Service. Limits: the run used template images for Undercurrent, an internal gateway, no public name and no public certificate.
