---
summary: Each app, suborg and release in the Kore API has the same status shape: conditions, one Ready and an observed generation
hypothesis: Each app, suborg and release in the Kore API has the same status shape. It has a list of conditions, one top-level Ready from them, and an observed generation that shows a stale status. Then one call tells an agent or a person if a resource is ready, and if not, why.
expected-outcome: Each resource kind has the conditions, Ready and the observed generation. An agent answers why a resource is not ready in less time.
measurement: For each resource kind, check that the status has the conditions, Ready and the observed generation. Record the time for an agent to answer why a resource is not ready, with and without the status shape.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5514
---

# Idea 0274: Each Kore API resource reports conditions and one Ready

## Context

Lane: kore-api-lead. The Kore API has no status model now. Each observer needs this status shape, so it is the base of the observe step.
