---
summary: Attempt 6 on kore-nonprod ran with keycloak-public-route on and passed
hypothesis: With keycloak-public-route on, the realm platform of Keycloak answers on the public host of kore-nonprod.
expected-outcome: The well-known document of the realm answers 200 with a verified certificate and the admin and master paths answer 404.
measurement: Read the run record of attempt 6 on kore-nonprod, head 437a1cb2, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5590
outcome: confirmed
---

# Idea 0301: Prove keycloak-public-route on kore-nonprod with attempt 6

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: keycloak-public-route
- Environment: nonprod
- Build: 414552ea21d7bbf122793e7a682d9c160a482dab
- Wiring: keycloak-public-route on; features sha256:4701c18512815ba7ead5983cf0d8b50f0b715ff2802942c87da017aeb5d66a1d
- Path: infra/charts/platform-keycloak/templates/route-public.yaml
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7669081392
- Recorded: 2026-12-13

Attempt 6, head 437a1cb288c16dedb545e0485d84e152158c98e5 (both passes exit 0): The well-known URL of realm platform answers 200, the certificate verifies, the issuer is https://keycloak.platform.nonprod.corekraft.ca/realms/platform; /, /admin/ and /realms/master/.well-known/openid-configuration answer 404; HTTPRoute keycloak-public is Accepted and ResolvedRefs. Limit: a person login that lands in the app, the app database and the real Undercurrent images are not proven. Screenshots in the comment: sign-in page and template front page.
