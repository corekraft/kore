---
status: accepted
summary: The Haiku review reads each change, but it misses known defects, so its misses are recorded and a fixed check decides the merge.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0526: The Haiku review is one input to a merge, and the record lists its measured misses

Source: [`infra/plans/30-agent-factory.md` § Records](../../../../infra/plans/30-agent-factory.md#records-decisions)

Refines: [A deterministic merge tool merges on the principles review verdict](0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md)

## Context

A merge needs a review. Today a model reads the change. The plan [Build five-minute merges](../../../../infra/plans/30-agent-factory.md) lets fixed code decide each merge. The Haiku review is one input to that decision. Before the fixed check uses the review, its measured misses must be on record.

The research [five-minute merges: the facts behind the plan](../../../../docs/research/five-minute-merges.md) measured the review:

- Haiku put 222 findings into three groups. A fixed check can find 65 of them, a run can find 68, and a reader can find 89. 63 of the 222 are defects.
- On 21 known defects in 16 pull requests, Haiku found 9 in each of two runs. Sonnet found 11.
- Haiku with the two draft skills found 12 defects. It wrote 65 findings. Sonnet wrote 36.
- In a sample of 14 new findings, at least one was wrong.

## Decision

1. The Haiku review reads each change. Its findings are inputs to the merge. The blocking rule is separate:
   - [A review finding blocks a merge only when it is a bug, a security finding, a broken rule or a static finding](0527-a-review-finding-blocks-a-merge-only-when-it-is-a-bug-a-security-finding-a-broken-rule-or-a-static-finding.md)
2. With the flag factory-merge on, the fixed merge check decides each merge. It reads the findings, the checks, the proof and the state of main. It asks no model. Until the flag is on, the merge tool keeps its rule.
3. The measured misses above are the baseline. A new measurement replaces the baseline. The new record names its date and its sample size.

## Consequences

- A defect that the review misses can reach main. The group run and the automatic reverts limit how long it stays there. See [A tool reverts a bad change that is not live, and it tells the owner about a live change](0528-a-tool-reverts-a-bad-change-that-is-not-live-and-it-tells-the-owner-about-a-live-change.md).
- The measurements have limits. The correctness of most new findings is not verified, and a person read only a sample. This record claims no more than the sample shows.
