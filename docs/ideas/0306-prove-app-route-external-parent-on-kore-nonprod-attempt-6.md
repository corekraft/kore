---
summary: Attempt 6 on kore-nonprod ran with app-route-external-parent on and passed
hypothesis: With app-route-external-parent on, the app route has the external Gateway as a second parent on kore-nonprod.
expected-outcome: The public app host answers 200 and /api/me answers 302 through the external Gateway.
measurement: Read the run record of attempt 6 on kore-nonprod, head 437a1cb2, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5595
outcome: confirmed
---

# Idea 0306: Prove app-route-external-parent on kore-nonprod with attempt 6

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: app-route-external-parent
- Environment: nonprod
- Build: 0d74647848c171ec8ad79e4fb0c97741204f75ad
- Wiring: app-route-external-parent on; features sha256:4701c18512815ba7ead5983cf0d8b50f0b715ff2802942c87da017aeb5d66a1d
- Path: infra/charts/golden-path-workload/values.schema.json
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7669081392
- Recorded: 2026-12-13

Attempt 6, head 437a1cb288c16dedb545e0485d84e152158c98e5 (both passes exit 0): The app host answers / with 200 and /api/me with 302 through the external Gateway. Gap: the parent conditions of the route undercurrent-shared were not read. Limit: a person login that lands in the app, the app database and the real Undercurrent images are not proven. Screenshots in the comment: sign-in page and template front page.
