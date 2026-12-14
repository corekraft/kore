---
status: accepted
summary: With decision-charter-matcher on, a question that names no hard limit still goes to the owner when its brief leaves the external-effect or destroys-nothing test unticked, or a challenger escalates it or calls it one-way; this refines "The delivery loop improves itself inside an owner charter"'s routing rule and fails closed.
date: 2026-12-04
last-verified: 2026-12-06
---

# ADR 0216: A brief still reaches the owner when its tests or a challenger leave the door in doubt

Source: [`infra/plans/12-self-improving-loop.md` § Purpose](../../../../infra/plans/12-self-improving-loop.md#purpose)

Refines: [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md), rule 1 of Inside the charter

## Context

Rule 1 of Inside the charter in [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) sends a question that touches a hard
limit to the owner, and every other question to the advisor or, as a brief, to
its default on silence. The matcher that finds a hard limit is a set of text
patterns (`tools/harness/src/decision/hard-limits.ts`). A question can touch a
hard limit in words that no pattern covers.

A brief carries two further signals about that. Its author ticks or leaves
unticked the tests "no external effect" and "destroys nothing". A challenger
reads the brief and can escalate it or call it a one-way door.

## Decision

While `decision-charter-matcher` is on, a brief that names no hard limit still
goes to the owner as a one-way door when one of these is true:

1. Its "no external effect" test or its "destroys nothing" test is unticked.
2. A challenger who is not its author escalates it.
3. A challenger who is not its author says one-way.

The other two tests of a brief, and the need for two two-way verdicts, no longer
keep it with the owner. [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) itself is not changed.

The reason is that the first two tests and the two challenger signals each say
that the brief may destroy data or act outside the repository, which are hard
limits of the charter. The patterns can miss that. A wrong route to the owner
costs one interrupt. A wrong route to a default can cost an action that a
revert cannot undo.

## Consequences

- Some questions that touch no hard limit still reach the owner. [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) counts
  each one as a defect of the loop.
- Only verdicts on the current brief digest count in inbox, answer and default
  routing, so an edit to a brief drops an earlier escalation.
- A question with no brief has no tests and no verdicts, so only the matcher
  routes it.
- With the flag off, routing is unchanged.

## Dated note, 2026-12-06

While `decision-doubt-to-advisor` is on, the three conditions above, and the unreadable verdict of [A challenger verdict comment that cannot be read counts as doubt](0219-a-challenger-verdict-comment-that-cannot-be-read-counts-as-doubt.md), send a brief that the owner does not keep to the advisor and a second challenger on a different model, not to the owner. The owner keeps the brief under the keep rule of [A doubted brief the owner does not keep goes to the advisor and a second challenger](../../../decisions/0227-a-doubted-brief-the-owner-does-not-keep-goes-to-the-advisor-and-a-second-challenger.md). The flag is off until the loop activates it after a recorded outcome.
