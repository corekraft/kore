---
summary: Run F on kore-nonprod ran with golden-path-signin-after-portal on
hypothesis: With golden-path-signin-after-portal on, the sign-in platform (keycloak and backstage) can install after the portal stage and before the app delivery stage.
expected-outcome: The sign-in platform components install successfully, keycloak is accessible by its public route, and the first operator user can sign in and call the tile API.
measurement: Read the run F reads of owner-relay on issue 4955, head 1d6687b9e.
safety-pattern: feature-flagged
date: 2026-12-14
issue: https://github.com/corekraft/kore/issues/5666
---

# Idea 0316: Prove golden-path-signin-after-portal on kore-nonprod with run F
