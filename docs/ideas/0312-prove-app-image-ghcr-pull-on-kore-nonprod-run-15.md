---
summary: Run 15 on kore-nonprod ran with app-image-ghcr-pull on
hypothesis: With app-image-ghcr-pull on, the app pods and the migrate Job pull the real ghcr.io images by digest.
expected-outcome: The pods run ghcr.io/corekraft/undercurrent images by digest and the migrate Job succeeds.
measurement: Read the run 15 reads of owner-relay on the ticket of the local runs, head bd73bea0.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5644
outcome: confirmed
---

# Idea 0312: Prove app-image-ghcr-pull on kore-nonprod with run 15

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: app-image-ghcr-pull
- Environment: nonprod
- Build: 580b98fea59ae21b9352d24a4ad9786833d52791
- Wiring: app-image-ghcr-pull on; features sha256:7df198c3e98849423c1a751432a397b1e3d4eebbcd6c821e85b4ecbd43642992
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7679066025
- Recorded: 2026-12-13

Run 15, head bd73bea085233c077e5c1f2864ac71b15a635325. The pods run ghcr.io/corekraft/undercurrent/bff@sha256:ce56d3c594fa808091e5b240df063ab79cd9193cc65f8436ecec0efc75f539c9 and frontend@sha256:6a4f35d655079bcd050a80e633fe85950125168c946aaf4c0778fcfe6162f661, 1/1, no restart. Migrations 1 to 3 succeeded. Limit: no line of the reads shows the pull secret by name. The run does not show a need for it.
