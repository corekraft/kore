---
status: accepted
summary: Refines "The judge approves a pull request through its own tool before it merges": merge is deployment; the merge tool merges a head the principles review permits once required checks are green and the head is unchanged, with no judge pane or owner prompt.
date: 2026-11-23
last-verified: 2026-12-03
---

# ADR 0187: A deterministic merge tool merges on the principles review verdict

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 5](../../../../infra/plans/11-agent-delivery-loop.md#step-5-judge-and-merge)

Refines: [The judge approves a pull request through its own tool before it merges](0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md)

## Context

Merging to `main` is deployment. [The judge approves a pull request through its own tool before it merges](0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md) has the judge pane approve and then
run `judge merge` after the precheck. The precheck is already deterministic;
the judge pane adds a second model judgment after the principles review, and
the factory's principles review already judges the whole feature at the exact
head against the safety patterns.

## Decision

- **The principles review decides.** It judges the encompassing feature at the
  exact head: a flag preserving the off path, dark code with no live caller,
  branch by abstraction, an isolated parallel run, a compatible expand or
  contract step, or a bounded strangler fig. It rejects an unprotected
  transition even with green CI, and answers "not applicable, safe to deploy"
  for a change with no runtime behaviour.
- **The merge tool merges.** When the verdict permits, every required check is
  green, and the head is the one reviewed, the merge tool approves under the
  `kore-judge` App identity ([Writer panes act as the owner and the judge is an App](0122-writer-panes-act-as-the-owner-and-the-judge-is-an-app.md)) and squash-merges with the head as its
  precondition (`--match-head-commit`). There is no judge pane, second model,
  owner prompt or activation step in between.
- **A flag guards it.** Behind `factory-merge` (off). Until it is on, [The judge approves a pull request through its own tool before it merges](0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md)
  holds.

## Consequences

- The judge pane leaves the merge path. `judge approve` and `judge merge` run
  from the tool, which still refuses a moved head and an author approving
  their own PR.
- The principles review's job widens from the AGENTS.md rules to the whole
  feature's safety pattern; its live definition keeps `review post`.
- Lab cases: `.claude/factory/principles-review/expectations.md`.

## How this was decided

By the owner in the factory adoption session of 2026-11-23, after the herdr lab
passed every case for the factory roles in three consecutive runs.

## Refinement, 2026-12-10: the merge tool reads a carried verdict

Behind the `verdict-carry` flag, which is off, the merge tool reads the
principles verdict through the same carry rule: a verdict given on an earlier
head counts for the head it merges at when the git tests pass. It still refuses
a head that a newer blocking verdict covers, and it still refuses a bare owner
review that is not at its exact head. The tests are in [The judge carries a verdict across a clean merge of main, read at merge time](0250-the-judge-carries-a-verdict-across-a-clean-merge-of-main-read-at-merge-time.md).
