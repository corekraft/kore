---
summary: Run 15 on kore-nonprod ran with golden-path-follow-main on
hypothesis: With golden-path-follow-main on, the delivery Applications follow main.
expected-outcome: The Applications golden-path-undercurrent and service-records have main as their target revision.
measurement: Read the run 15 reads of owner-relay on the ticket of the local runs, head bd73bea0.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5645
outcome: confirmed
---

# Idea 0313: Prove golden-path-follow-main on kore-nonprod with run 15

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: golden-path-follow-main
- Environment: nonprod
- Build: 3adef188da9901479abe5dc7ad641740fe6ba5f2
- Wiring: golden-path-follow-main on; features sha256:7df198c3e98849423c1a751432a397b1e3d4eebbcd6c821e85b4ecbd43642992
- Path: tools/kore/src/platform/golden-path-delivery.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7679066025
- Recorded: 2026-12-13

Run 15, head bd73bea085233c077e5c1f2864ac71b15a635325. The Applications golden-path-undercurrent and service-records follow main, at 2bd1684da, and are Synced and Healthy. Limit: the read is one moment; it does not show a later commit to main reaching the cluster by itself.

Later update, 2026-12-17: the Limit above is out of date for nonprod. A later commit to main reached the nonprod cluster by itself, with no hand step. The merge of [feat(app-release): move the nonprod undercurrent release to 05e2ffa5](https://github.com/corekraft/kore/pull/6017) at 01:57:17Z moved the nonprod app, and an outside reader saw the page serve it at 01:59:05Z. The merge of [feat(app-release): move the nonprod undercurrent release to 485387a5](https://github.com/corekraft/kore/pull/6029) at 03:15:40Z moved the nonprod app again, and an outside reader saw the page serve it by 03:19:38Z. Each merge alone moved the app. The serve times were read by the undercurrent lead from the page; no link to that read is recorded here yet. This proves the app path only. It does not prove the platform releases.
