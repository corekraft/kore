---
status: proposed
scope: platform
summary: Refines ADR 0216 and the consequence of ADR 0222 that a brief whose door tests are in doubt still goes to the owner. Behind decision-doubt-to-advisor, off in every overlay until a recorded outcome, a brief whose door or challenger leaves it in doubt, or whose verdict cannot be read, goes to the advisor and a second challenger on a model other than the first's, unless the owner keeps it; a one-way door still never defaults on silence.
date: 2026-12-06
last-verified: 2026-12-06
---

# ADR 0227: A doubted brief the owner does not keep goes to the advisor and a second challenger

Refines: [ADR 0216](../domains/factory/decisions/0216-a-brief-still-reaches-the-owner-when-its-tests-or-a-challenger-leave-the-door-in-doubt.md) (its conditions that send a brief to the owner while `decision-charter-matcher` is on), and the consequence of [ADR 0222](0222-the-owner-keeps-only-money.md) that a doubted brief still goes to the owner until the factory changes that rule.

Relates to [ADR 0219](../domains/factory/decisions/0219-a-challenger-verdict-comment-that-cannot-be-read-counts-as-doubt.md) (the unreadable verdict is one of the doubts) and [ADR 0226](0226-a-no-default-brief-the-owner-does-not-keep-goes-to-the-advisor.md) (a brief that names no default), which this ADR does not change.

## Status

Proposed on issue #3268 under [ADR 0215](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) rule 4: the loop changes its own routing, so the change is a harness idea with a primary metric and a window ([idea 0134](../ideas/0134-doubt-to-advisor.md)), and a challenger on a different model than its author runs before it merges. The record becomes accepted when that challenger passes and the change merges. The flag it adds stays off, in every overlay, until the loop activates it in `local` after a recorded outcome (ADR 0215 rule 7).

## Context

ADR 0216 keeps a brief that names no hard limit with the owner as one-way when its no-external-effect or destroys-nothing test is unticked, when a challenger who is not its author escalates it or says one-way, and, under ADR 0219, when a challenger verdict comment cannot be read. ADR 0222 keeps money and the owner's stop with the owner, and it leaves the doubt rule to the factory.

The owner's wait on such a brief costs an interrupt. The factory's advisor can decide the same brief. A single challenger on the same model as the brief's author shares that author's blind spot, so the advisor should hear a second challenger on another model before it decides.

ADR 0191 and ADR 0222 both say that a one-way door never defaults on silence. That rule stays.

## Decision

1. **A doubted brief the owner does not keep goes to the advisor.** While `decision-charter-matcher` is on, and while the local overlay's `decision-doubt-to-advisor` flag is on, a decision brief that is readable and is one-way only for a doubt reason (ADR 0216 conditions 1 to 3, and the unreadable verdict of ADR 0219) takes the action `advisor-challenger`. The inbox does not list it. The lead spawns the advisor and a second challenger.
2. **The second challenger runs on a different model.** The action names `avoidModels`: the models that the readable challenger verdicts on the brief's current digest name in their writer markers. The second challenger must run on a model outside that list. When no readable verdict names a model, the action says so, and the lead reads the first challenger's model from its comment before it spawns the second. The code posts nothing itself.
3. **The owner keeps what the no-default rule keeps.** The brief stays with the owner when `ownerKeeps` in `decision/no-default-advisor.ts` holds: the charter matcher names a hard limit or a secret path, the reserved matcher names a category other than product scope or architecture, or the brief declares `other-reserved`. This ADR reuses that function and does not copy it, so the two rules cannot drift.
4. **One route for each brief.** The doubt route is checked first. A brief in doubt that names no default takes the doubt route and not ADR 0226's route, so the second challenger is named. A brief in doubt with a default takes the doubt route before its default date, so the default never runs on it. A brief that is not in doubt keeps the route it has. A brief the owner has held with `decision:one-way-wait`, or has paused, stays with the owner, as ADR 0216 and ADR 0219 already say.
5. **A one-way door never defaults on silence.** The doubt route takes no action but `advisor-challenger`. It posts nothing, records nothing, labels nothing and closes nothing.
6. **The flag is off in every overlay.** The catalog entry applies to `local`. The local overlay sets it `false`. The loop activates it in `local` after a confirmed outcome (ADR 0215 rule 7). With the flag off, every route is exactly as ADR 0216, ADR 0219 and ADR 0226 state it.
7. **The charter is not edited.** ADR 0215, ADR 0222, `decision/reserved.ts`, `decision/hard-limits.ts` and the charter gate are unchanged.

## Consequences

- An owner interrupt that is only a doubt no longer waits for the owner while the flag is on. The advisor decides it, and the second challenger reads the same brief on another model. [Idea 0134](../ideas/0134-doubt-to-advisor.md) measures this: owner-routed decisions over 14 days must go down, and the revert rate after merge must not go up.
- The keep rule is broad, because the reserved matcher uses broad patterns (ADR 0215 context). A doubted brief whose text names a reserved category still waits for the owner, as it does today. That is a known limit of the rule, and the metric counts it.
- A challenger verdict that cannot be read carries no model, so `avoidModels` may be empty. The action names that case, and the lead reads the model from the comment.
- Like the advisor action of ADR 0226, the action repeats on each decision default run until the brief closes. The lead keeps one advisor and one second challenger per brief.
- With `decision-no-default-advisor` and `decision-doubt-to-advisor` both on, a doubted brief that names no default gets `advisor-challenger`. A brief that is not doubted gets `advisor`, as ADR 0226 says.
