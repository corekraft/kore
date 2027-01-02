---
status: accepted
summary: Bugs, security findings, broken rules and static findings block a merge, and each other finding is a note.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0527: A review finding blocks a merge only when it is a bug, a security finding, a broken rule or a static finding

Source: [`infra/plans/30-agent-factory.md` § Records](../../../../infra/plans/30-agent-factory.md#records-decisions)

Refines: [A deterministic merge tool merges on the principles review verdict](0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md). The fixed merge check adds the blocking rule to that decision. The rule applies only with the flag factory-merge on.

## Context

The review of a change returns findings. The fixed merge check must know which findings stop a merge. Without one rule, each merge gets a different answer. The measured misses of the review are in [The Haiku review is one input to a merge, and the record lists its measured misses](0526-the-haiku-review-is-one-input-to-a-merge-and-the-record-lists-its-measured-misses.md).

## Decision

With the flag factory-merge on, the fixed merge check applies these rules. Until the flag is on, the merge tool keeps its rule.

1. Four kinds of finding block a merge: a bug, a security finding, a broken rule and a static finding.
2. Each other finding is a note. The tool shows each note to the author of the change. A note does not block a merge.
3. A finding with a kind that the check does not know blocks the merge. The check names the finding, so that a person or the tool can give it a kind.

## Consequences

- A note does not stop a merge. A finding that is wrongly a note can let a defect reach main. The measured misses in [The Haiku review is one input to a merge, and the record lists its measured misses](0526-the-haiku-review-is-one-input-to-a-merge-and-the-record-lists-its-measured-misses.md) show that this happens.
- The four kinds are the whole rule. A fifth kind that blocks a merge needs a new record.
- Rule 3 follows [Fail closed](../../../principles/platform/fail-closed.md). A finding that the check cannot read is no proof that the change is safe.
