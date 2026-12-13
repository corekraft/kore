---
summary: An app owner can give access to a person outside the organization, under a separate access model
hypothesis: An app owner gives access to a person outside the organization under a separate access model. Then an app can have outside users with no change to the organization.
expected-outcome: An outside person gets access to one app only, and the owner can remove that access in one call.
measurement: Give an outside test user access to one test app. Check that the user can open that app and no other app, then remove the access.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5467
---

# Idea 0259: Share an app with people outside the organization

## Context

Lane: tenancy-lead. It follows [Apps are private by default](0248-apps-are-private-by-default.md).
