---
summary: Run 12 on kore-nonprod ran with app-host-platform-organization on and passed
hypothesis: With app-host-platform-organization on, the Undercurrent host is under the platform organization domain on kore-nonprod.
expected-outcome: The route host is undercurrent.platform.nonprod.corekraft.ca and it is Accepted on kore-gateway.
measurement: Read the run record of run 12 on kore-nonprod, head 41a901d1, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5558
outcome: confirmed
---

# Idea 0290: Prove app-host-platform-organization on kore-nonprod with run 12

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: app-host-platform-organization
- Environment: nonprod
- Build: f3da985264cafce10d0d2a7e2fdb039ba4f99628
- Wiring: app-host-platform-organization on; features sha256:c1846e4c6f352f8f866e927d476e580061145ff1cfb91093c35a673b76575cfe
- Path: tools/kore/src/platform/golden-path-args.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7667791556
- Recorded: 2026-12-13

Run 12, head 41a901d13ee26a9832c9416f7bbc36218a307a98: HTTPRoute host undercurrent.platform.nonprod.corekraft.ca Accepted on kore-gateway. Limits: the run used template images for Undercurrent, an internal gateway, no public name and no public certificate.
