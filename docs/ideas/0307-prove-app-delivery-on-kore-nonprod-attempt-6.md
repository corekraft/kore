---
summary: Attempt 6 on kore-nonprod ran with app-delivery on and passed
hypothesis: With app-delivery on, the Argo CD applications of kore-nonprod are Synced and Healthy.
expected-outcome: The eight Argo CD applications are Synced and Healthy and the app answers on its public host.
measurement: Read the run record of attempt 6 on kore-nonprod, head 437a1cb2, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5598
outcome: confirmed
---

# Idea 0307: Prove app-delivery on kore-nonprod with attempt 6

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: app-delivery
- Environment: nonprod
- Build: 39bc51e88fcf2ee4135531b678147fc4c2eeddfc
- Wiring: app-delivery on; features sha256:4701c18512815ba7ead5983cf0d8b50f0b715ff2802942c87da017aeb5d66a1d
- Path: tools/kore/src/platform/golden-path-delivery.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7669081392
- Recorded: 2026-12-13

Attempt 6, head 437a1cb288c16dedb545e0485d84e152158c98e5 (both passes exit 0): Eight Argo CD applications Synced and Healthy; the public app host answers 200 and /api/me answers 302. The front page is still the template image. Not proven: the release file of the first real image. Limit: a person login that lands in the app, the app database and the real Undercurrent images are not proven. Screenshots in the comment: sign-in page and template front page.
