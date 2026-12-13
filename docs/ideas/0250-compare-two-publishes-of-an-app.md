---
summary: Each publish records its spec, image digest, flags and config. One call shows the difference between two publishes
hypothesis: Each publish records its spec, image digest, flags and config, and one Kore API call shows the difference between two publishes. Then a person or an agent can see how an app changed without reading git.
expected-outcome: For three publishes with known changes, the compare call names each change and no other change.
measurement: Publish a test app three times with known changes. Run the compare call on each pair, and count the changes that it names correctly, that it misses and that it adds.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5458
---

# Idea 0250: Compare two publishes of an app: what changed and why

## Context

Lane: kore-api-lead. It is near [Decide the contract of the read-only why view](https://github.com/corekraft/kore/issues/5407). The why view traces a behaviour to its decision. This idea compares two publishes of one tenant app. It is part of the run, observe, turn off loop.
