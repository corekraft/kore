---
status: proposed
scope: platform
summary: Refines the consequences of ADR 0222 and ADR 0191. Behind decision-no-default-advisor, a decision brief that names no default goes to the advisor, not to an owner wait, unless the owner keeps it by the hard-limit or reserved matcher. A one-way door still never defaults on silence.
date: 2026-12-06
last-verified: 2026-12-06
---

# ADR 0226: A no-default brief the owner does not keep goes to the advisor

Refines: [ADR 0222](0222-the-owner-keeps-only-money.md) (its consequence that a brief naming no default still waits as one-way) and [ADR 0191](0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md) (its rule that a one-way door never defaults).

## Status

Proposed on issue #3268 under ADR 0215 rule 4: the loop changes its own routing, so the change is a harness idea with a primary metric and a window ([idea 0133](../ideas/0133-no-default-brief-to-advisor.md)), and a Sonnet challenger on a different model than its author runs before it merges. The record becomes accepted when that challenger passes and the change merges. The flag it adds stays off, in every overlay, until the loop activates it in `local` after a recorded outcome (ADR 0215 rule 7).

## Context

ADR 0222 keeps money and the owner's stop with the owner, and sends every other question to the advisor or to a challenged brief. Its consequences name one gap: a brief that names no default still waits as a one-way door. On 2026-12-05 that gap held 35 decisions in the owner's inbox. A brief with no default cannot take one on silence, so it waits until the owner answers, even when nothing in it touches money, the charter, or a reserved category.

ADR 0191 and ADR 0222 both say a one-way door never defaults on silence. That rule stays. What is wrong is the place such a brief waits: the owner, when the factory's advisor could decide it.

## Decision

1. **A no-default brief the owner does not keep goes to the advisor.** Behind the local overlay's `decision-no-default-advisor` flag, a decision brief whose default is `none` is reported as the route `advisor` (the decision schedule's action is `advisor`, and the inbox does not list it). The lead spawns the advisor for it.
2. **The owner keeps a no-default brief when any of these holds:**
   - the charter matcher names a hard limit (money, the charter files, `hold all`) or a secret path (`matchedBy(text, true)`);
   - the reserved matcher names a reserved category, other than `product-scope` and `architecture`, which ADR 0215 gives a default (`reservedCategory(text)`);
   - the brief declares the `other-reserved` category.
     The matched text is the question, the recommendation and the options. A kept brief is listed for the owner as one-way, so it counts in the scorecard.
3. **A one-way door never defaults on silence.** A no-default brief has no default to take, so the flag never acts on it: it posts nothing, records nothing, labels nothing and closes nothing. Its action is `advisor` or, when the owner keeps it, the existing one-way route.
4. **The flag is off in every overlay.** The catalog entry applies to `local` only. The loop activates it in `local` after a confirmed outcome (ADR 0215 rule 7). A `false` overlay value leaves every route exactly as ADR 0222 and ADR 0191 state it.
5. **The charter is not edited.** ADR 0215, ADR 0222, `decision/reserved.ts`, `decision/hard-limits.ts` and the charter gate are unchanged. ADR 0222 keeps its text; this ADR is the dated refinement of its consequence, and ADR 0191 gets a dated note that points here.

## Consequences

- The owner's inbox lists fewer one-way briefs: a no-default brief whose text names no hard limit, secret path or reserved category no longer waits for the owner. The scorecard counts what the owner still keeps.
- A challenger escalation or an unreadable verdict on such a brief no longer sends it to the owner while the flag is on. The advisor reads it and decides, as ADR 0222 already sends a doubted brief to the advisor. This is the one case where the flag widens the factory's decisions beyond the matcher, and the metric below watches it through the guard.
- The idea that measures this is [idea 0133](../ideas/0133-no-default-brief-to-advisor.md): the primary metric is the owner-routed decision count over 14 days, which must go down, and the guard is the revert rate after merge, which must not go up.
