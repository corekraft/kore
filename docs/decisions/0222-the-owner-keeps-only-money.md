---
status: accepted
scope: platform
summary: Refines "The delivery loop improves itself inside an owner charter". The owner keeps only money and the owner's stop. Every other former hard limit, the Safety section of AGENTS.md and the goal code included, is the factory's to decide through the advisor or a challenged brief.
date: 2026-12-05
last-verified: 2026-12-05
---

# ADR 0222: The owner keeps only money

Refines: [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md)

## Status

Accepted by the owner's own merge of the pull request that adds this file.
The owner asked for it in session on 2026-12-05: "i need to be out of the
loop and let the factory decide whats best", and, asked which hard limits
stay with them, answered "just money".

## Context

[The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) kept seven hard limits with the owner. On 2026-12-05, 35 decisions
waited on the owner, the [Capability Tiers Plan](../../infra/plans/19-capability-tiers.md) lead had both of its pull request slots on
owner waits, and the loop-charter lead had looped for a day on two owner
items. Delivery ran at about 1.5 merged pull requests an hour. The owner
wants to leave the loop and let the factory decide.

## Decision

1. **The owner's hard limits are money and the charter that keeps money with
   the owner.** Money is spend, billing, a paid service or subscription, a
   purchase, a sign-up, and opening, creating or closing an account. An
   account is listed with money because opening one is how money gets
   committed. The charter limit covers [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md), this ADR, the hard-limit
   matcher and the owner's `hold all` stop.
2. **Every other former hard limit is the factory's.** Destruction of data,
   credentials and identities, actions outside the repository that a revert
   cannot undo, turning a flag on in a production environment, the Safety
   section of `AGENTS.md`, the code that measures the goal, and guardrail
   moves back to audit route as any other question does under [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) rule
   1: to the advisor, or as a brief with a challenger on a different model
   that takes its default on silence.
3. **Gates stay; only the consenter changes.** The destructive-operation
   hooks, deny rules, append-only logs, context guards and recorded-outcome
   flag activation stay in force. Where a rule names the owner's consent for
   anything but money, the factory's decision under rule 2 gives it.
4. **The owner's stop stays.** `hold all` and `resume` on the owner-items
   issue still stop and restart every default and every loop change.
5. **The charter gate shrinks to match.** The judge holds for the owner only
   a change to [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md), this ADR, `tools/harness/src/decision/reserved.ts`,
   `tools/harness/src/decision/hard-limits.ts` and the charter gate itself.
   The goal code and the Safety section of `AGENTS.md` leave it. The loop can
   add a money pattern; only the owner removes or narrows one.

## Sentences this ADR replaces

- [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md), The charter, rule 1: every hard limit but spend, accounts,
  sign-ups and external paid services, and the charter itself.
- [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md), Inside the charter, rule 6: "A change to a file that the charter
  protects needs the owner's review" now covers only the files of rule 5
  above.
- [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md), Consequences: "A wrong change never reaches a production
  environment without the owner." A production activation is now the
  factory's, behind a recorded outcome.

## Consequences

- The owner's normal view is the weekly scorecard. An interrupt about
  anything but money is a defect of the loop.
- The factory can now score itself: it may change the code that measures the
  goal. The owner accepted this risk; the scorecard and `hold all` remain the
  owner's check on it.
- [A brief still reaches the owner when its tests or a challenger leave the door in doubt](../domains/factory/decisions/0216-a-brief-still-reaches-the-owner-when-its-tests-or-a-challenger-leave-the-door-in-doubt.md) still sends a brief whose door tests are in doubt to the owner.
  The factory owns that rule now and changes it under [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) rule 4, so
  that a doubted brief goes to the advisor and a second challenger instead.
- A brief that names no default still waits as one-way. The factory changes
  that routing under [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) rule 4, too.
