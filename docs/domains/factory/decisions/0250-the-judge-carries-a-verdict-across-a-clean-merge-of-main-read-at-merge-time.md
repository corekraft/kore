---
status: accepted
summary: A verdict on a branch carries to its new head when a merge of main alone left the branch's own change the same, read at merge time behind the verdict-carry flag, which is off and posts nothing.
date: 2026-12-10
last-verified: 2026-12-10
---

# ADR 0250: The judge carries a verdict across a clean merge of main, read at merge time

Source: [Evidence on Every Pull Request, in the Product Lanes Plan](../../../../infra/plans/18-product-lanes.md#step-7-evidence-on-every-pull-request)

Refines: [Every pull request carries evidence tied to its head commit](../../../decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md), [The judge approves a pull request through its own tool before it merges](0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md), [A deterministic merge tool merges on the principles review verdict](0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md)

## Context

The judge gives four verdicts on a pull request: the principles review, the
challenger, the evidence status and the approval. Each is bound to the commit
it reviewed, its head. A merge of main moves the head, so each merge of main
sends the pull request back through review, even when the merge changed
nothing in the pull request's own files.

In the flow report for 2026-12-08 to 2026-12-10, the merge stage waited 1.18
hours for each of 155 merged changes, and the judge ran 122 delta re-reviews.
The advisor's [decision on carrying verdicts](https://github.com/corekraft/kore/issues/4252#issuecomment-7571271623)
classified the re-reviews: 12 of 140 followed a merge of main alone, about 2.1
percent of the wait. The question came from [Keep review, challenger and evidence verdicts valid across a clean rebase, or batch merges](https://github.com/corekraft/kore/issues/4231).

## Decision

1. **A verdict carries at read time.** The judge reads a verdict given on an
   earlier head H1 as valid for a later head H2 only when four git tests pass.
   Each runs with `git --no-replace-objects`, and M is the commit of main that
   GitHub reports. The base branch must be main.
   - T1: H1 is an ancestor of H2.
   - T2: M and H1 have one merge base, B1, and M and H2 have one merge base, B2.
   - T3: the diff of the pull request's change from B1 to H1 is byte-identical
     to the diff from B2 to H2.
   - T4: each commit on the first-parent path from H1 to H2 has two parents, its
     second parent is an ancestor of M, and merging its two parents gives its
     tree. The last commit on that path has H1 as its first parent.

   Any failed or unreadable step means no carry. The verdicts that may carry
   are the approval, the send-back, the principles review, the challenger, the
   evidence status and the evidence profile.

2. **The carry posts nothing.** It adds no approval, status, marker or check
   run. It only reads.
3. **The newest verdict wins.** Over the carried heads, a later send-back,
   finding or disagreement blocks. A judge-signed approval carries. A bare
   owner review does not: it counts at its exact head only, as it does today.
4. **The flag `verdict-carry` is off in local.** With it off, the judge reads
   only the current head, as it does now. The code then records "would carry"
   with the old and new head, and changes no result.
5. **Turning it on is a later step, for local only.** It goes on in local after
   a recorded live outcome shows one carry and one refusal, and
   `harness flag activate` turns it on. The change needs a harness idea with a
   primary metric and a window, and a challenger on another model than the
   author must agree. No other environment is covered.
6. **The full job still runs on the new head,** and the strict policy and the
   main ruleset stay as they are.
7. **The queue waits for required checks behind the same flag.** With
   `verdict-carry` on, `queue merge` gives an approved head whose required check
   is still pending (`check`, and `scan` outside app mode) a `wait-checks` step
   that names the checks, and the run goes on to the next pull request. With the
   flag off, the plan is unchanged. Turning the flag on therefore also turns on
   this queue behaviour, under the same local-only scope. The wait is needed
   because `judge merge` refuses a head whose `check` job is not green, and a
   refused land stops the whole queue run, so a land attempt on a pending check
   would block every pull request behind it. The wait shares the flag because
   both changes alter which pull request lands in local, so one recorded live
   outcome and one activation cover both. The work is
   [Make the merge queue wait for the required checks before it lands](https://github.com/corekraft/kore/issues/4282).

## Consequences

- The carry removes the re-reviews that follow a merge of main alone. That is a
  small share of the merge-stage wait, so this decision does not halve the
  wait. The rest needs its own ticket.
- The git tests show that the pull request's own change is the same. They do not
  show that the change means the same on the new main. Two pull requests that
  each pass alone can change behaviour together, and only the full job catches
  that.
- The author rules of each record stay as they are. The principles review
  keeps its scope.
- The measure of the carry is [Carry a judge verdict across a merge of main alone](../../../ideas/0198-carry-verdict-across-merge-of-main.md).
- [No judge starts on a pull request that conflicts with main](../../../ideas/0156-judge-starts-on-current-branch.md) is narrowed to conflicts, because
  the carry takes the behind-main case. Its refusal of a behind branch would
  otherwise overlap the carry.
- The carry rule itself is not part of this record. This record and its flag
  come first, and the rule is built behind the flag.
