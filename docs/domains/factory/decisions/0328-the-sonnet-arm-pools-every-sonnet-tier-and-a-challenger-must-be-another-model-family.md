---
status: accepted
scope: factory
summary: The Sonnet writer arm and the break-even pool every Sonnet tier and name each pooled tier in the report, and a challenger counts as independent only when its model is in another model family, so versions of one model are one family
date: 2026-12-21
last-verified: 2026-12-21
---

# ADR 0328: The Sonnet arm pools every Sonnet tier, and a challenger must be another model family

Refines: [Writer cost is read per merged change by the first launch's tier](0125-writer-cost-is-read-per-merged-change-by-the-first-launch-s-tier.md) (the Sonnet tier of the arm and the break-even) and [A no-default brief goes to a Sonnet challenger on another model](../../../decisions/0226-a-no-default-brief-the-owner-does-not-keep-goes-to-the-advisor.md) and [A doubted brief goes to the advisor and a second challenger on a different model](../../../decisions/0227-a-doubted-brief-the-owner-does-not-keep-goes-to-the-advisor-and-a-second-challenger.md) (the rule that a challenger runs on another model).

## Context

Every role and harness default moved to the latest Sonnet, `claude-sonnet-5-6`, on 2026-12-21 (issue [Each role and harness default runs the latest Sonnet, claude-sonnet-5-6](https://github.com/corekraft/kore/issues/8177)). Before the move, a Sonnet writer ran on `claude-sonnet-5-5`. After it, a new run writes on `claude-sonnet-5-6`.

Two readers depended on one exact model ID:

- The Sonnet arm of the writer comparison and the break-even counted only merged changes whose first launch was `claude-sonnet-5-5`. New Sonnet writers would have dropped out of the arm. The arm would have compared Haiku against an older Sonnet, with fewer changes, and it would still have read as the Sonnet arm.
- The challenger check refused a verdict only when its model ID equalled the author's. A `claude-sonnet-5-6` challenger on a change that `claude-sonnet-5-5` wrote then passed as independent, although both are the same model at two versions. The advisor plan already compared families, so the two readers disagreed.

## Decision

- **The Sonnet arm pools every Sonnet tier.** The writer arm and the break-even count a merged change whose first launch is any tier in the Sonnet tier list, which holds `claude-sonnet-5-5` and `claude-sonnet-5-6`. The list is one shared constant.
- **Every report names each pooled tier.** The JSON reports the arm's `tiers` list. The text names both tiers, for example "claude-sonnet-5-5 and claude-sonnet-5-6", so a reader does not attribute a 5.6 result to 5.5.
- **A model family is the model name without its version.** `claude-sonnet-5-5` and `claude-sonnet-5-6` are one family, Sonnet. Haiku, Opus and Fable are each a family of their own. One shared helper reads the family, and every challenger check uses it: the advisor plan, the decision verdict check and the self-change judge check.
- **A challenger is independent only in another family.** A verdict from the author's family is refused, whatever its version. The refusal names both models and says they are in the same family.

## Reasons

- A pooled arm keeps the comparison on the Sonnet writer, whatever version a run launches. Splitting the arm by version would leave the 5.6 side with too few merged changes to read for some time, and the break-even would then not be read.
- The report names the tiers so the pooling is visible. A label that names one tier while the arm pools two misleads the owner who reads it.
- A version bump of one model is not an independent check. An independent challenger must differ in the model's family, as the earlier rule intended.

## Consequences

- The Sonnet arm's history is read across both versions. A figure for the arm does not show which version wrote each change unless the owner reads the tier list. Each tier's count is in the report.
- A challenger on `claude-sonnet-5-6` cannot clear a change that `claude-sonnet-5-5` wrote, and the reverse. A second challenger must come from Haiku or Opus.
- The price table is read for both tiers on 2026-12-21. Every priced figure is dated by that read.
- A revert of the pin move restores the single Sonnet 5.5 tier. The pooled list then holds one tier, and the family rule still applies.
