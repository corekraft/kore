---
summary: Run 12 on kore-nonprod ran with golden-path-signin on and passed
hypothesis: With golden-path-signin on, an anonymous call is sent to the Keycloak login and a signed-in call answers 200 on kore-nonprod.
expected-outcome: /api/me answers 302 to the login of realm platform without sign-in, and 200 with sign-in.
measurement: Read the run record of run 12 on kore-nonprod, head 41a901d1, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5562
outcome: confirmed
---

# Idea 0294: Prove golden-path-signin on kore-nonprod with run 12

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: golden-path-signin
- Environment: nonprod
- Build: 1591109d4022ac7c14d60d648fbaf122999f70a1
- Wiring: golden-path-signin on; features sha256:c1846e4c6f352f8f866e927d476e580061145ff1cfb91093c35a673b76575cfe
- Path: tools/kore/src/platform/golden-path-delivery.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7667853531
- Recorded: 2026-12-13

Run 12, head 41a901d13ee26a9832c9416f7bbc36218a307a98: the redirect chain /api/me 302 to the login of realm platform; check 7 shows signed-in 200 and anonymous 302 through a port-forward of the gateway. Limits: the run used template images for Undercurrent, an internal gateway, no public name and no public certificate.
