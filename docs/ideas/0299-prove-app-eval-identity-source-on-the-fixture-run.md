---
summary: The fixture run of app-images ran with app-eval-identity-source on and passed
hypothesis: With app-eval-identity-source on, kore eval accepts a source change under no-behaviour-change when its commit names an identity test.
expected-outcome: The run is green, the log shows IDENTITY_SOURCE true, and eval passes on a source change that has an Identity-test trailer.
measurement: Read the two runs of app-images.yml on the fixture repository, quoted in the comment of undercurrent-lead on the ticket of the app flags.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5586
outcome: confirmed
---

# Idea 0299: Prove app-eval-identity-source with the fixture run of app-images

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: app-eval-identity-source
- Environment: vps
- Build: 0f98b1e8af956c1ee92f4e92e11c5df3f9bc981a
- Wiring: app-eval-identity-source on; features sha256:7fae6a9368d131b4a82f123e85181fd00e7585cfd0834a8a817f9de29885c2f8
- Path: .github/workflows/app-images.yml
- Evidence: https://github.com/corekraft/kore/issues/5430#issuecomment-7668976985
- Recorded: 2026-12-13

Fixture runs 49086012014 and 49086731727 are green at the proof pin: IDENTITY_SOURCE true, web and api eval passed on a whitespace-only source change with the trailers Safety-pattern no-behaviour-change and Identity-test tests/identity.test.mjs. The test hash of the page is equal before and after. There is no literal identity line in the log. Route R2 accepted by the advisor with conditions (https://github.com/corekraft/kore/issues/5108#issuecomment-7668672938): the run is on the fixture repository corekraft/example-app-images, pin of the full proof SHA b8112cecddc406be94de26195e66a341199ecba3, which reads the vps overlay. Not proven: the plaintext scan on a public image, and the images, history and release pin of Undercurrent. The proof branch is never merged.
