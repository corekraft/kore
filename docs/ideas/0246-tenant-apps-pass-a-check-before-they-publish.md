---
summary: Each app keeps a spec.md of its expected behaviour and has staging slots with their own URL and test data. An agent-run browser test passes before it goes live
hypothesis: A tenant app must pass an agent-run browser test of its spec.md in a staging slot before it goes live. Then fewer broken releases reach its users.
expected-outcome: A release that breaks a behaviour in spec.md stops in its staging slot and does not go live.
measurement: Release a test app twice on kore-nonprod, once with a broken behaviour; count the releases that go live.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5439
---

# Idea 0246: A tenant app passes a check before it publishes

## Context

The owner took this idea from the Uber blog post on Vibe, its internal platform for AI-built apps (https://www.uber.com/ca/en/blog/ai-vibe-coding/), on 2026-12-13.

It applies the Kore proof gate to tenant apps. It is near [Prove an app flag in a preview app inside prod before its real namespace](https://github.com/corekraft/kore/issues/1562). Research must find the number of staging slots and the test agent. Lane: app-delivery-lead.
