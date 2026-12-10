---
status: accepted
summary: The light path has no effect while factory-merge is on, and the change that adds factory-merge decides the light pull requests; the light-path flag stays off in local until its proof is recorded.
date: 2026-12-10
last-verified: 2026-12-10
---

# ADR 0247: The light path has no effect while factory-merge is on

Source: [`infra/plans/11-agent-delivery-loop.md`](../../../../infra/plans/11-agent-delivery-loop.md)

Refines: [The judge approves a pull request through its own tool before it merges](0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md)

## Context

The light path is a route for a pull request that declares the no-behaviour-change or feature-flagged pattern. It lets one writer and one judge merge the pull request, with no principles-review session in the path. The advisor decided it on [the advisor's decision on the light path](https://github.com/corekraft/kore/issues/4255#issuecomment-7571170655), under the parent [Light path: a no-behaviour-change or flag-off pull request merges with one writer and one judge](https://github.com/corekraft/kore/issues/4230).

The full path runs three sessions for each pull request, and the light path targets two. The record of [A deterministic merge tool merges on the principles review verdict](0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md) names a flag, `factory-merge`. The flag catalog does not hold it. So the merge route in force is the one that [The judge approves a pull request through its own tool before it merges](0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md) sets: the judge approves the pull request and then merges it.

## Decision

The light path has no effect while `factory-merge` is on. The change that adds `factory-merge` decides the light pull requests.

This record replaces no sentence of [A deterministic merge tool merges on the principles review verdict](0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md). It is written now, as an accepted record, and not as a proposal.

The light path is behind the `light-path` flag. The flag is a harness flag that applies to `local`, and it is `false` there. It turns on only through `harness flag activate`, after a verification outcome for it is recorded in local.

The flag does not turn on before a sampling ticket merges. The sampling ticket is not yet filed, so it has no title or link here. Its work: start a Sonnet principles review of each picked light merge after the merge, record its result, and set the flag off with an issue when a limit that the ticket sets is passed. The sample adds 0.2 sessions for each light merge.

## Consequences

- While `light-path` is off in local, the merge path runs as the records it refines state. Nothing changes.
- While `factory-merge` is on, the light path has no effect. The change that adds `factory-merge` decides the light pull requests.
- A rule break that the judge finds on a light pull request goes back to the writer. The light path does not waive a rule.
- The flag's effect and its measure are in [A light pull request merges with one writer and one judge](../../../ideas/0194-a-light-pull-request-merges-with-one-writer-and-one-judge.md).
- This record grants no permission and turns no flag on.
