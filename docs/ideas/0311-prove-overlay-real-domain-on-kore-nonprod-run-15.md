---
summary: Run 15 on kore-nonprod ran with overlay-real-domain on and no KORE_PLATFORM_DOMAIN
hypothesis: With overlay-real-domain on, the nonprod overlay gives the real domain nonprod.corekraft.ca to the platform and the app.
expected-outcome: The release values name the real host and the platform wildcard host, and the external wildcard Certificate has the issuer letsencrypt-production.
measurement: Read the run 15 reads of owner-relay on the ticket of the local runs, head bd73bea0.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5643
outcome: confirmed
---

# Idea 0311: Prove overlay-real-domain on kore-nonprod with run 15

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: overlay-real-domain
- Environment: nonprod
- Build: 4d6105f783ecda73b791279d54f1376a1d5b5ddc
- Wiring: overlay-real-domain on; features sha256:7df198c3e98849423c1a751432a397b1e3d4eebbcd6c821e85b4ecbd43642992
- Path: tools/kore/src/config/overlay-files.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7679066025
- Recorded: 2026-12-13

Run 15, head bd73bea085233c077e5c1f2864ac71b15a635325. The release values gateway.hostname is nonprod.corekraft.ca and gateway.platformHostname is *.platform.nonprod.corekraft.ca. The external wildcard Certificate is Ready with issuer letsencrypt-production. Limit: the comment does not quote internalDomain, and the signed-in board and the tile write are not yet shown.
