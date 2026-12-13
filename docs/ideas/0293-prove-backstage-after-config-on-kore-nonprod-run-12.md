---
summary: Run 12 on kore-nonprod ran with backstage-after-config on and passed
hypothesis: With backstage-after-config on, Backstage installs after its configuration and converges on kore-nonprod.
expected-outcome: Both passes exit 0 and every Application is Synced and Healthy.
measurement: Read the run record of run 12 on kore-nonprod, head 41a901d1, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5561
outcome: confirmed
---

# Idea 0293: Prove backstage-after-config on kore-nonprod with run 12

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: backstage-after-config
- Environment: nonprod
- Build: 6b20f68771600682fbd38af63a5132a35fb21adb
- Wiring: backstage-after-config on; features sha256:c1846e4c6f352f8f866e927d476e580061145ff1cfb91093c35a673b76575cfe
- Path: tools/kore/src/config/backstage-after-config.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7667791556
- Recorded: 2026-12-13

Run 12, head 41a901d13ee26a9832c9416f7bbc36218a307a98: both passes exit 0, all 8 Applications Synced and Healthy. Limits: the run used template images for Undercurrent, an internal gateway, no public name and no public certificate.
