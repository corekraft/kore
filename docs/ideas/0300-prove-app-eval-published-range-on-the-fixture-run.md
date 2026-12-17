---
summary: The fixture run of app-images ran with app-eval-published-range on and passed
hypothesis: With app-eval-published-range on, kore eval takes the last published commit as its base.
expected-outcome: The second run shows PUBLISHED_RANGE true and an eval base equal to the last published commit.
measurement: Read the two runs of app-images.yml on the fixture repository, quoted in the comment of undercurrent-lead on the ticket of the app flags.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5587
outcome: confirmed
---

# Idea 0300: Prove app-eval-published-range with the fixture run of app-images

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: app-eval-published-range
- Environment: vps
- Build: 48565475eb820c8f740caa7d2a8fc20b2bea74df
- Wiring: app-eval-published-range on; features sha256:7fae6a9368d131b4a82f123e85181fd00e7585cfd0834a8a817f9de29885c2f8
- Path: .github/workflows/app-images.yml
- Evidence: https://github.com/corekraft/kore/issues/5430#issuecomment-7668976985
- Recorded: 2026-12-13

Run 2 (49086731727) shows PUBLISHED_RANGE true and the eval base of web and api is the last published commit 5a69d3e3ad7864cf8f7c1d3118b9cef4d18c8644, and eval passed. Run 1 had no published tag, so its base was github.event.before. Route R2 accepted by the advisor with conditions (https://github.com/corekraft/kore/issues/5108#issuecomment-7668672938): the run is on the fixture repository corekraft/example-app-images, pin of the full proof SHA b8112cecddc406be94de26195e66a341199ecba3, which reads the vps overlay. Not proven: the plaintext scan on a public image, and the images, history and release pin of Undercurrent. The proof branch is never merged.
